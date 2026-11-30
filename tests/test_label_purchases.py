import json
from concurrent.futures import ThreadPoolExecutor
from threading import Event
import pytest
from fastapi import HTTPException
from app.db import Database
from app.label_purchases import purchase_once, save_quote, require_quote

@pytest.fixture
def db(tmp_path):
    db=Database('sqlite:///'+str(tmp_path/'labels.db'));db.initialize();yield db;db.close()


def buy(db, action, **kw):
    return purchase_once(db,offer_id='trade',subject='sender',rate_id='rate',buy=action,**kw)


def test_retries_return_saved_label_without_another_charge(db):
    calls=[]
    def purchase(metadata):
        calls.append(metadata);return {'status':'label_created','transaction_id':'tx','label_url':'https://label'}
    first=buy(db,purchase)
    assert buy(db,lambda _:pytest.fail('Duplicate purchase'))==first
    assert len(calls)==1 and calls[0].startswith('jouft:')


def test_provider_timeout_is_persisted_and_cannot_be_reposted(db):
    def timeout(_):raise TimeoutError()
    with pytest.raises(HTTPException):buy(db,timeout)
    assert db.fetchone('SELECT status FROM shipping_label_purchases')[0]=='uncertain'
    with pytest.raises(HTTPException):buy(db,lambda _:pytest.fail('Duplicate charge'))


def test_crash_after_intent_requires_reconciliation(db):
    db.execute("INSERT INTO shipping_label_purchases VALUES ('id','trade','sender','rate','purchasing','{}','now','now')");db.commit()
    with pytest.raises(HTTPException):buy(db,lambda _:pytest.fail('Duplicate charge'))
    result=buy(db,lambda _:pytest.fail('Duplicate charge'),reconcile=lambda metadata,previous:{'status':'label_created','transaction_id':'recovered','label_url':'url'})
    assert result['transaction_id']=='recovered'
    assert db.fetchone('SELECT status FROM shipping_label_purchases')[0]=='purchased'


def test_competing_connections_cannot_both_purchase(db):
    second=Database(db.url);entered=Event();release=Event()
    def held(_):entered.set();assert release.wait(5);return {'status':'label_created','label_url':'url'}
    try:
        with ThreadPoolExecutor() as pool:
            pending=pool.submit(buy,db,held);assert entered.wait(5)
            try:
                with pytest.raises(HTTPException):buy(second,lambda _:pytest.fail('Duplicate charge'))
            finally:release.set()
            assert pending.result()['label_url']=='url'
    finally:second.close()


def test_separate_members_have_independent_purchases(db):
    for subject in ['sender','recipient']:
        purchase_once(db,offer_id='trade',subject=subject,rate_id=subject,buy=lambda _:{'status':'label_created','label_url':'url'})
    assert db.fetchone('SELECT count(*) FROM shipping_label_purchases')[0]==2


def test_quotes_are_scoped_expire_and_reject_address_package_changes(db):
    snapshot={'from':{'city':'Austin'},'to':{'city':'Boston'},'parcel':{'weight_oz':16}}
    save_quote(db,offer_id='trade',subject='sender',rate_id='rate',snapshot={**snapshot,'amount':'10'})
    assert require_quote(db,offer_id='trade',subject='sender',rate_id='rate',snapshot=snapshot)['amount']=='10'
    for subject,rate,changed in [('other','rate',snapshot),('sender','fake',snapshot),('sender','rate',{**snapshot,'parcel':{'weight_oz':32}})]:
        with pytest.raises(HTTPException):require_quote(db,offer_id='trade',subject=subject,rate_id=rate,snapshot=changed)
    db.execute("UPDATE shipping_label_quotes SET expires_at='2000-01-01T00:00:00+00:00'");db.commit()
    with pytest.raises(HTTPException):require_quote(db,offer_id='trade',subject='sender',rate_id='rate',snapshot=snapshot)


def test_failed_or_queued_provider_result_does_not_allow_repeat_purchase(db):
    with pytest.raises(HTTPException):buy(db,lambda _:{'status':'awaiting_label_url','transaction_id':'tx'})
    with pytest.raises(HTTPException):buy(db,lambda _:pytest.fail('Duplicate charge'))


def test_default_request_requires_explicit_confirmation():
    from app.schemas import ShippingLabelCreateRequest
    assert ShippingLabelCreateRequest().confirmed is False
