import json
from types import SimpleNamespace
import pytest
import httpx
from fastapi import HTTPException
from app.db import Database
from app.label_purchases import purchase_once
from app import shipping_payments as pay


@pytest.mark.parametrize('parameter', ['customer', 'payment_method'])
def test_missing_stripe_resource_is_definite_rejection_only_for_new_authorization(monkeypatch, parameter):
    real_client = httpx.Client
    transport = httpx.MockTransport(lambda request: httpx.Response(400, json={'error': {
        'type': 'invalid_request_error', 'code': 'resource_missing', 'param': parameter}}))
    monkeypatch.setattr(pay.httpx, 'Client', lambda **kw: real_client(transport=transport, **kw))
    settings = SimpleNamespace(stripe_secret_key='sk_test_fake')
    with pytest.raises(pay.PaymentRejected) as error:
        pay._stripe(settings, 'payment_intents', {'amount': 600})
    assert error.value.status_code == 402
    assert 'Add a payment card again' in error.value.detail
    # A lookup/capture failure cannot release the duplicate-purchase guard.
    for path, data in [('payment_intents/pi_old', None), ('payment_intents/pi_old/capture', {})]:
        with pytest.raises(HTTPException) as error:
            pay._stripe(settings, path, data)
        assert not isinstance(error.value, pay.PaymentRejected)


@pytest.fixture
def setup(tmp_path,monkeypatch):
    db=Database('sqlite:///'+str(tmp_path/'payment.db'));db.initialize()
    card={'payment_method_id':'card','provider':'stripe','provider_token':'pm_test','exp_month':12,'exp_year':2099,'last4':'4242','brand':'visa'}
    monkeypatch.setattr(db,'get_payment_method',lambda subject,mid:dict(card) if subject=='owner' and mid=='card' else None)
    monkeypatch.setattr(db,'get_stripe_customer_id',lambda subject:'cus_test')
    calls=[]
    def stripe(settings,path,data=None,key=None):
        calls.append((path,data,key))
        if path=='payment_intents':return {'id':'pi_test','status':'requires_capture'}
        if path.endswith('/capture'):return {'status':'succeeded','amount_received':1200,'currency':'usd'}
        if path=='refunds':return {'id':'re_test','status':'succeeded'}
        return {'id':'pi_test','status':'requires_capture'}
    monkeypatch.setattr(pay,'_stripe',stripe)
    settings=SimpleNamespace(stripe_secret_key='sk_test_fake')
    yield db,settings,calls,stripe
    db.close()


def purchase(db,settings,buy,previous=None):
    return purchase_once(db,offer_id='trade',subject='owner',rate_id='rate',
        buy=lambda metadata:pay.paid_label(db,settings,metadata,'owner','card',buy,customer_quote={'amount':'12.00','currency':'USD'}),
        reconcile=lambda metadata,result:pay.capture_payment(db,settings,metadata.removeprefix('jouft:'),{**result,'status':'label_created','label_url':'https://label'}))


def test_selected_card_authorized_then_carrier_then_captured_once(setup):
    db,s,calls,_=setup;provider=[]
    def buy(metadata):
        assert any(c[0]=='payment_intents' for c in calls)
        provider.append(metadata);return {'status':'label_created','label_url':'https://label'}
    result=purchase(db,s,buy)
    assert result['payment']['method_id']=='card' and result['payment']['status']=='succeeded'
    assert calls[0][1]['amount']==1200 and calls[0][1]['payment_method']=='pm_test'
    assert calls[0][1]['capture_method']=='manual'
    assert purchase(db,s,lambda _:pytest.fail('duplicate carrier purchase'))==result
    assert len(provider)==1 and len([c for c in calls if c[0].endswith('/capture')])==1
    transaction=db.fetchone('SELECT owner_subject,amount,currency,status FROM payment_transactions')
    assert tuple(transaction)==('owner',1200,'usd','succeeded')
    assert db.fetchone('SELECT COUNT(*) FROM payment_transactions')[0]==1


def test_card_ownership_and_expiry_are_enforced(setup,monkeypatch):
    db,s,calls,_=setup
    for subject,method in [('other','card'),('owner','foreign'),('owner',None)]:
        with pytest.raises(HTTPException):pay.selected_card(db,s,subject,method)
    monkeypatch.setattr(db,'get_payment_method',lambda *a:{'payment_method_id':'expired','provider':'stripe','provider_token':'pm_test','exp_month':1,'exp_year':2000})
    monkeypatch.setattr('app.payment_method_maintenance.refresh',lambda *a:db.get_payment_method('owner','expired'))
    with pytest.raises(HTTPException):pay.selected_card(db,s,'owner','card')
    assert calls==[]


