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
    monkeypatch.setattr('app.notification_email_batches.COLLECTION_SECONDS',0)
    # Legacy single-item assertions capture the new grouped transport without
    # contacting real providers; dedicated batch tests exercise multiple items.
    def group_adapter(**kw):
        item=kw['items'][0]
        args={k:kw[k] for k in ['settings','to_email','customer_name']}
        args.update({k:item.get(k) for k in ['offer_id','tracking_number','carrier','service_level']})
        if item['kind']=='tracking':
            args.update(status_label=main._tracking_status_label(kw['status_category'].split(':')[-1]),status_details=item.get('status_details'),tracking_eta=item.get('tracking_eta'))
            return main._send_tracking_update_email_if_configured(**args)
        args['label_url']=item.get('label_url')
        if item['kind']=='reminder':
            args['reminder_count']=item.get('reminder_count',1)
            return main._send_shipping_reminder_email_if_configured(**args)
        return main._send_label_email_if_configured(**args)
    monkeypatch.setattr(main,'_send_shipping_email_group',group_adapter)
    monkeypatch.setattr(main,'_shippo_quote_rate',lambda **kw:{'status':'quoted','rate_id':'rate','amount':'9','currency':'USD','carrier':'USPS','service_level':'Ground'})
    calls=[]
    def provider(**kw):calls.append(kw);return {'status':'label_created','transaction_id':'tx','label_url':'https://label','tracking_number':'TRACK','carrier':'USPS','service_level':'Ground'}
    monkeypatch.setattr(main,'_shippo_buy_label_from_rate',provider)
    from app import shipping_payments
    monkeypatch.setattr(d,'get_payment_method',lambda subject,mid: {'payment_method_id':mid,'provider':'stripe','provider_token':'pm_test','exp_month':12,'exp_year':2099,'brand':'visa','last4':'4242'} if mid=='card' else None)
    monkeypatch.setattr(d,'get_stripe_customer_id',lambda subject:'cus_test')
    authorized={}
    def stripe(settings,path,data=None,key=None):
        if path=='payment_intents':
            authorized['amount']=data['amount']
            return {'id':'pi_test','status':'requires_capture'}
        if path.endswith('/capture'):return {'id':'pi_test','status':'succeeded','amount_received':authorized['amount'],'currency':'usd'}
        return {'id':'pi_test','status':'requires_capture'}
    monkeypatch.setattr(shipping_payments,'_stripe',stripe)
    yield main,d,Settings(shippo_api_key='test',stripe_secret_key='sk_test_fake',shippo_flat_rate_enabled=False),offer,calls
    d.close()


def test_explicit_confirm_quote_then_one_label_and_read_only_reprint(flow):
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{})
    with pytest.raises(HTTPException):m.create_shipping_labels('trade',ShippingLabelCreateRequest(),p,d,s)
    with pytest.raises(HTTPException):m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id="card",rate_id='fake'),p,d,s)
    assert calls==[]
    q=m.get_shipping_quote('trade',p,d,s);assert q.confirmation['parcel']['weight_oz']>0 and q.expires_at
    payload=ShippingLabelCreateRequest(confirmed=True,payment_method_id="card",rate_id=q.rate_id)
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
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{});q=m.get_shipping_quote('trade',p,d,s);payload=ShippingLabelCreateRequest(confirmed=True,payment_method_id="card",rate_id=q.rate_id)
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
    saved_addresses = []
    def accept(**kw):
        saved_addresses.append(kw['receive_address'])
        return accepted
    monkeypatch.setattr(d,'finalize_trade_offer_acceptance',accept)
    monkeypatch.setattr(m,'_subject_has_complete_shipping_address',lambda *a:True)
    monkeypatch.setattr(m,'_require_subscription_entitlement',lambda *a:None)
    monkeypatch.setattr(m,'_profile_subject_first_name',lambda *a:'Member')
    monkeypatch.setattr(m,'_auto_create_labels_for_accepted_offer_and_notify',lambda **kw:pytest.fail('Automatic label purchase'))
    result=m.action_offer('trade',OfferActionRequest(status='accepted',selected_offered_listing_id='source',receive_address=ShippingAddress(full_name=' Member ', address_line1='123 Main ', city='Austin', state=' tx ', postal_code='78701', country=' us ')),AuthPrincipal('clerk','sender',{}),d,s)
    assert result.status=='accepted' and calls==[]
    assert saved_addresses[0]['full_name'] == 'Member'
    assert saved_addresses[0]['address_line1'] == '123 Main'
    assert saved_addresses[0]['state'] == 'TX' and saved_addresses[0]['country'] == 'US'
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


