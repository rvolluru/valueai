from types import SimpleNamespace
import pytest
from fastapi import HTTPException
from app.payment_history import card_transactions


def test_charge_history_is_customer_scoped_paginated_and_redacted(monkeypatch):
    from app import payment_history
    calls=[]
    charges=[{'id':'ch_1','customer':'cus_mine','created':1700000000,'amount':800,'currency':'usd','paid':True,'captured':True,'amount_refunded':200,'description':'Shipping label','receipt_url':'https://pay.stripe.com/receipt','payment_method_details':{'card':{'brand':'visa','last4':'4242','fingerprint':'private'}}},
             {'id':'other','customer':'cus_other','payment_method_details':{'card':{}}},
             {'id':'ch_bank','customer':'cus_mine','payment_method_details':{'us_bank_account':{}}}]
    class Client:
        def __init__(self,**kw):pass
        def __enter__(self):return self
        def __exit__(self,*args):pass
        def get(self,url,**kw):calls.append(kw);return SimpleNamespace(status_code=200,json=lambda:{'data':charges,'has_more':True})
    monkeypatch.setattr(payment_history.httpx,'Client',Client)
    owners=[]
    db=SimpleNamespace(get_stripe_customer_id=lambda subject:owners.append(subject) or 'cus_mine')
    result=card_transactions(db,SimpleNamespace(stripe_secret_key='secret'),'me','previous')
    assert owners==['me']
    assert calls[0]['params']=={'customer':'cus_mine','limit':50,'starting_after':'previous'}
    assert len(result['items'])==1
    item=result['items'][0]
    assert item['status']=='partially_refunded' and item['refunded_amount']==200
    assert item['card_last4']=='4242' and 'fingerprint' not in str(item)
    assert result['next_cursor']=='ch_bank'
    assert 'stripe_customer_id' not in item


def test_no_customer_is_empty_and_missing_configuration_is_error():
    settings=SimpleNamespace(stripe_secret_key=None)
    assert card_transactions(SimpleNamespace(get_stripe_customer_id=lambda _:None),settings,'me')['items']==[]
    with pytest.raises(HTTPException) as error:
        card_transactions(SimpleNamespace(get_stripe_customer_id=lambda _:'cus'),settings,'me')
    assert error.value.status_code==503

@pytest.mark.parametrize('changes,status',[
    ({'paid':True,'captured':False},'authorized'),
    ({'paid':False,'status':'failed'},'failed'),
    ({'paid':True,'captured':True},'succeeded'),
    ({'paid':True,'refunded':True,'amount_refunded':600},'refunded'),
])
def test_payment_statuses(monkeypatch,changes,status):
    from app import payment_history
    charge={'id':'ch','customer':'cus','created':1700000000,'amount':600,'currency':'usd','livemode':True,'receipt_url':'javascript:bad','failure_code':'card_declined','outcome':{'reason':'insufficient_funds'},'payment_method_details':{'card':{'brand':'visa','last4':'4242'}},**changes}
    class Client:
        def __init__(self,**kw):pass
        def __enter__(self):return self
        def __exit__(self,*args):pass
        def get(self,*args,**kw):return SimpleNamespace(status_code=200,json=lambda:{'data':[charge],'has_more':False})
    monkeypatch.setattr(payment_history.httpx,'Client',Client)
    result=card_transactions(SimpleNamespace(get_stripe_customer_id=lambda _:'cus'),SimpleNamespace(stripe_secret_key='secret'),'me')
    assert result['items'][0]['status']==status
    assert result['items'][0]['failure_reason']==('Insufficient funds.' if status=='failed' else None)
    assert bool(result['items'][0]['failure_action'])==(status=='failed')
    assert result['items'][0]['receipt_url'] is None
    assert result['items'][0]['test_mode'] is False
    assert result['next_cursor'] is None


def test_provider_failure_is_not_reported_as_empty_history(monkeypatch):
    from app import payment_history
    class Client:
        def __init__(self,**kw):pass
        def __enter__(self):return self
        def __exit__(self,*args):pass
        def get(self,*args,**kw):raise payment_history.httpx.ConnectError('unavailable')
    monkeypatch.setattr(payment_history.httpx,'Client',Client)
    with pytest.raises(HTTPException) as error:
        card_transactions(SimpleNamespace(get_stripe_customer_id=lambda _:'cus'),SimpleNamespace(stripe_secret_key='secret'),'me')
    assert error.value.status_code==502


@pytest.mark.parametrize('code,expected',[
    ('insufficient_funds','Insufficient funds.'),
    ('expired_card','This card has expired.'),
    ('authentication_required','Your bank requires additional verification.'),
    ('incorrect_cvc','The card security code could not be verified.'),
    ('do_not_honor','Your card was declined.'),
    ('fraudulent','Your card was declined.'),
    ('lost_card','Your card was declined.'),
    ('stolen_card','Your card was declined.'),
    ('unrecognized','The payment could not be completed. No specific reason was provided.'),
])
def test_safe_failure_details(code,expected):
    from app.payment_history import failure_details
    reason,action=failure_details({'status':'failed','failure_code':'card_declined' if code!='unrecognized' else None,
        'outcome':{'reason':code},'failure_message':'Private merchant data: estimated value $9999; risk score 90'})
    assert reason==expected
    assert action and '9999' not in reason+action and 'risk' not in reason+action


def test_success_and_sensitive_outcome_never_disclose_failure_evidence():
    from app.payment_history import failure_details
    assert failure_details({'status':'succeeded','paid':True,'failure_code':'expired_card'})==(None,None)
    reason,_=failure_details({'status':'failed','failure_code':'insufficient_funds','outcome':{'type':'blocked','reason':'fraudulent'}})
    assert reason=='Your card was declined.'