def test_decline_never_purchases_postage_and_allows_new_card_attempt(setup,monkeypatch):
    db,s,calls,stripe=setup
    def decline(*a,**kw):raise pay.PaymentRejected(402,'declined')
    monkeypatch.setattr(pay,'_stripe',decline)
    with pytest.raises(HTTPException) as exc:purchase(db,s,lambda _:pytest.fail('must not buy carrier label'))
    assert exc.value.status_code==402
    assert db.fetchone('SELECT COUNT(*) FROM shipping_label_purchases')[0]==0
    assert db.fetchone('SELECT status FROM shipping_label_purchase_history')[0]=='payment_rejected'
    monkeypatch.setattr(pay,'_stripe',stripe)
    assert purchase(db,s,lambda _:{'status':'label_created','label_url':'url'})['payment']['status']=='succeeded'


def test_carrier_timeout_keeps_authorization_without_capture_or_repeat_postage(setup):
    db,s,calls,_=setup
    def timeout(_):raise TimeoutError()
    with pytest.raises(HTTPException):purchase(db,s,timeout)
    row=db.fetchone('SELECT result_json,status FROM shipping_label_purchases')
    saved=json.loads(row[0]);assert row[1]=='uncertain' and saved['payment']['intent_id']=='pi_test'
    assert not any(c[0].endswith('/capture') for c in calls)
    # Reconciled real label captures the original authorization instead of buying again.
    result=purchase(db,s,lambda _:pytest.fail('duplicate postage'))
    assert result['payment']['status']=='succeeded'
    assert len([c for c in calls if c[0]=='payment_intents'])==1


def test_capture_timeout_recovers_same_intent_without_second_postage(setup,monkeypatch):
    db,s,calls,stripe=setup
    def fail_capture(settings,path,data=None,key=None):
        if path.endswith('/capture'):raise TimeoutError()
        return stripe(settings,path,data,key)
    monkeypatch.setattr(pay,'_stripe',fail_capture)
    with pytest.raises(HTTPException):purchase(db,s,lambda _:{'status':'label_created','label_url':'url'})
    row=json.loads(db.fetchone('SELECT result_json FROM shipping_label_purchases')[0])
    assert row['status']=='label_created' and row['payment']['intent_id']=='pi_test'
    monkeypatch.setattr(pay,'_stripe',stripe)
    assert purchase(db,s,lambda _:pytest.fail('duplicate carrier'))['payment']['status']=='succeeded'


def test_card_refund_is_idempotent_and_only_for_paid_labels(setup):
    db,s,calls,_=setup
    result=purchase(db,s,lambda _:{'status':'label_created','label_url':'url'})
    pid=db.fetchone('SELECT purchase_id FROM shipping_label_purchases')[0]
    result=pay.refund_card(db,s,pid,result);pay.refund_card(db,s,pid,result)
    assert len([c for c in calls if c[0]=='refunds'])==1
    assert result['payment']['refund_status']=='succeeded'
    assert db.fetchone('SELECT status FROM payment_transactions')[0]=='refunded'


def test_stripe_wire_uses_idempotency_and_only_definite_declines_allow_retry(monkeypatch):
    import httpx
    original=httpx.Client
    requests=[]
    def handler(request):
        requests.append(request)
        return httpx.Response(402,json={'error':{'type':'card_error','payment_intent':{'status':'requires_payment_method'}}})
    monkeypatch.setattr(pay.httpx,'Client',lambda **kw:original(transport=httpx.MockTransport(handler),**kw))
    with pytest.raises(pay.PaymentRejected):pay._stripe(SimpleNamespace(stripe_secret_key='sk_test_fake'),'payment_intents',{'amount':1200},'idempotent-key')
    assert requests[0].headers['Idempotency-Key']=='idempotent-key'
    assert requests[0].method=='POST' and requests[0].content==b'amount=1200'



def test_recovery_keeps_variable_authorization_and_refunds_actual_payment(setup,monkeypatch):
    db,s,calls,stripe=setup
    def varied(settings,path,data=None,key=None):
        response=stripe(settings,path,data,key)
        if path.endswith('/capture'):response['amount_received']=563
        return response
    monkeypatch.setattr(pay,'_stripe',varied)
    def buy(metadata):return pay.paid_label(db,s,metadata,'owner','card',lambda _:{'status':'label_created','label_url':'url'},customer_quote={'amount':'5.63','currency':'USD','provider_amount':'4.50'})
    result=purchase_once(db,offer_id='trade',subject='owner',rate_id='rate',buy=buy)
    assert calls[0][1]['amount']==563
    pid=db.fetchone('SELECT purchase_id FROM shipping_label_purchases')[0]
    result=pay.refund_card(db,s,pid,result)
    assert db.fetchone('SELECT amount,status FROM payment_transactions')[:]==(563,'refunded')
    assert len([c for c in calls if c[0]=='payment_intents'])==1