def test_customer_price_does_not_replace_actual_provider_postage_cost(flow):
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{});s.shippo_flat_rate_enabled=True
    q=m.get_shipping_quote('trade',p,d,s)
    assert q.amount=='11.00'
    response=m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id="card",rate_id=q.rate_id),p,d,s)
    assert response['shipments'][0]['shipping_cost_amount']=='9'

@pytest.mark.parametrize('state,country', [('HI','US'),('AK','US'),('PR','US'),('AE','US'),('TX','CA')])
def test_standard_shipping_excludes_unsupported_regions(state,country):
    from app.main import _require_standard_shipping_region
    with pytest.raises(HTTPException):
        _require_standard_shipping_region({'state':state,'country':country})


def test_standard_policy_and_estimate():
    from app.main import _shipping_confirmation_snapshot, _shipping_delivery_estimate, _require_standard_shipping_region
    _require_standard_shipping_region({'state':'DC','country':'US'},{'state':'CA','country':'US'})
    snapshot=_shipping_confirmation_snapshot({}, {}, 12, {'length':12,'width':10,'height':3})
    assert snapshot['parcel']=={'weight_oz':12.0,'length':12,'width':10,'height':3,'distance_unit':'in'}
    assert 'quoted price' in snapshot['limitations']
    estimate=_shipping_delivery_estimate({'estimated_days':3})
    assert estimate['estimated_arrival_date'] and 'if handed to the carrier today' in estimate['delivery_estimate']
    assert _shipping_delivery_estimate({})['estimated_arrival_date'] is None


def test_shippo_receives_estimated_parcel_and_preserves_carrier_estimate(monkeypatch):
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
    quote=main._shippo_quote_rate(settings=Settings(shippo_api_key='test'),from_addr=address,to_addr=address,parcel_weight_oz=12,parcel_dimensions={'length':12,'width':10,'height':3})
    assert sent[0]['parcels'][0]=={'length':'12.0','width':'10.0','height':'3.0','distance_unit':'in','weight':'12.0','mass_unit':'oz'}
    assert quote['amount']=='13.25' and quote['estimated_arrival_date']
    assert main._apply_customer_shipping_price(settings=Settings(),quote=quote)['amount']=='17.00'


def test_expired_label_replacement_is_durable_and_retry_does_not_buy_twice(flow,monkeypatch):
    import json
    from datetime import datetime,timedelta,timezone
    from app.label_purchases import reconcile_result
    from app.shipping_admin import get_purchase
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{})
    q=m.get_shipping_quote('trade',p,d,s)
    m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id="card",rate_id=q.rate_id),p,d,s)
    purchase_id=d.fetchone('SELECT purchase_id FROM shipping_label_purchases')[0]
    old=get_purchase(d,purchase_id)['result'];old['purchased_at']=(datetime.now(timezone.utc)-timedelta(days=31)).isoformat()
    reconcile_result(d,purchase_id,old)
    def refund(db,settings,pid,actor):
        result=get_purchase(db,pid)['result'];result['refund']={'status':'PENDING'};reconcile_result(db,pid,result);return result
    monkeypatch.setattr('app.shipping_admin.refund_purchase',refund)
    payload=ShippingLabelCreateRequest(confirmed=True,payment_method_id="card",rate_id=q.rate_id,refresh_purchase_id=purchase_id)
    m.create_shipping_labels('trade',payload,p,d,s)
    m.create_shipping_labels('trade',payload,p,d,s)
    assert len(calls)==2
    assert d.fetchone('SELECT count(*) FROM shipping_label_purchase_history')[0]==1
    assert d.fetchone('SELECT count(*) FROM shipping_label_purchases')[0]==1
    assert get_purchase(d,purchase_id)['result']['refund']['status']=='PENDING'


def test_young_label_cannot_be_replaced(flow,monkeypatch):
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{})
    q=m.get_shipping_quote('trade',p,d,s)
    m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id="card",rate_id=q.rate_id),p,d,s)
    purchase_id=d.fetchone('SELECT purchase_id FROM shipping_label_purchases')[0]
    with pytest.raises(HTTPException) as e:
        m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id="card",rate_id=q.rate_id,refresh_purchase_id=purchase_id),p,d,s)
    assert e.value.status_code==409 and len(calls)==1


