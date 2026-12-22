from datetime import datetime,timezone
from types import SimpleNamespace
import pytest
from app.db import Database
from app import payment_receipts,notification_delivery

@pytest.fixture
def receipt_db(tmp_path):
    db=Database('sqlite:///'+str(tmp_path/'receipts.db'));db.initialize()
    db.get_billing_profile_by_stripe_customer_id=lambda customer: {'owner_subject':'owner'} if customer=='cus_own' else None
    yield db
    db.close()


def charge(**changes):
    return {'id':'ch_paid','customer':'cus_own','paid':True,'captured':True,'amount':800,'currency':'usd',
        'created':int(datetime.now(timezone.utc).timestamp()),'description':'Shipping <label>',
        'payment_method_details':{'card':{'brand':'visa','last4':'4242'}},'receipt_url':'https://pay.stripe.com/receipt','livemode':False,**changes}


def test_captured_payment_receipt_survives_replays_without_duplicate_send(receipt_db,monkeypatch):
    db=receipt_db;sent=[]
    monkeypatch.setattr(payment_receipts,'send_receipt',lambda db,settings,owner,payload:sent.append((owner,payload)) or 'sent_test')
    settings=SimpleNamespace(app_env='local')
    key=payment_receipts.queue_receipt(db,charge())
    notification_delivery.drain(db,settings,only_event=key)
    assert payment_receipts.queue_receipt(db,charge())==key
    notification_delivery.drain(db,settings,only_event=key)
    assert len(sent)==1 and sent[0][0]=='owner'
    text=payment_receipts.receipt_content(sent[0][1])
    assert 'USD 8.00' in text[1] and '4242' in text[1] and 'ch_paid' in text[1]
    assert 'https://pay.stripe.com/receipt' in text[1]
    assert 'Shipping &lt;label&gt;' in text[2]


@pytest.mark.parametrize('changes',[{'paid':False},{'captured':False},{'amount':0},{'customer':'other'}])
def test_no_receipt_for_failed_authorized_free_or_unowned_payments(receipt_db,changes):
    assert payment_receipts.queue_receipt(receipt_db,charge(**changes)) is None
    assert receipt_db.fetchone('SELECT COUNT(*) FROM notification_events')[0]==0


def test_ambiguous_send_is_not_automatically_repeated(receipt_db,monkeypatch):
    sent=[]
    monkeypatch.setattr(payment_receipts,'send_receipt',lambda *args:sent.append(1) or 'unknown_ses_timeout')
    key=payment_receipts.queue_receipt(receipt_db,charge())
    notification_delivery.drain(receipt_db,SimpleNamespace(app_env='local'),only_event=key)
    notification_delivery.drain(receipt_db,SimpleNamespace(app_env='local'),only_event=key)
    assert sent==[1]
    assert receipt_db.fetchone("SELECT state FROM notification_deliveries WHERE channel='payment_email'")[0]=='unknown'
