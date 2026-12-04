from app.marketplace_guidance import marketplace_guidance
from app.main import _listing_matches_viewer_preferences, _trade_match_tolerance


def listing(id='mine', owner='me', value=25, status='Active', category='clothes', title='Dress', size='8'):
    return dict(listing_id=id, owner_subject=owner, estimated_value=value, status=status, category=category, title=title, size=size)


def guide(own=None, targets=None, profile=None, sent=None, complete=True):
    return marketplace_guidance(own or [], targets or [], profile or {}, sent or set(), _listing_matches_viewer_preferences, _trade_match_tolerance, complete=complete)


def test_no_published_and_review_actions_are_distinct():
    assert guide()['reasons'][0]['code'] == 'publish'
    result = guide([listing(status='Review'),listing(id='draft',status='Draft')])
    assert result['reasons'] == [dict(code='review',message='You have 1 listing ready to review. Publish it to find more matches.',action='review',label='Review listings')]


def test_preferences_only_suggested_for_value_compatible_targets():
    own=[listing()]; targets=[listing('other','them')]
    assert guide(own, targets)['reasons'][0]['code']=='sizes'
    profile={'dresses_size':'8','category_preferences':['Shoes']}
    assert guide(own,targets,profile)['reasons'][0]['code']=='categories'
    targets[0]['estimated_value']=500
    assert guide(own,targets,profile)['reasons'][0]['code']=='value'


def test_real_matches_sent_pairs_and_directionality():
    profile={'dresses_size':'8'}
    assert guide([listing(value=60)],[listing('other','them',85)],profile)['reasons']==[]
    assert guide([listing(value=85)],[listing('other','them',60)],profile)['reasons'][0]['code']=='value'
    assert guide([listing()],[listing('other','them')],profile,{('other','mine')})['reasons'][0]['code']=='requests'


def test_self_review_and_zero_value_targets_never_drive_preferences():
    result=guide([listing()],[listing('self'), listing('review','them',status='Review'),listing('zero','them',0)])
    assert result['reasons'][0]['code']=='value'
    assert guide([listing()],complete=False)['reasons'][0]['code']=='unavailable'


def test_no_private_inventory_in_response():
    result=guide([listing()],[listing('private-id','private-owner',title='Secret Dress')])
    assert 'private' not in str(result) and 'Secret' not in str(result)


def test_missing_dress_sizes_and_excluded_categories_have_specific_copy():
    own=[listing()];targets=[listing('other','them')]
    assert 'Add your dress sizes' in guide(own,targets)['reasons'][0]['message']
    result=guide(own,targets,{'dresses_size':'8','category_preferences':['Shoes']})
    assert 'exclude Dresses' in result['reasons'][0]['message']
