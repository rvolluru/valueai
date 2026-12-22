"""Assembled app contracts: auth dependencies AND privacy middleware stay installed."""
import pytest
from fastapi import HTTPException
from test_api_integration import _build_client

@pytest.fixture
def application(monkeypatch):
    client=_build_client()
    from app import auth,deps
    def verify(token,settings):
        roles={'owner':{},'other':{},'admin':{'role':'admin'},'owner-admin':{'role':'admin'},'forged':{'unsafe_metadata':{'role':'admin'}}}
        if token not in roles:raise HTTPException(401,'Invalid test session')
        return {'sub':'owner' if token=='owner-admin' else token,**roles[token]}
    monkeypatch.setattr(auth,'_verify_clerk_token',verify)
    monkeypatch.setattr(auth,'_verify_impersonation_token',lambda token,settings:{'sub':'owner','admin_sub':'admin'} if token=='impersonated' else None)
    payload=dict(title='Private value regression jacket',category='clothes',brand='Gucci',condition='New',
        size='M',estimated_value=98765,status='Review',images=[],analysis={'valuation':{'estimated_value':98765},'item_profile':{'color':'red','retail_price':99876}})
    response=client.post('/v1/listings',headers={'X-API-Key':'test-key'},json=payload)
    assert response.status_code==200,response.text
    listing=response.json()['listing_id'];db=deps.get_db()
    db.execute('UPDATE listings SET owner_subject=? WHERE listing_id=?',('owner',listing));db.commit()
    yield client,db,listing

@pytest.mark.parametrize('actor,expected',[(None,401),('owner',403),('other',403),('forged',403),('impersonated',401),('admin',200)])
@pytest.mark.parametrize('path',['/v1/admin/access-requests','/v1/admin/access-requests/export.csv'])
def test_admin_reads_and_exports_require_real_admin_role(application,actor,expected,path):
    client,_,_=application
    headers={'Authorization':'Bearer '+actor} if actor else {}
    response=client.get(path,headers=headers)
    assert response.status_code==expected,response.text

@pytest.mark.parametrize('actor',['owner','other','forged','impersonated','admin'])
def test_listing_response_preserves_contract_and_confidential_values(application,actor):
    client,_,listing=application
    # Owner listing endpoint includes assembled response serialization, not a direct helper call.
    response=client.get('/v1/listings?mine=true',headers={'Authorization':'Bearer '+actor})
    assert response.status_code==200,response.text
    assert isinstance(response.json()['items'],list)
    if actor in {'owner','impersonated'}:
        assert listing in response.text
        assert '98765' not in response.text and '99876' not in response.text
        assert response.json()['items'][0]['brand']=='Gucci'
    elif actor in {'other','forged'}:
        assert listing not in response.text


def test_verified_admin_gets_private_values_through_same_response_contract(application):
    client,_,listing=application
    response=client.get('/v1/listings?mine=true',headers={'Authorization':'Bearer owner-admin'})
    assert response.status_code==200,response.text
    row=next(item for item in response.json()['items'] if item['listing_id']==listing)
    assert row['estimated_value']==98765
    assert row['analysis']['item_profile']['retail_price']==99876



def test_other_user_cannot_delete_an_owner_listing(application):
    client,db,listing=application
    response=client.delete('/v1/listings/'+listing,headers={'Authorization':'Bearer other'})
    assert response.status_code in {403,404}
    assert db.get_listing_by_id(listing) is not None


def test_invalid_session_does_not_return_previous_user_data(application):
    client,_,_=application
    assert client.get('/v1/me/profile-quiz',headers={'Authorization':'Bearer invalid'}).status_code==401
    assert client.get('/v1/listings?mine=true').status_code==401
