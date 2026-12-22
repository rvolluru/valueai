from concurrent.futures import ThreadPoolExecutor
from threading import Event
import pytest
from fastapi import HTTPException
from app.db import Database
from app.label_purchases import purchase_once
from app.notification_delivery import record_notification


def test_migrations_are_repeatable_after_restart(pg):
    pg.insert_item('persistent-item');pg.initialize()
    restart=Database(pg.url)
    try:
        restart.initialize()
        assert restart.fetchone('SELECT item_id FROM items WHERE item_id=%s',('persistent-item',))[0]=='persistent-item'
    finally:restart.close()


def test_analysis_advisory_lock_excludes_other_sessions_and_releases_on_disconnect(pg):
    other=Database(pg.url)
    try:
        with pg.analysis_execution_lock('job') as acquired:
            assert acquired
            with other.analysis_execution_lock('job') as competing:assert not competing
        with other.analysis_execution_lock('job') as released:assert released
        with pg.analysis_execution_lock('crash') as acquired:
            assert acquired
            pg.close()
            with other.analysis_execution_lock('crash') as recovered:assert recovered
    finally:other.close()


def test_label_purchase_cannot_charge_twice_across_connections(pg):
    other=Database(pg.url);entered=Event();release=Event();calls=[]
    def carrier(metadata):
        calls.append(metadata);entered.set();assert release.wait(5)
        return {'status':'label_created','label_url':'https://example.invalid/label'}
    def buy(db,action):return purchase_once(db,offer_id='trade',subject='owner',rate_id='rate',buy=action)
    try:
        with ThreadPoolExecutor(2) as pool:
            first=pool.submit(buy,pg,carrier);assert entered.wait(5)
            try:
                with pytest.raises(HTTPException):buy(other,lambda _:pytest.fail('duplicate provider charge'))
            finally:release.set()
            assert first.result()['label_url']
        assert buy(other,lambda _:pytest.fail('duplicate retry charge'))['label_url']
        assert len(calls)==1
    finally:other.close()


def test_uncertain_purchase_survives_restart_without_reposting(pg):
    def timeout(_):raise TimeoutError('provider outcome unknown')
    with pytest.raises(HTTPException):purchase_once(pg,offer_id='trade',subject='owner',rate_id='rate',buy=timeout)
    restart=Database(pg.url)
    try:
        with pytest.raises(HTTPException):purchase_once(restart,offer_id='trade',subject='owner',rate_id='rate',buy=lambda _:pytest.fail('unsafe repost'))
        assert restart.fetchone('SELECT status FROM shipping_label_purchases')[0]=='uncertain'
    finally:restart.close()


def test_notification_source_deduplicates_across_connections(pg):
    def write(_):
        db=Database(pg.url)
        try:return record_notification(db,dict(owner_subject='owner',type='trade',title='Trade accepted',body='Ready',entity_id='trade'),source_key='same-event')
        finally:db.close()
    with ThreadPoolExecutor(4) as pool:list(pool.map(write,range(4)))
    assert pg.fetchone('SELECT COUNT(*) FROM user_notifications')[0]==1


def test_failed_transaction_does_not_poison_next_connection(pg):
    with pytest.raises(Exception):
        with pg._pg.transaction():
            pg.execute('INSERT INTO nonexistent_regression_table VALUES (1)')
    assert pg.fetchone('SELECT 1')[0]==1


def test_duplicate_active_trade_is_rejected_across_postgresql_sessions(pg):
    from app.db import ActiveTradeRequestError
    from test_trade_creation_guard import offer
    other=Database(pg.url)
    try:
        assert pg.create_trade_offer(**offer('first'))['offer_id']=='first'
        with pytest.raises(ActiveTradeRequestError):other.create_trade_offer(**offer('second'))
        pg.execute("UPDATE trade_offers SET status='declined'");pg.commit()
        assert other.create_trade_offer(**offer('second'))['offer_id']=='second'
    finally:other.close()


def test_trial_listing_allowance_is_atomic_across_postgresql_sessions(pg,monkeypatch):
    from app import invitation_trials as trials
    from app.auth import AuthPrincipal
    from app.db import TrialListingLimitError
    from app.settings import Settings
    from test_invitation_trials import insert_trial_listing
    admin=AuthPrincipal('clerk','admin',{'role':'admin'})
    member=AuthPrincipal('clerk','member',{})
    created=trials.create_offer(trials.OfferInput(name='PG trial',code='PG-TRIAL',listing_limit=1),admin,pg)
    monkeypatch.setattr(trials,'verified_email',lambda *args:'member@example.invalid')
    payload=trials.RedeemInput(code='PG-TRIAL',consent=True,offer_version=trials.offer_version(created['config']))
    trials.redeem_offer(payload,member,pg,Settings(_env_file=None))
    def insert(number):
        db=Database(pg.url)
        try:
            try:insert_trial_listing(db,'race-'+str(number));return 'created'
            except TrialListingLimitError:return 'limited'
        finally:db.close()
    with ThreadPoolExecutor(2) as pool:assert sorted(pool.map(insert,[1,2]))==['created','limited']
    assert pg.fetchone('SELECT COUNT(*) FROM invitation_trial_listing_usage')[0]==1