def test_refund_uncertain_blocks_replacement_and_retains_original_purchase(flow,monkeypatch):
    from datetime import datetime,timedelta,timezone
    from app.label_purchases import reconcile_result
    from app.shipping_admin import get_purchase
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{});q=m.get_shipping_quote('trade',p,d,s)
    m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id="card",rate_id=q.rate_id),p,d,s)
    pid=d.fetchone('SELECT purchase_id FROM shipping_label_purchases')[0]
    old=get_purchase(d,pid)['result'];old['purchased_at']=(datetime.now(timezone.utc)-timedelta(days=31)).isoformat();reconcile_result(d,pid,old)
    monkeypatch.setattr('app.shipping_admin.refund_purchase',lambda *a:{'refund':{'status':'uncertain'}})
    with pytest.raises(HTTPException):m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id="card",rate_id=q.rate_id,refresh_purchase_id=pid),p,d,s)
    assert len(calls)==1 and d.fetchone('SELECT purchase_id FROM shipping_label_purchases')[0]==pid
    assert d.fetchone('SELECT count(*) FROM shipping_label_purchase_history')[0]==0


def test_legacy_missing_receive_snapshots_can_use_reviewed_profile_addresses(flow):
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{})
    o['from_receive_address']=None;o['to_receive_address']={'full_name':'Member','country':'US'}
    q=m.get_shipping_quote('trade',p,d,s)
    response=m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id="card",rate_id=q.rate_id),p,d,s)
    assert response['count']==1 and len(calls)==1


def test_incomplete_receive_address_returns_actionable_error_before_provider(flow,monkeypatch):
    m,d,s,o,calls=flow
    monkeypatch.setattr(m,'_receive_address_snapshot_from_offer',lambda **kw:{'name':'Member','country':'US'})
    monkeypatch.setattr(m,'_shippo_quote_rate',lambda **kw:pytest.fail('Incomplete addresses must not reach Shippo'))
    with pytest.raises(HTTPException) as exc:m.get_shipping_quote('trade',AuthPrincipal('clerk','sender',{}),d,s)
    assert exc.value.status_code==400 and 'complete receive address' in exc.value.detail
    assert calls==[]


def test_only_destinationless_legacy_snapshots_fall_back_to_profile():
    from types import SimpleNamespace
    from app.main import _receive_address_snapshot_from_offer
    from app.settings import Settings
    profile={'shipping_full_name':'Member','shipping_address_line1':'123 Current Street','shipping_city':'Austin','shipping_state':'TX','shipping_postal_code':'78701','shipping_country':'US'}
    db=SimpleNamespace(get_user_profile_quiz=lambda subject:profile)
    offer={'from_subject':'member','from_receive_address':{'full_name':'Member','country':'US'}}
    resolved=_receive_address_snapshot_from_offer(offer=offer,subject='member',db=db,settings=Settings())
    assert resolved['line1']=='123 Current Street' and resolved['state']=='TX'
    offer['from_receive_address']={'full_name':'Member','address_line1':'456 Agreed Street','city':'Edison','state':'NJ','postal_code':'08817','country':'US'}
    assert _receive_address_snapshot_from_offer(offer=offer,subject='member',db=db,settings=Settings())['line1']=='456 Agreed Street'
    offer['from_receive_address']={'address_line1':'Partial agreed address','country':'US'}
    partial=_receive_address_snapshot_from_offer(offer=offer,subject='member',db=db,settings=Settings())
    assert partial['line1']=='Partial agreed address' and partial['state'] is None


def test_legacy_placeholder_gets_confirmed_addresses_for_label_download(flow):
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{})
    d.execute("INSERT INTO trade_shipments (shipment_id,offer_id,from_subject,to_subject,from_listing_id,to_listing_id,carrier,service_level,tracking_number,label_url,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",('legacy','trade','sender','recipient','listing1','listing2','USPS','Priority Mail','TRD-placeholder','','awaiting_address','now','now'));d.commit()
    q=m.get_shipping_quote('trade',p,d,s)
    response=m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id="card",rate_id=q.rate_id),p,d,s)
    saved=d.get_trade_shipment_by_id('legacy')
    assert saved['from_address_line1']==q.confirmation['from']['line1']
    assert saved['to_address_line1']==q.confirmation['to']['line1']
    assert saved['to_postal_code']==q.confirmation['to']['postal']
    assert saved['label_url']=='https://label' and len(calls)==1


