import json
from types import SimpleNamespace
import pytest
from fastapi import HTTPException, FastAPI
from fastapi.testclient import TestClient
from app.db import Database
from app.shipping_admin import refund_purchase, router_for
from app.auth import require_admin_user, AuthPrincipal
from app.shippo_purchase_recovery import recover

@pytest.fixture
def context(tmp_path):
    db=Database('sqlite:///'+str(tmp_path/'admin.db'));db.initialize()
    result={'status':'label_created','transaction_id':'tx','label_url':'https://label'}
    db.execute('INSERT INTO shipping_label_purchases VALUES (?,?,?,?,?,?,?,?)',('purchase','offer','sender','rate','purchased',json.dumps(result),'now','now'));db.commit()
    yield db,SimpleNamespace(shippo_api_key='test',shippo_api_base_url='https://shippo.test')
    db.close()

class Response:
    def __init__(self,data):self.data=data
    def raise_for_status(self):pass
    def json(self):return self.data

class Provider:
    def __init__(self,tracking='PRE_TRANSIT',timeout=False):self.tracking=tracking;self.timeout=timeout;self.posts=[]
    def __enter__(self):return self
    def __exit__(self,*args):pass
    def get(self,*args,**kw):return Response({'object_id':'tx','metadata':'jouft:purchase','status':'SUCCESS','label_url':'url','tracking_status':self.tracking})
    def post(self,*args,**kw):
        self.posts.append(kw['json'])
        if self.timeout:raise TimeoutError()
        return Response({'object_id':'refund','status':'QUEUED'})


def test_refund_intent_prevents_duplicate_posts_and_preserves_pending_status(context,monkeypatch):
    db,s=context;p=Provider();monkeypatch.setattr('app.shipping_admin.httpx.Client',lambda **kw:p)
    result=refund_purchase(db,s,'purchase','admin')
    assert result['refund']['status']=='QUEUED'
    assert refund_purchase(db,s,'purchase','admin')==result
    assert len(p.posts)==1


def test_refund_timeout_is_durable_and_not_automatically_reposted(context,monkeypatch):
    db,s=context;p=Provider(timeout=True);monkeypatch.setattr('app.shipping_admin.httpx.Client',lambda **kw:p)
    assert refund_purchase(db,s,'purchase','admin')['refund']['status']=='uncertain'
    refund_purchase(db,s,'purchase','admin');assert len(p.posts)==1


@pytest.mark.parametrize('tracking',['TRANSIT','DELIVERED','RETURNED',''])
def test_used_or_unverified_labels_do_not_auto_refund(context,monkeypatch,tracking):
    db,s=context;p=Provider(tracking=tracking);monkeypatch.setattr('app.shipping_admin.httpx.Client',lambda **kw:p)
    with pytest.raises(HTTPException):refund_purchase(db,s,'purchase','admin')
    assert p.posts==[]


def test_admin_queue_requires_admin_and_lists_purchase_status(context):
    db,s=context
    def get_db():return db
    def settings():return s
    app=FastAPI();app.include_router(router_for(get_db,settings,require_admin_user))
    with TestClient(app) as client:
        assert client.get('/v1/admin/shipping-purchases').status_code in [401,403]
        app.dependency_overrides[require_admin_user]=lambda:AuthPrincipal('clerk','admin',{})
        response=client.get('/v1/admin/shipping-purchases');assert response.status_code==200
        assert response.json()['items'][0]['result']['transaction_id']=='tx'
        assert client.post('/v1/admin/shipping-purchases/purchase/refund',json={}).status_code==400


def test_recovery_reads_transaction_and_rejects_wrong_metadata(context,monkeypatch):
    db,s=context;p=Provider();monkeypatch.setattr('app.shippo_purchase_recovery.httpx.Client',lambda **kw:p)
    assert recover(s,'jouft:purchase',{'transaction_id':'tx'})['status']=='label_created'
    with pytest.raises(ValueError):recover(s,'jouft:another',{'transaction_id':'tx'})
    assert p.posts==[]


def test_unknown_purchase_search_never_posts(context,monkeypatch):
    _,s=context;p=Provider();p.get=lambda *a,**k:Response({'results':[],'next':None})
    monkeypatch.setattr('app.shippo_purchase_recovery.httpx.Client',lambda **kw:p)
    assert recover(s,'jouft:missing',{}) is None
    assert p.posts==[]


def test_rate_logs_preserve_rates_selected_id_and_require_admin(context):
    from app.shipping_rate_logs import save_rate_log
    db,s=context
    save_rate_log(db,offer_id='offer',subject='sender',listing_id='listing',quote={
        'status':'quoted','rate_id':'rate-usps','_rates_response':{
            'address_from':{'name':'Private','email':'private@example.com'},
            'rates':[{'object_id':'rate-ups','provider':'UPS','amount':'7','object_owner':'private@example.com'},
                     {'object_id':'rate-usps','provider':'USPS','amount':'9','servicelevel':{'name':'Ground Advantage'}}]}})
    app=FastAPI();app.include_router(router_for(lambda:db,lambda:s,require_admin_user))
    with TestClient(app) as client:
        assert client.get('/v1/admin/shipping-rates').status_code in [401,403]
        app.dependency_overrides[require_admin_user]=lambda:AuthPrincipal('clerk','admin',{})
        result=client.get('/v1/admin/shipping-rates?offer_id=offer').json()['items'][0]
        assert result['selected_rate_id']=='rate-usps'
        assert len(result['response']['rates'])==2
        assert 'private@example.com' not in json.dumps(result)
        assert result['response']['rates'][1]['servicelevel']['name']=='Ground Advantage'
        assert client.get('/v1/admin/shipping-rates?offer_id=other').json()['items']==[]
