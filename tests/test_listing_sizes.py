import pytest
from pydantic import ValidationError
from app.listing_sizes import applicable_charts, resolve_size_details
from app.schemas import ListingCreateRequest
from app.db import Database


def base():
    return dict(listing_id='listing',owner_subject='owner',owner_name='Member',title='Gucci dress',mode='trade',category='clothes',subcategory='dress',brand='Gucci',condition='New',size='8',estimated_value=100,city='City',image=None,images=[],description='',wants='trade',tags=[],source_item_id=None,analysis=None,status='Review')


def details(**overrides):
    return dict(tag_size='44',system='IT',chart_id='gucci-women-tops',**overrides)


def test_preserves_tag_and_normalizes_only_verified_equivalent():
    size,record=resolve_size_details(brand='Gucci',category='clothes',subcategory='dress',title='',details=details())
    assert size=='8' and record['tag_size']=='44' and record['system']=='IT'
    assert record['equivalents']['EU']==['40']
    assert record['equivalents']['US']==['8']
    assert record['source_url'].startswith('https://www.gucci.com/')


def test_ranges_and_unsupported_coats_do_not_invent_conversion():
    assert applicable_charts('Gucci','clothes','coat')==[]
    size,record=resolve_size_details(brand='Gucci',category='clothes',subcategory='coat',title='',details={'tag_size':'40','system':'IT'})
    assert size=='IT 40' and record['equivalents']=={}
    size,record=resolve_size_details(brand='Veronica Beard',category='clothes',subcategory='coat',title='',details={'tag_size':'XS','system':'ALPHA','chart_id':'vb-women-outerwear'})
    assert size=='XS' and record['equivalents']['US']==['0-2']


def test_payload_rejects_wrong_chart_and_ignores_client_supplied_equivalents():
    payload={key:value for key,value in base().items() if key not in {'listing_id','owner_subject','owner_name'}}
    checked=ListingCreateRequest(**{**payload,'size':'wrong'},size_details={**details(),'equivalents':{'US':['0']},'source_url':'https://fake.test'})
    assert checked.size=='8' and checked.size_details.equivalents['US']==['8']
    assert 'gucci.com' in checked.size_details.source_url
    assert 'size_details' not in ListingCreateRequest(**payload).model_fields_set
    for changed in [{'chart_id':'vb-women-dresses'},{'tag_size':'999'}]:
        with pytest.raises(ValidationError):ListingCreateRequest(**payload,size_details={**details(),**changed})
    with pytest.raises(ValidationError):ListingCreateRequest(**{**payload,'subcategory':'coat'},size_details=details())


def test_size_details_roundtrip_legacy_omission_and_pipeline_preservation():
    db=Database('sqlite:///:memory:');db.initialize()
    try:
        record=base();db.insert_listing(**record,size_details=details())
        for listing in [db.get_listing_by_id('listing'),db.list_recent_listings()[0],db.get_listings_by_ids(['listing'])['listing']]:
            assert listing['size']=='8' and listing['size_details']['tag_size']=='44'
        edits={key:value for key,value in record.items() if key!='owner_name'}
        db.update_listing(**edits)
        assert db.get_listing_by_id('listing')['size_details']['system']=='IT'
        db.mutate_pipeline_listing('listing','owner',lambda current:{'status':'Active'})
        assert db.get_listing_by_id('listing')['size_details']['chart_id']=='gucci-women-tops'
        # Reclassification invalidates conversion but retains the real tag.
        db.mutate_pipeline_listing('listing','owner',lambda current:{'subcategory':'coat'})
        listing=db.get_listing_by_id('listing')
        assert listing['size']=='IT 44' and listing['size_details']['tag_size']=='44'
        assert listing['size_details']['chart_id'] is None
    finally:db.close()


def test_size_matching_uses_verified_aliases_without_reinterpreting_raw_tag_numbers():
    from app.main import _listing_matches_viewer_size_preferences
    size,record=resolve_size_details(brand='Gucci',category='clothes',subcategory='dress',title='',details=details())
    listing={**base(),'size':size,'size_details':record}
    assert _listing_matches_viewer_size_preferences(listing,{'clothes':{'l'}})
    assert _listing_matches_viewer_size_preferences(listing,{'clothes':{'8'}})
    assert not _listing_matches_viewer_size_preferences(listing,{'clothes':{'44'}})
    raw={**base(),'size':'IT 44','size_details':{'tag_size':'44','system':'IT','chart_id':None}}
    assert not _listing_matches_viewer_size_preferences(raw,{'clothes':{'8'}})


def test_migration_does_not_guess_original_system_for_legacy_numeric_sizes():
    from app.migrations import _listing_size_details
    db=Database('sqlite:///:memory:');db.initialize()
    try:
        db.insert_listing(**base())
        _listing_size_details(db);_listing_size_details(db)
        listing=db.get_listing_by_id('listing')
        assert listing['size']=='8' and listing['size_details'] is None
    finally:db.close()


def test_unknown_tag_system_does_not_silently_match_us_numeric_size():
    from app.main import _listing_matches_viewer_size_preferences
    listing={**base(),'size':'8','size_details':{'tag_size':'8','system':'UNSPECIFIED','chart_id':None}}
    assert not _listing_matches_viewer_size_preferences(listing,{'clothes':{'8'}})
    assert _listing_matches_viewer_size_preferences({**base(),'size':'8'}, {'clothes':{'8'}})