@pytest.mark.parametrize('missing', ['full_name', 'address_line1', 'city', 'state', 'postal_code', 'country', 'all', 'name_only'])
def test_acceptance_rejects_incomplete_selected_address_even_with_complete_profile(flow, monkeypatch, missing):
    from app.schemas import OfferActionRequest, ShippingAddress
    m, d, s, o, calls = flow
    o.update(status='proposed', offered_listing_ids=['source'])
    monkeypatch.setattr(m, '_subject_has_complete_shipping_address', lambda *a: True)
    monkeypatch.setattr(m, '_require_subscription_entitlement', lambda *a: None)
    monkeypatch.setattr(d, 'finalize_trade_offer_acceptance', lambda **kw: pytest.fail('Invalid address persisted'))
    address = dict(full_name='Member', address_line1='123 Main', city='Austin', state='TX', postal_code='78701', country='US')
    if missing == 'all':
        address = {}
    elif missing == 'name_only':
        address = dict(full_name='Member', country='US')
    else:
        address[missing] = '   '
    with pytest.raises(HTTPException) as error:
        m.action_offer('trade', OfferActionRequest(status='accepted', selected_offered_listing_id='source', receive_address=ShippingAddress(**address)), AuthPrincipal('clerk', 'sender', {}), d, s)
    assert error.value.status_code == 400
    assert 'complete receive shipping address' in error.value.detail
    assert calls == []


@pytest.mark.parametrize('state,country', [('HI', 'US'), ('AK', 'US'), ('ON', 'CA')])
def test_acceptance_rejects_selected_address_outside_shipping_region(flow, monkeypatch, state, country):
    from app.schemas import OfferActionRequest, ShippingAddress
    m, d, s, o, calls = flow
    o.update(status='proposed', offered_listing_ids=['source'])
    monkeypatch.setattr(m, '_subject_has_complete_shipping_address', lambda *a: True)
    monkeypatch.setattr(m, '_require_subscription_entitlement', lambda *a: None)
    monkeypatch.setattr(d, 'finalize_trade_offer_acceptance', lambda **kw: pytest.fail('Unsupported address persisted'))
    address = ShippingAddress(full_name='Member', address_line1='123 Main', city='City', state=state, postal_code='12345', country=country)
    with pytest.raises(HTTPException) as error:
        m.action_offer('trade', OfferActionRequest(status='accepted', selected_offered_listing_id='source', receive_address=address), AuthPrincipal('clerk', 'sender', {}), d, s)
    assert error.value.status_code == 400
    assert 'contiguous' in error.value.detail
    assert calls == []


def test_shipping_progress_exposes_both_legs_without_other_partys_label_or_address(flow, monkeypatch):
    m,d,s,o,calls=flow
    shipments=[{'from_subject':'sender','tracking_status':'TRANSIT','status':'label_created','label_url':'private-own','from_address_line1':'private-own-address'}, {'from_subject':'recipient','tracking_status':'PRE_TRANSIT','status':'label_created','label_url':'private-other','from_address_line1':'private-other-address'}]
    monkeypatch.setattr(d,'list_shipments_for_offer',lambda _:shipments)
    s.shipping_reminder_auto_track=False
    result=m.list_shipping_labels('trade',AuthPrincipal('clerk','sender',{}),d,s)
    assert len(result['shipments'])==1
    assert result['shipments'][0]['from_subject']=='sender'
    assert result['shipping_progress']==[{'from_subject':'sender','tracking_status':'TRANSIT','status':'label_created'}, {'from_subject':'recipient','tracking_status':'PRE_TRANSIT','status':'label_created'}]


def test_quote_binds_estimated_parcel_and_customer_price(flow,monkeypatch):
    m,d,s,o,calls=flow
    s.shippo_flat_rate_enabled=True
    profile={'estimated_weight_oz':24,'estimated_length_in':12,'estimated_width_in':10,'estimated_height_in':4}
    monkeypatch.setattr(d,'get_listing_by_id',lambda _: {'category':'shoes','analysis':{'item_profile':{'shipping_profile':profile}}})
    requests=[]
    def quote(**kw):
        requests.append(kw)
        return {'status':'quoted','rate_id':'rate','amount':'7.25','currency':'USD','carrier':'USPS','service_level':'Ground'}
    monkeypatch.setattr(m,'_shippo_quote_rate',quote)
    principal=AuthPrincipal('clerk','sender',{})
    q=m.get_shipping_quote('trade',principal,d,s)
    assert requests[0]['parcel_weight_oz']==24
    assert requests[0]['parcel_dimensions']=={'length':12,'width':10,'height':4}
    assert q.amount=='9.00'
    assert q.confirmation['parcel']=={'weight_oz':24,'length':12,'width':10,'height':4,'distance_unit':'in'}
    profile['estimated_length_in']=13
    with pytest.raises(HTTPException) as error:
        m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id="card",rate_id=q.rate_id),principal,d,s)
    assert error.value.status_code==409
    assert calls==[]


