from types import SimpleNamespace
import pytest
from fastapi import HTTPException
from app.auth import AuthPrincipal
from app.db import Database
from app.schemas import ShippingLabelCreateRequest

@pytest.fixture
def flow(tmp_path,monkeypatch):
    from app import main
    from app.settings import Settings
    d=Database('sqlite:///'+str(tmp_path/'flow.db'));d.initialize()
    address={'name':'Member','line1':'123 Main','line2':'','city':'Austin','state':'TX','postal':'78701','country':'US','email':'member@example.com','phone':'1234567890'}
    offer={'offer_id':'trade','from_subject':'sender','to_subject':'recipient','status':'accepted','from_receive_address':address,'to_receive_address':address}
    monkeypatch.setattr(d,'get_trade_offer_by_id',lambda _:offer)
    monkeypatch.setattr(d,'get_listing_by_id',lambda _: {'category':'shoes'})
    monkeypatch.setattr(main,'_outbound_leg_for_subject',lambda o,s:(s,'recipient' if s=='sender' else 'sender','listing1','listing2'))
    monkeypatch.setattr(main,'_subject_shipping_snapshot',lambda *args:dict(address))
    monkeypatch.setattr(main,'_receive_address_snapshot_from_offer',lambda **kw:dict(address))
    monkeypatch.setattr(main,'_hydrate_shipment_party_fields',lambda db,s:s)
    monkeypatch.setattr(main,'_send_label_email_if_configured',lambda **kw:'skipped')
    monkeypatch.setattr(main,'_shippo_quote_rate',lambda **kw:{'status':'quoted','rate_id':'rate','amount':'9','currency':'USD','carrier':'USPS','service_level':'Ground'})
    calls=[]
    def provider(**kw):calls.append(kw);return {'status':'label_created','transaction_id':'tx','label_url':'https://label','tracking_number':'TRACK','carrier':'USPS','service_level':'Ground'}
    monkeypatch.setattr(main,'_shippo_buy_label_from_rate',provider)
    yield main,d,Settings(shippo_api_key='test',shippo_flat_rate_enabled=False),offer,calls
    d.close()


def test_explicit_confirm_quote_then_one_label_and_read_only_reprint(flow):
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{})
    with pytest.raises(HTTPException):m.create_shipping_labels('trade',ShippingLabelCreateRequest(),p,d,s)
    with pytest.raises(HTTPException):m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,rate_id='fake'),p,d,s)
    assert calls==[]
    q=m.get_shipping_quote('trade',p,d,s);assert q.confirmation['parcel']['weight_oz']>0 and q.expires_at
    payload=ShippingLabelCreateRequest(confirmed=True,rate_id=q.rate_id)
    first=m.create_shipping_labels('trade',payload,p,d,s);assert first['count']==1
    second=m.create_shipping_labels('trade',payload,p,d,s);assert second['shipments'][0]['shipment_id']==first['shipments'][0]['shipment_id']
    assert len(calls)==1 and calls[0]['metadata'].startswith('jouft:')
    assert d.fetchone('SELECT count(*) FROM trade_shipments')[0]==1
    assert first['shipments'][0]['shipping_cost_amount']=='9'


def test_nonparticipant_and_unaccepted_trade_cannot_purchase(flow):
    m,d,s,o,calls=flow
    with pytest.raises(HTTPException) as e:m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True),AuthPrincipal('clerk','stranger',{}),d,s)
    assert e.value.status_code==403
    o['status']='pending'
    with pytest.raises(HTTPException):m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True),AuthPrincipal('clerk','sender',{}),d,s)
    assert calls==[]


def test_crash_saving_shipment_recovers_paid_label_without_buying_again(flow,monkeypatch):
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{});q=m.get_shipping_quote('trade',p,d,s);payload=ShippingLabelCreateRequest(confirmed=True,rate_id=q.rate_id)
    insert=d.insert_trade_shipment
    monkeypatch.setattr(d,'insert_trade_shipment',lambda **kw:(_ for _ in ()).throw(RuntimeError('DB interruption')))
    with pytest.raises(RuntimeError):m.create_shipping_labels('trade',payload,p,d,s)
    monkeypatch.setattr(d,'insert_trade_shipment',insert)
    assert m.create_shipping_labels('trade',payload,p,d,s)['count']==1
    assert len(calls)==1


