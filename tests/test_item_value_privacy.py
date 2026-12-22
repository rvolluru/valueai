import json
from fastapi import FastAPI, Depends
from fastapi.testclient import TestClient
from app.auth import get_request_principal, AuthPrincipal
from app.settings import Settings,get_settings
from app.item_value_privacy import ItemValuePrivacyMiddleware,redact_item_values,private_listing_input
from app.db import Database
from app.schemas import ListingCreateRequest


def test_http_boundary_verified_admin_only_and_payment_amounts_retained(monkeypatch):
    from app import auth
    app=FastAPI();app.add_middleware(ItemValuePrivacyMiddleware)
    app.dependency_overrides[get_settings]=lambda:Settings(api_key='test-key')
    monkeypatch.setattr(auth,'_verify_impersonation_token',lambda *a:None)
    monkeypatch.setattr(auth,'_verify_clerk_token',lambda token,settings:{'sub':'user',**({'role':'admin'} if token=='signed-admin' else {'unsafe_metadata':{'role':'admin'}})})
    payload={'listing_id':'listing','title':'Jacket','brand':'Brand','estimated_value':987,'novel_private_field':8765,'analysis':{'valuation':{'estimated_value':987},'debug':{'raw_response':'{"retail_price":9999}','analysis_job':{'status':'succeeded'}},'item_profile':{'new_listing_pricing':{'estimated_price':987},'color':'red'}},'description':'Estimated value: $987; retail 9999'}
    @app.get('/v1/listings')
    def listings(principal=Depends(get_request_principal)):return {'items':[payload],'cached_response':json.dumps(payload)}
    @app.get('/v1/me/transactions')
    def payments(principal=Depends(get_request_principal)):return {'items':[{'amount':1200,'refunded_amount':400,'description':'Shipping payment USD 12.00','listing':payload}]}
    @app.get('/v1/public')
    def public():return payload
    client=TestClient(app)
    for headers in [{'Authorization':'Bearer signed-user'},{'X-API-Key':'test-key'},{'Authorization':'Bearer signed-user','X-Admin':'true'}]:
        response=client.get('/v1/listings',headers=headers);assert response.status_code==200
        text=response.text
        assert '987' not in text and '9999' not in text and '8765' not in text
        item=response.json()['items'][0]
        assert item['analysis']['debug']['analysis_job']['status']=='succeeded'
        assert item['analysis']['item_profile']['color']=='red'
        assert item['item_review_required'] is False
        pay=client.get('/v1/me/transactions',headers=headers).json()['items'][0]
        assert pay['amount']==1200 and pay['refunded_amount']==400
        assert 'USD 12.00' in pay['description'] and '987' not in json.dumps(pay)
    assert client.get('/v1/listings',headers={'Authorization':'Bearer signed-admin'}).json()['items'][0]['estimated_value']==987
    assert '987' not in client.get('/v1/public').text


def test_private_values_survive_owner_edit_and_client_cannot_set_price(tmp_path):
    db=Database('sqlite:///'+str(tmp_path/'privacy.db'));db.initialize()
    principal=AuthPrincipal('clerk','user',{})
    payload=ListingCreateRequest(title='Jacket',category='clothes',brand='Brand',condition='New',estimated_value=1,analysis={'valuation':{'estimated_value':1},'item_profile':{'color':'blue'}})
    previous={'estimated_value':987,'source_item_id':'original','analysis':{'valuation':{'estimated_value':987},'item_profile':{'retail_price':9999,'color':'red'}}}
    private_listing_input(payload,principal,db,previous)
    assert payload.estimated_value==987
    assert payload.analysis['valuation']['estimated_value']==987
    assert payload.analysis['item_profile']=={'retail_price':9999,'color':'blue'}
    analysis={'category':'clothes','brand':{'name':'Brand','confidence':1,'evidence':'tag'},'condition':{'grade':'New','confidence':1},'valuation':{'estimated_value':456},'item_profile':{'retail_price':789}}
    db.insert_item('item');db.insert_analysis('analysis','item',analysis)
    db.execute('INSERT INTO analysis_value_owners VALUES (?,?)',('analysis','user'));db.commit()
    payload.source_item_id='item';private_listing_input(payload,principal,db)
    assert payload.estimated_value==456
    payload.source_item_id='item';private_listing_input(payload,AuthPrincipal('clerk','other',{}),db)
    assert payload.estimated_value==0 and payload.source_item_id is None
    db.close()


def test_no_price_evidence_in_user_egress_but_identity_and_shipping_survive():
    hidden=redact_item_values({'estimatedValue':80,'retail_reference':{'amount':900},'resale_pricing':{'price':800},'text':'MSRP 900; market value USD 800; Evidence: estimated_value=800 retail_price:900','title':'Brand jacket','size':'US 8'})
    assert '800' not in str(hidden) and '900' not in str(hidden) and 'estimatedValue' not in hidden
    assert hidden['size']=='US 8'