def test_missing_or_foreign_card_blocks_carrier_purchase(flow):
    m,d,s,o,calls=flow;p=AuthPrincipal('clerk','sender',{})
    q=m.get_shipping_quote('trade',p,d,s)
    for method in [None,'foreign']:
        with pytest.raises(HTTPException) as error:
            m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,rate_id=q.rate_id,payment_method_id=method),p,d,s)
        assert error.value.status_code==402
    assert calls==[]
    assert d.fetchone('SELECT COUNT(*) FROM shipping_label_purchases')[0]==0


@pytest.mark.parametrize('carrier_cost,customer_price,cents', [
    ('2','6.00',600), ('3','6.00',600), ('4.49','6.00',600),
    ('4.50','6.00',600), ('8','10.00',1000), ('11.93','15.00',1500),
])
def test_carrier_rate_stays_separate_from_quoted_card_charge(flow,monkeypatch,carrier_cost,customer_price,cents):
    m,d,s,o,calls=flow
    monkeypatch.setattr(m,'_shippo_quote_rate',lambda **kw:{'status':'quoted','rate_id':'rate','amount':carrier_cost,'currency':'USD','carrier':'USPS','service_level':'Ground'})
    p=AuthPrincipal('clerk','sender',{})
    q=m.get_shipping_quote('trade',p,d,s)
    assert q.amount==customer_price
    response=m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id='card',rate_id=q.rate_id),p,d,s)
    assert response['shipments'][0]['shipping_cost_amount']==carrier_cost
    assert calls[0]['rate_id']=='rate'
    transaction=d.fetchone('SELECT amount,status FROM payment_transactions')
    assert tuple(transaction)==(cents,'succeeded')
    import json
    purchase=json.loads(d.fetchone('SELECT result_json FROM shipping_label_purchases')[0])
    assert purchase['payment']['amount']==cents
    assert purchase['payment']['provider_amount']==carrier_cost
    assert f'USD {customer_price}' in purchase['payment']['authorization_text']
    m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id='card',rate_id=q.rate_id),p,d,s)
    assert len(calls)==1


def test_unpurchased_quote_from_previous_pricing_policy_requires_refresh(flow):
    import json
    m,d,s,o,calls=flow
    p=AuthPrincipal('clerk','sender',{})
    q=m.get_shipping_quote('trade',p,d,s)
    saved=json.loads(d.fetchone('SELECT snapshot_json FROM shipping_label_quotes')[0])
    saved.pop('pricing_policy')
    saved['amount']='12.00'
    d.execute('UPDATE shipping_label_quotes SET snapshot_json=?',(json.dumps(saved),));d.commit()
    with pytest.raises(HTTPException) as error:
        m.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id='card',rate_id=q.rate_id),p,d,s)
    assert error.value.status_code==409
    assert not calls
    assert d.fetchone('SELECT COUNT(*) FROM payment_transactions')[0]==0


def test_larger_parcel_can_be_quoted_and_purchased_without_old_flat_allowance(flow,monkeypatch):
    main,db,settings,offer,postage=flow
    profile={'estimated_weight_oz':160,'estimated_length_in':20,'estimated_width_in':16,'estimated_height_in':10}
    monkeypatch.setattr(db,'get_listing_by_id',lambda _:{'category':'handbag','analysis':{'item_profile':{'shipping_profile':profile}}})
    sent=[]
    def quote(**kwargs):
        sent.append(kwargs)
        return {'status':'quoted','rate_id':'large-rate','amount':'20.00','currency':'USD','carrier':'USPS','service_level':'Ground'}
    monkeypatch.setattr(main,'_shippo_quote_rate',quote)
    p=AuthPrincipal('clerk','sender',{})
    q=main.get_shipping_quote('trade',p,db,settings)
    assert sent[0]['parcel_weight_oz']==160
    assert sent[0]['parcel_dimensions']=={'length':20,'width':16,'height':10}
    assert 'allowance' not in q.confirmation
    assert '5 lb' not in q.confirmation['limitations']
    assert q.amount=='25.00'
    main.create_shipping_labels('trade',ShippingLabelCreateRequest(confirmed=True,payment_method_id='card',rate_id=q.rate_id),p,db,settings)
    assert len(postage)==1 and postage[0]['rate_id']=='large-rate'
    assert db.fetchone('SELECT amount FROM payment_transactions')[0]==2500