def test_unknown_authorization_retries_keep_original_amount(setup,monkeypatch):
    db,s,calls,stripe=setup
    def timeout(settings,path,data=None,key=None):
        if path=='payment_intents':raise TimeoutError()
        return stripe(settings,path,data,key)
    monkeypatch.setattr(pay,'_stripe',timeout)
    with pytest.raises(HTTPException):purchase(db,s,lambda _:{'status':'label_created','label_url':'url'})
    pid,saved=db.fetchone('SELECT purchase_id,result_json FROM shipping_label_purchases')
    previous=json.loads(saved)
    monkeypatch.setattr(pay,'_stripe',stripe)
    result=pay.paid_label(db,s,'jouft:'+pid,'owner','card',lambda _:{'status':'label_created','label_url':'url'},previous,customer_quote={'amount':'6.00','currency':'USD'})
    assert result['payment']['amount']==1200
    assert calls[0][1]['amount']==1200


def test_unavailable_card_persists_is_owner_scoped_and_cannot_be_default(tmp_path):
    db = Database('sqlite:///' + str(tmp_path/'cards.db')); db.initialize()
    def create(identifier, owner, default):
        return db.create_payment_method(payment_method_id=identifier, owner_subject=owner,
            provider='stripe', method_type='card', label='Visa', last4='4242', brand='visa',
            exp_month=12, exp_year=2099, email=None, provider_token='pm_'+identifier, is_default=default)
    assert create('bad', 'owner', True)['is_valid'] is True
    create('good', 'owner', False); create('other', 'other-owner', True)
    db.invalidate_payment_method('owner', 'bad', 'Saved card unavailable. Add another card.')
    bad = db.get_payment_method('owner','bad')
    assert bad['is_valid'] is False and not bad['is_default']
    assert next(m for m in db.list_payment_methods('owner') if m['payment_method_id']=='bad')['invalid_reason'] == bad['invalid_reason']
    db.initialize()
    assert db.get_payment_method('owner','bad')['is_valid'] is False
    assert db.set_default_payment_method('owner','bad') is None
    assert db.set_default_payment_method('owner','good')['is_default']
    db.invalidate_payment_method('owner','other','wrong owner')
    assert db.get_payment_method('other-owner','other')['is_valid'] is True
    with pytest.raises(pay.PaymentRejected):
        pay.selected_card(db,SimpleNamespace(stripe_secret_key='sk_test'),'owner','bad')
    db.close()


def test_missing_card_marks_invalid_but_decline_does_not(setup, monkeypatch):
    db,s,_,_=setup; invalid=[]
    monkeypatch.setattr(db,'invalidate_payment_method',lambda *args:invalid.append(args))
    def unavailable(*args,**kwargs): raise pay.PaymentMethodUnavailable(402,'missing')
    monkeypatch.setattr(pay,'_stripe',unavailable)
    with pytest.raises(pay.PaymentMethodUnavailable):
        purchase(db,s,lambda _:pytest.fail('must not purchase postage'))
    assert invalid and invalid[0][:2]==('owner','card')
    assert db.fetchone('SELECT COUNT(*) FROM shipping_label_purchases')[0]==0
    invalid.clear()
    def declined(*args,**kwargs): raise pay.PaymentRejected(402,'declined')
    monkeypatch.setattr(pay,'_stripe',declined)
    with pytest.raises(pay.PaymentRejected): purchase(db,s,lambda _:pytest.fail('must not buy postage'))
    assert invalid==[]


@pytest.mark.parametrize('customer,unavailable', [(None,True),('cus_test',False)])
def test_detached_card_requires_provider_confirmation(monkeypatch, customer, unavailable):
    real_client=httpx.Client
    def handler(request):
        if request.method=='GET':
            return httpx.Response(200,json={'id':'pm_test','customer':customer})
        return httpx.Response(400,json={'error':{'code':'payment_method_unexpected_state'}})
    monkeypatch.setattr(pay.httpx,'Client',lambda **kw:real_client(transport=httpx.MockTransport(handler),**kw))
    with pytest.raises(HTTPException) as error:
        pay._stripe(SimpleNamespace(stripe_secret_key='sk_test'),'payment_intents',{'payment_method':'pm_test'})
    assert isinstance(error.value,pay.PaymentMethodUnavailable)==unavailable