def test_acceptance_does_not_purchase_either_label(flow,monkeypatch):
    from app.schemas import OfferActionRequest, ShippingAddress
    m,d,s,o,calls=flow
    o.update(status='proposed',target_listing_id='target',offered_listing_ids=['source'],created_at='now',updated_at='now')
    accepted={**o,'status':'accepted'}
    monkeypatch.setattr(d,'finalize_trade_offer_acceptance',lambda **kw:accepted)
    monkeypatch.setattr(m,'_subject_has_complete_shipping_address',lambda *a:True)
    monkeypatch.setattr(m,'_require_subscription_entitlement',lambda *a:None)
    monkeypatch.setattr(m,'_profile_subject_first_name',lambda *a:'Member')
    monkeypatch.setattr(m,'_auto_create_labels_for_accepted_offer_and_notify',lambda **kw:pytest.fail('Automatic label purchase'))
    result=m.action_offer('trade',OfferActionRequest(status='accepted',selected_offered_listing_id='source',receive_address=ShippingAddress()),AuthPrincipal('clerk','sender',{}),d,s)
    assert result.status=='accepted' and calls==[]
    assert d.fetchone('SELECT count(*) FROM shipping_label_purchases')[0]==0


def test_cancellation_requests_refunds_but_does_not_repurchase(flow,monkeypatch):
    from app.schemas import OfferActionRequest
    m,d,s,o,calls=flow
    o.update(target_listing_id='target',created_at='now',updated_at='now')
    cancelled={**o,'status':'cancelled'}
    monkeypatch.setattr(d,'set_trade_offer_participant_action',lambda **kw:cancelled)
    monkeypatch.setattr(m,'_profile_subject_first_name',lambda *a:'Member')
    d.execute("INSERT INTO shipping_label_purchases VALUES ('id','trade','sender','rate','purchased','{}','now','now')");d.commit()
    refunds=[]
    monkeypatch.setattr('app.shipping_admin.refund_purchase',lambda *args:refunds.append(args[2]))
    result=m.action_offer('trade',OfferActionRequest(status='cancelled'),AuthPrincipal('clerk','sender',{}),d,s)
    assert result.status=='cancelled' and refunds==['id'] and calls==[]


def test_flat_display_price_does_not_replace_actual_provider_postage_cost(flow):
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{});s.shippo_flat_rate_enabled=True
    q=m.get_shipping_quote('trade',p,d,s)
    assert q.amount==s.shippo_flat_rate_amount
    response=m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,rate_id=q.rate_id),p,d,s)
    assert response['shipments'][0]['shipping_cost_amount']=='9'

@pytest.mark.parametrize('state,country', [('HI','US'),('AK','US'),('PR','US'),('AE','US'),('TX','CA')])
def test_standard_shipping_excludes_unsupported_regions(state,country):
    from app.main import _require_standard_shipping_region
    with pytest.raises(HTTPException):
        _require_standard_shipping_region({'state':state,'country':country})


def test_standard_policy_and_estimate():
    from app.main import _shipping_confirmation_snapshot, _shipping_delivery_estimate, _require_standard_shipping_region
    _require_standard_shipping_region({'state':'DC','country':'US'},{'state':'CA','country':'US'})
    snapshot=_shipping_confirmation_snapshot({}, {}, 12)
    assert snapshot['parcel']=={'weight_oz':80.0,'length':16,'width':12,'height':8,'distance_unit':'in'}
    assert '12 each way' in snapshot['limitations']
    estimate=_shipping_delivery_estimate({'estimated_days':3})
    assert estimate['estimated_arrival_date'] and 'if handed to the carrier today' in estimate['delivery_estimate']
    assert _shipping_delivery_estimate({})['estimated_arrival_date'] is None