def test_public_share_and_listing_email_never_expose_value(monkeypatch,tmp_path):
    from app import main
    from types import SimpleNamespace
    item={'listing_id':'id','title':'Brand jacket','brand':'Brand','condition':'New','estimated_value':987,'description':'Retail 9999. Beautiful jacket.','images':[]}
    fake=SimpleNamespace(get_listing_by_id=lambda _:item,get_user_profile_quiz=lambda _: {'email':'user@example.com','first_name':'Member'})
    response=main.public_listing_share_page('id',SimpleNamespace(base_url='https://example.com/',url='https://example.com/share'),fake)
    assert '987' not in response.body.decode() and '9999' not in response.body.decode()
    captured=[]
    class SES:
        def send_email(self,**kwargs):captured.append(kwargs)
    monkeypatch.setattr(main,'Database',lambda _:fake)
    monkeypatch.setattr(main,'ses_client',lambda *a:SES())
    monkeypatch.setattr(main.boto3.session,'Session',lambda **kwargs:None)
    settings=Settings(database_url='sqlite:///'+str(tmp_path/'none.db'),email_provider='ses',ses_from_email='sender@example.com',public_app_url='https://example.com',public_api_url='https://example.com')
    assert main._send_listing_published_email_if_configured(settings=settings,owner_subject='user',listing_id='id',title='Jacket').startswith('sent')
    content=json.dumps(captured)
    assert '987' not in content and '9999' not in content and 'Estimated value' not in content


def test_shipping_email_and_payment_receipt_separate_item_values_from_charges():
    from app.notification_email import render
    from app.payment_receipts import receipt_content
    result=render('Member','ready_to_ship',[{'item_title':'Jacket MSRP $987','offer_id':'offer','carrier':'USPS','service_level':'Ground'}],'https://example.com')
    assert '987' not in str(result)
    receipt=receipt_content({'description':'Jacket retail 9999','currency':'usd','amount':1200,'paid_at':'2026-12-18','charge_id':'ch','brand':'visa','last4':'4242'})
    assert '9999' not in str(receipt) and 'USD 12.00' in str(receipt)


def test_regular_user_http_create_edit_keeps_server_value_private(monkeypatch):
    from test_api_integration import _build_client
    from app import main
    from app.deps import get_db
    client=_build_client();db=get_db()
    monkeypatch.setattr(main,'_require_subscription_entitlement',lambda *args:None)
    principal=AuthPrincipal('clerk','privacy-owner',{'sub':'privacy-owner'})
    main.app.dependency_overrides[get_request_principal]=lambda:principal
    try:
        analysis={'item_id':'private-source','category':'clothes','brand':{'name':'Brand','confidence':1,'evidence':'tag'},'condition':{'grade':'New','confidence':1},'valuation':{'estimated_value':987},'item_profile':{'retail_price':9999,'listing_description':'Beautiful jacket'}}
        db.insert_item('private-source');db.insert_analysis('private-analysis','private-source',analysis)
        db.execute('INSERT INTO analysis_value_owners VALUES (?,?)',('private-analysis','privacy-owner'));db.commit()
        body={'title':'Brand jacket','category':'clothes','brand':'Brand','condition':'New','size':'M','source_item_id':'private-source','estimated_value':1,'analysis':{'item_profile':{'listing_description':'Edited description'}},'status':'Review'}
        response=client.post('/v1/listings',json=body)
        assert response.status_code==200,response.text
        identifier=response.json()['listing_id']
        assert 'estimated_value' not in response.json() and 'valuation' not in response.json()['analysis']
        assert db.get_listing_by_id(identifier)['estimated_value']==987
        body.pop('estimated_value');body['title']='Updated jacket';body['analysis']={'item_profile':{'listing_description':'Second edit'}}
        response=client.put('/v1/listings/'+identifier,json=body)
        assert response.status_code==200,response.text
        assert db.get_listing_by_id(identifier)['estimated_value']==987
        assert db.get_listing_by_id(identifier)['analysis']['valuation']['estimated_value']==987
        assert '987' not in response.text and '9999' not in response.text
    finally:
        main.app.dependency_overrides.pop(get_request_principal,None)


def test_signup_static_ranges_are_allowed_only_on_exact_options_get(monkeypatch):
    from app import auth
    from app.access_request_choices import TYPICAL_TRADE_VALUE_RANGES
    app=FastAPI();app.add_middleware(ItemValuePrivacyMiddleware)
    app.dependency_overrides[get_settings]=lambda:Settings(api_key='test-key')
    monkeypatch.setattr(auth,'_verify_clerk_token',lambda token,settings:{'sub':'admin','role':'admin'})
    original={'typical_values':list(TYPICAL_TRADE_VALUE_RANGES),'estimated_value':987,
        'listing':{'listing_id':'one','title':'Coat','brand':'Gucci','estimated_value':987},
        'raw_response':'{"retail_price":9999}'}
    @app.api_route('/v1/access-request-options',methods=['GET','POST'])
    def choices():return original
    @app.get('/v1/listings')
    def listing(principal=Depends(get_request_principal)):return original
    @app.get('/v1/access-request-options-extra')
    def wrong_route():return original
    client=TestClient(app)
    public=client.get('/v1/access-request-options')
    assert public.json()['typical_values']==list(TYPICAL_TRADE_VALUE_RANGES)
    assert '987' not in public.text and '9999' not in public.text
    for response in [client.post('/v1/access-request-options'),client.get('/v1/listings',headers={'X-API-Key':'test-key'}),client.get('/v1/access-request-options-extra')]:
        assert 'typical_values' not in response.json() and '987' not in response.text
    admin=client.get('/v1/listings',headers={'Authorization':'Bearer signed-admin'})
    assert admin.json()['estimated_value']==987
    original['typical_values']=['USD 987']
    assert '987' not in client.get('/v1/access-request-options').text
    assert 'typical_values' not in client.get('/v1/access-request-options').json()
