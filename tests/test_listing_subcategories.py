import json
import pytest
from pydantic import ValidationError
from app.db import Database
from app.schemas import ListingCreateRequest
from app.gpt_item_profile import GptItemProfiler
from app.listing_subcategories import analysis_subcategory


def values(**overrides):
    return dict(listing_id='listing',owner_subject='owner',owner_name='Member',title='Gucci item',mode='trade',category='clothes',brand='Gucci',condition='New',size='8',estimated_value=100,city='City',image=None,images=[],description='',wants='trade',tags=[],source_item_id=None,analysis=None,status='Review',**overrides)


def test_api_validates_subcategory_against_main_category():
    payload={key:value for key,value in values().items() if key not in {'listing_id','owner_subject','owner_name'}}
    assert ListingCreateRequest(**payload,subcategory='T-Shirt').subcategory=='t_shirt'
    assert ListingCreateRequest(**payload).subcategory is None
    with pytest.raises(ValidationError): ListingCreateRequest(**payload,subcategory='sneakers')
    with pytest.raises(ValidationError): ListingCreateRequest(**payload,subcategory='made_up')


def test_subcategory_persists_across_reads_and_unrelated_edits():
    db=Database('sqlite:///:memory:');db.initialize()
    try:
        record=values();db.insert_listing(**record,subcategory='dress')
        assert db.get_listing_by_id('listing')['subcategory']=='dress'
        assert db.list_owner_listings('owner')[0]['subcategory']=='dress'
        assert db.list_recent_listings(include_analysis=False)[0]['subcategory']=='dress'
        assert db.get_listings_by_ids(['listing'])['listing']['subcategory']=='dress'
        edits={key:value for key,value in record.items() if key!='owner_name'}
        assert db.update_listing(**edits)
        assert db.get_listing_by_id('listing')['subcategory']=='dress'
        assert db.update_listing(**edits,subcategory='skirt')
        assert db.get_listing_by_id('listing')['subcategory']=='skirt'
        assert db.update_listing(**edits,subcategory=None)
        assert db.get_listing_by_id('listing')['subcategory'] is None
    finally:db.close()


def test_analysis_populates_field_but_does_not_overwrite_owner_correction():
    db=Database('sqlite:///:memory:');db.initialize()
    try:
        record=values();db.insert_listing(**record)
        def analysis(subcategory): return {'item_profile':{'category':'clothes','subcategory':subcategory}}
        db.mutate_pipeline_listing('listing','owner',lambda current:{'analysis_json':json.dumps(analysis('dress'))})
        assert db.get_listing_by_id('listing')['subcategory']=='dress'
        edits={key:value for key,value in record.items() if key!='owner_name'}
        db.update_listing(**edits,subcategory='skirt')
        db.mutate_pipeline_listing('listing','owner',lambda current:{'analysis_json':json.dumps(analysis('dress'))})
        assert db.get_listing_by_id('listing')['subcategory']=='skirt'
        db.mutate_pipeline_listing('listing','owner',lambda current:{'category':'shoes','analysis_json':json.dumps({'item_profile':{'subcategory':'loafers'}})})
        assert db.get_listing_by_id('listing')['subcategory']=='loafers'
    finally:db.close()


def test_profile_normalization_and_unknowns():
    assert analysis_subcategory('clothes',{'subcategory':'dress'})=='dress'
    assert analysis_subcategory('shoes',{'subcategory':'dress'}) is None
    assert analysis_subcategory('clothes',{'shipping_profile':{'item_type':'outerwear_fleece_jacket'}})=='jacket'
    assert analysis_subcategory('clothes',{'shipping_profile':{'item_type':'unknown'}}) is None
    profiler=GptItemProfiler.__new__(GptItemProfiler)
    profile=profiler._normalize_profile_shape({'category':'clothes','subcategory':'dress'})
    assert profile['subcategory']=='dress'


def test_migration_backfill_is_idempotent_and_uses_only_supported_analysis():
    from app.migrations import _listing_subcategories
    db=Database('sqlite:///:memory:');db.initialize()
    try:
        db.insert_listing(**values())
        db.execute('UPDATE listings SET subcategory=NULL, analysis_json=?', (json.dumps({'item_profile':{'category':'clothes','subcategory':'dress'}}),));db.commit()
        _listing_subcategories(db);_listing_subcategories(db)
        assert db.get_listing_by_id('listing')['subcategory']=='dress'
        db.execute("UPDATE listings SET subcategory='skirt'");db.commit();_listing_subcategories(db)
        assert db.get_listing_by_id('listing')['subcategory']=='skirt'
    finally:db.close()