def test_shippo_receives_full_allowance_and_preserves_carrier_estimate(monkeypatch):
    from app import main
    from app.settings import Settings
    sent=[]
    class Response:
        status_code=200
        def json(self):
            return {'rates':[{'object_id':'r','provider':'USPS','amount':'13.25','currency':'USD','servicelevel':{'name':'Ground Advantage'},'estimated_days':4}]}
    class Client:
        def __init__(self,**kw): pass
        def __enter__(self): return self
        def __exit__(self,*args): pass
        def post(self,url,**kw): sent.append(kw['json']);return Response()
    monkeypatch.setattr(main.httpx,'Client',Client)
    address={'name':'Member','line1':'123 Main','city':'Austin','state':'TX','postal':'78701','country':'US','email':'test@example.com','phone':'1234567890'}
    quote=main._shippo_quote_rate(settings=Settings(shippo_api_key='test'),from_addr=address,to_addr=address,parcel_weight_oz=12)
    assert sent[0]['parcels'][0]=={'length':'16','width':'12','height':'8','distance_unit':'in','weight':'80.0','mass_unit':'oz'}
    assert quote['amount']=='13.25' and quote['estimated_arrival_date']
    assert main._apply_shippo_flat_rate_quote(settings=Settings(),quote=quote)['amount']=='12.00'


def test_expired_label_replacement_is_durable_and_retry_does_not_buy_twice(flow,monkeypatch):
    import json
    from datetime import datetime,timedelta,timezone
    from app.label_purchases import reconcile_result
    from app.shipping_admin import get_purchase
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{})
    q=m.get_shipping_quote('trade',p,d,s)
    m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,rate_id=q.rate_id),p,d,s)
    purchase_id=d.fetchone('SELECT purchase_id FROM shipping_label_purchases')[0]
    old=get_purchase(d,purchase_id)['result'];old['purchased_at']=(datetime.now(timezone.utc)-timedelta(days=31)).isoformat()
    reconcile_result(d,purchase_id,old)
    def refund(db,settings,pid,actor):
        result=get_purchase(db,pid)['result'];result['refund']={'status':'PENDING'};reconcile_result(db,pid,result);return result
    monkeypatch.setattr('app.shipping_admin.refund_purchase',refund)
    payload=ShippingLabelCreateRequest(confirmed=True,rate_id=q.rate_id,refresh_purchase_id=purchase_id)
    m.create_shipping_labels('trade',payload,p,d,s)
    m.create_shipping_labels('trade',payload,p,d,s)
    assert len(calls)==2
    assert d.fetchone('SELECT count(*) FROM shipping_label_purchase_history')[0]==1
    assert d.fetchone('SELECT count(*) FROM shipping_label_purchases')[0]==1
    assert get_purchase(d,purchase_id)['result']['refund']['status']=='PENDING'


def test_young_label_cannot_be_replaced(flow,monkeypatch):
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{})
    q=m.get_shipping_quote('trade',p,d,s)
    m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,rate_id=q.rate_id),p,d,s)
    purchase_id=d.fetchone('SELECT purchase_id FROM shipping_label_purchases')[0]
    with pytest.raises(HTTPException) as e:
        m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,rate_id=q.rate_id,refresh_purchase_id=purchase_id),p,d,s)
    assert e.value.status_code==409 and len(calls)==1


def test_refund_uncertain_blocks_replacement_and_retains_original_purchase(flow,monkeypatch):
    from datetime import datetime,timedelta,timezone
    from app.label_purchases import reconcile_result
    from app.shipping_admin import get_purchase
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{});q=m.get_shipping_quote('trade',p,d,s)
    m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,rate_id=q.rate_id),p,d,s)
    pid=d.fetchone('SELECT purchase_id FROM shipping_label_purchases')[0]
    old=get_purchase(d,pid)['result'];old['purchased_at']=(datetime.now(timezone.utc)-timedelta(days=31)).isoformat();reconcile_result(d,pid,old)
    monkeypatch.setattr('app.shipping_admin.refund_purchase',lambda *a:{'refund':{'status':'uncertain'}})
    with pytest.raises(HTTPException):m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,rate_id=q.rate_id,refresh_purchase_id=pid),p,d,s)
    assert len(calls)==1 and d.fetchone('SELECT purchase_id FROM shipping_label_purchases')[0]==pid
    assert d.fetchone('SELECT count(*) FROM shipping_label_purchase_history')[0]==0
