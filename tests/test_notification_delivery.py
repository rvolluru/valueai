import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import pytest

from app.auth import AuthPrincipal
from app.db import Database
from app.schemas import ShippingLabelCreateRequest
from app import notification_delivery as delivery
from test_shipping_purchase_flow import flow


def shipment(flow):
    main, db, settings, _, _ = flow
    actor = AuthPrincipal('clerk', 'sender', {})
    quote = main.get_shipping_quote('trade', actor, db, settings)
    row = main.create_shipping_labels('trade', ShippingLabelCreateRequest(confirmed=True, payment_method_id="card", rate_id=quote.rate_id), actor, db, settings)['shipments'][0]
    return row


def snapshot(status='transit', when=None):
    return dict(status=delivery.canonical(status), tracking_status=status,
                tracking_status_updated_at=when or datetime.now(timezone.utc).isoformat(),
                tracking_status_details='Test movement')


def capture(flow, monkeypatch):
    main, db, settings, _, _ = flow
    calls = []
    monkeypatch.setattr(main, '_send_tracking_update_email_if_configured', lambda **kw: calls.append(('email', kw)) or 'sent_test')
    monkeypatch.setattr(main, '_send_shipping_reminder_email_if_configured', lambda **kw: calls.append(('reminder', kw)) or 'sent_test')
    monkeypatch.setattr(main, '_send_expo_push_notification', lambda **kw: (calls.append(('push', kw)) or 'sent_test') if kw['notification']['type'] != 'shipping-label' else 'skipped_test')
    return calls


def test_parallel_status_refresh_and_dispatch_are_once_per_recipient_channel(flow, monkeypatch):
    calls = capture(flow, monkeypatch)
    _, db, settings, _, _ = flow
    row = shipment(flow)
    movement = snapshot()
    def refresh(_):
        connection = Database(db.url)
        try:
            key = delivery.transition(connection, row['shipment_id'], movement)
            delivery.drain(connection, settings, only_event=key) if key else None
        finally: connection.close()
    with ThreadPoolExecutor(max_workers=8) as pool: list(pool.map(refresh, range(8)))
    assert [kind for kind, _ in calls].count('email') == 2
    assert [kind for kind, _ in calls].count('push') == 2
    assert sum(json.loads(r[0])['kind']=='tracking' for r in db.fetchall('SELECT payload_json FROM notification_events')) == 1
    assert db.fetchone("SELECT COUNT(*) FROM user_notifications WHERE type='shipping-tracking'")[0] == 2
    reopened = Database(db.url)
    delivery.drain(reopened, settings)
    reopened.close()
    assert len(calls) == 4


def test_status_and_outbox_survive_crash_before_dispatch(flow, monkeypatch):
    calls = capture(flow, monkeypatch)
    _, db, settings, _, _ = flow
    row = shipment(flow)
    key = delivery.transition(db, row['shipment_id'], snapshot('delivered'))
    assert db.get_trade_shipment_by_id(row['shipment_id'])['status'] == 'delivered'
    assert calls == []
    restart = Database(db.url)
    delivery.drain(restart, settings, only_event=key)
    restart.close()
    assert len(calls) == 4


def reminder_ready(flow):
    row = shipment(flow)
    _, db, _, _, _ = flow
    db.execute("INSERT INTO trade_offers (offer_id,target_listing_id,offered_listing_id,from_subject,to_subject,status,created_at,updated_at) VALUES ('trade','listing1','listing2','sender','recipient','accepted','now','now') ON CONFLICT(offer_id) DO NOTHING")
    now = datetime.now(timezone.utc)
    db.execute('UPDATE notification_policy SET installed_at=?', ((now-timedelta(days=3)).isoformat(),))
    db.execute('UPDATE trade_shipments SET created_at=? WHERE shipment_id=?', ((now-timedelta(hours=24, minutes=10)).isoformat(), row['shipment_id']))
    db.execute("UPDATE shipping_label_purchases SET result_json='{}',created_at=?",((now-timedelta(hours=24,minutes=10)).isoformat(),))
    db.commit()
    return row, delivery.queue_reminder(db, row['shipment_id'], 24)


def test_ambiguous_acceptance_is_not_replayed_after_process_crash(flow, monkeypatch):
    main, db, settings, _, _ = flow
    row, key = reminder_ready(flow)
    sent = []
    def killed(**kw):
        sent.append(kw)
        raise SystemExit('process died after provider accepted')
    monkeypatch.setattr(main, '_send_shipping_reminder_email_if_configured', killed)
    with pytest.raises(SystemExit): delivery.drain(db, settings, only_event=key)
    db.execute("UPDATE notification_deliveries SET updated_at=? WHERE state IN ('sending','batched')", ((datetime.now(timezone.utc)-timedelta(minutes=10)).isoformat(),));db.commit()
    delivery.drain(db, settings, only_event=key)
    assert len(sent) == 1
    assert db.fetchone('SELECT state FROM notification_deliveries WHERE event_id=?',(key,))[0] == 'unknown'
    assert delivery.queue_reminder(db, row['shipment_id'], 24) == key
    delivery.drain(db, settings, only_event=key)
    assert len(sent) == 1


def test_explicit_rejection_retries_are_bounded_and_do_not_reset_on_restart(flow, monkeypatch):
    main, db, settings, _, _ = flow
    row, key = reminder_ready(flow)
    calls = []
    monkeypatch.setattr(main, '_send_shipping_reminder_email_if_configured', lambda **kw: calls.append(kw) or 'rejected_ses_Throttling')
    for _ in range(5):
        db.execute('UPDATE notification_deliveries SET next_attempt_at=? WHERE event_id=? OR event_id IN (SELECT batch_id FROM notification_email_members WHERE event_id=?)', ('2000-01-01',key,key));db.commit()
        restart = Database(db.url)
        delivery.drain(restart,settings,only_event=key)
        restart.close()
    assert len(calls) == 3
    assert tuple(db.fetchone('SELECT state,attempts FROM notification_deliveries WHERE event_id=?',(key,))) == ('failed',3)


def test_historical_reminders_and_tracking_update_silently_without_backlog(flow, monkeypatch):
    calls = capture(flow, monkeypatch)
    _, db, settings, _, _ = flow
    row = shipment(flow)
    old = (datetime.now(timezone.utc)-timedelta(days=10)).isoformat()
    db.execute('UPDATE trade_shipments SET created_at=? WHERE shipment_id=?',(old,row['shipment_id']));db.commit()
    assert delivery.queue_reminder(db,row['shipment_id'],24) is None
    key = delivery.transition(db,row['shipment_id'],snapshot('delivered',old))
    delivery.drain(db,settings,only_event=key)
    assert db.get_trade_shipment_by_id(row['shipment_id'])['status']=='delivered'
    assert db.fetchone("SELECT COUNT(*) FROM user_notifications WHERE type='shipping-tracking'")[0]==2
    assert calls==[]


def test_normalized_states_and_old_or_regressing_updates_do_not_realert(flow,monkeypatch):
    calls=capture(flow,monkeypatch)
    _,db,settings,_,_=flow;row=shipment(flow)
    assert delivery.transition(db,row['shipment_id'],snapshot('pre_transit')) is None
    key=delivery.transition(db,row['shipment_id'],snapshot())
    delivery.drain(db,settings,only_event=key)
    assert delivery.transition(db,row['shipment_id'],snapshot('shipped')) is None
    delivery.transition(db,row['shipment_id'],snapshot('unknown'))
    delivery.transition(db,row['shipment_id'],snapshot('pre_transit',(datetime.now(timezone.utc)-timedelta(days=1)).isoformat()))
    assert db.get_trade_shipment_by_id(row['shipment_id'])['status']=='shipped'
    assert len(calls)==4


def test_pending_old_status_and_reminder_are_skipped_after_handoff(flow,monkeypatch):
    calls=capture(flow,monkeypatch)
    _,db,settings,_,_=flow;row,key=reminder_ready(flow)
    transit=delivery.transition(db,row['shipment_id'],snapshot())
    delivered=delivery.transition(db,row['shipment_id'],snapshot('delivered'))
    delivery.drain(db,settings)
    assert len(calls)==4
    assert not any(kind=='reminder' for kind,_ in calls)
    assert db.fetchone("SELECT COUNT(*) FROM notification_deliveries WHERE event_id=? AND last_result='skipped_superseded'",(transit,))[0]==4


def test_repeated_generic_producer_uses_one_durable_event(flow,monkeypatch):
    calls=capture(flow,monkeypatch)
    main,db,settings,_,_=flow
    for i in range(3):
        main._create_user_notification_and_push(db=db,settings=settings,notification_id=f'fresh-uuid-{i}',
            owner_subject='sender',actor_subject='recipient',type='trade-accepted',title='Trade accepted',body='Trade accepted.',entity_id='trade')
    assert len(calls)==1
    assert len(db.list_user_notifications('sender'))==1


def test_provider_errors_only_retry_proven_rejections():
    from botocore.exceptions import ClientError
    assert delivery.email_failure(ClientError({'Error':{'Code':'Throttling'}},'SendTemplatedEmail')).startswith('rejected_')
    assert delivery.email_failure(ClientError({'Error':{'Code':'InternalFailure'}},'SendTemplatedEmail')).startswith('unknown_')
    assert delivery.email_failure(TimeoutError()).startswith('unknown_')


def test_legacy_future_reminder_deadline_is_preserved_but_not_old_unsent_backlog(flow):
    _,db,_,_,_=flow
    row,key=reminder_ready(flow)
    now=datetime.now(timezone.utc)
    # Move migration after label creation: a previously sent reminder still owns a
    # legitimate *future* deadline; a legacy unsent label has no new eligibility.
    db.execute('UPDATE notification_policy SET installed_at=?',((now-timedelta(hours=1)).isoformat(),))
    db.execute('UPDATE trade_shipments SET last_ship_reminder_at=? WHERE shipment_id=?',((now-timedelta(hours=2)).isoformat(),row['shipment_id']))
    db.commit()
    assert delivery.queue_reminder(db,row['shipment_id'],24) is None  # not due yet
    # A known reminder now due is allowed when its deadline is after the cutover.
    db.execute('UPDATE trade_shipments SET last_ship_reminder_at=? WHERE shipment_id=?',((now-timedelta(hours=24,minutes=5)).isoformat(),row['shipment_id']))
    db.commit()
    assert delivery.queue_reminder(db,row['shipment_id'],24)
    db.execute('UPDATE trade_shipments SET last_ship_reminder_at=NULL WHERE shipment_id=?',(row['shipment_id'],));db.commit()
    assert delivery.queue_reminder(db,row['shipment_id'],24) is None


def test_migration_seeds_history_without_replaying_existing_notifications(tmp_path, monkeypatch):
    from app import migrations, main
    from app.settings import Settings
    db = Database('sqlite:///'+str(tmp_path/'cutover.db'))
    with monkeypatch.context() as scoped:
        scoped.setattr(migrations,'MIGRATIONS',migrations.MIGRATIONS[:next(i for i,(v,_) in enumerate(migrations.MIGRATIONS) if v=='0021_notification_delivery')])
        db.initialize()
    db.create_user_notification(notification_id='historic-id',owner_subject='owner',actor_subject='actor',
        type='trade-accepted',title='Trade accepted',body='Trade accepted.',entity_id='trade',action_tab='inbox')
    migrations.migrate(db)
    calls=[]
    monkeypatch.setattr(main,'_send_expo_push_notification',lambda **kw:calls.append(kw) or 'sent_test')
    for fresh in ['new-random-1','new-random-2']:
        notice=main._create_user_notification_and_push(db=db,settings=Settings(),notification_id=fresh,owner_subject='owner',actor_subject='actor',type='trade-accepted',title='Trade accepted',body='Trade accepted.',entity_id='trade',action_tab='inbox')
        assert notice['notification_id']=='historic-id'
    assert calls==[]
    assert len(db.list_user_notifications('owner'))==1
    assert db.fetchone("SELECT state FROM notification_deliveries")[0]=='suppressed'
    db.close()


def test_expired_pending_deliveries_do_not_return_after_a_restart(flow,monkeypatch):
    calls=capture(flow,monkeypatch)
    _,db,settings,_,_=flow;row=shipment(flow)
    key=delivery.transition(db,row['shipment_id'],snapshot('delivered'))
    db.execute('UPDATE notification_events SET expires_at=? WHERE event_id=?',('2000-01-01',key));db.commit()
    delivery.drain(db,settings,only_event=key)
    assert calls==[]
    assert db.fetchone("SELECT COUNT(*) FROM notification_deliveries WHERE event_id=? AND state='expired'",(key,))[0]==4


def test_display_copy_changes_cannot_turn_a_historical_event_into_a_new_alert(flow,monkeypatch):
    calls=capture(flow,monkeypatch)
    main,db,settings,_,_=flow
    for title,body in [('Trade accepted','Old wording.'),('Trade confirmed','Updated copy after deployment.')]:
        main._create_user_notification_and_push(db=db,settings=settings,notification_id=title,
            owner_subject='sender',actor_subject='recipient',type='trade-accepted',title=title,body=body,entity_id='trade')
    assert len(calls)==1
    assert len(db.list_user_notifications('sender'))==1


def test_expiry_is_rechecked_between_provider_calls(flow,monkeypatch):
    from datetime import datetime as RealDateTime
    main,db,settings,_,_=flow;row=shipment(flow)
    key=delivery.transition(db,row['shipment_id'],snapshot('delivered'))
    class Clock(RealDateTime):
        current=RealDateTime.now(timezone.utc)
        @classmethod
        def now(cls,tz=None):return cls.current
    monkeypatch.setattr(delivery,'datetime',Clock)
    monkeypatch.setattr('app.notification_email_batches.datetime',Clock)
    calls=[]
    def send(**kw):
        calls.append(kw)
        Clock.current+=timedelta(hours=7)
        return 'sent_test'
    monkeypatch.setattr(main,'_send_expo_push_notification',send)
    monkeypatch.setattr(main,'_send_tracking_update_email_if_configured',send)
    delivery.drain(db,settings,only_event=key)
    assert len(calls)==1


def test_distinct_source_events_remain_distinct_across_recurring_billing_cycles(flow,monkeypatch):
    calls=capture(flow,monkeypatch)
    main,db,settings,_,_=flow
    for source in ['invoice-1','invoice-2','invoice-1']:
        main._create_user_notification_and_push(db=db,settings=settings,notification_id=source,
            owner_subject='sender',actor_subject=None,type='subscription-renewal',title='Renewal upcoming',
            body='Your subscription will renew soon.',entity_id='subscription',event_key=source)
    assert len(calls)==2
    assert len(db.list_user_notifications('sender'))==2


def test_manual_handoff_does_not_poison_the_carrier_timestamp(flow,monkeypatch):
    calls=capture(flow,monkeypatch)
    _,db,settings,_,_=flow;row=shipment(flow)
    key=delivery.transition(db,row['shipment_id'],snapshot('transit'),manual=True)
    delivery.drain(db,settings,only_event=key)
    assert db.get_trade_shipment_by_id(row['shipment_id'])['tracking_status_updated_at'] is None
    # A legitimate carrier scan just before the manual action still advances it.
    delivered=delivery.transition(db,row['shipment_id'],snapshot('delivered',(datetime.now(timezone.utc)-timedelta(seconds=30)).isoformat()))
    assert delivered is not None
    assert db.get_trade_shipment_by_id(row['shipment_id'])['status']=='delivered'


def test_new_replacement_label_uses_purchase_time_not_the_legacy_leg_creation(flow,monkeypatch):
    calls=capture(flow,monkeypatch)
    _,db,settings,_,_=flow;row=shipment(flow)
    db.execute('UPDATE trade_shipments SET created_at=? WHERE shipment_id=?',((datetime.now(timezone.utc)-timedelta(days=40)).isoformat(),row['shipment_id']))
    db.execute('UPDATE trade_shipments SET tracking_number=? WHERE shipment_id=?',('REPLACEMENT',row['shipment_id']));db.commit()
    key=delivery.queue_label(db,db.get_trade_shipment_by_id(row['shipment_id']))
    assert db.fetchone('SELECT expires_at FROM notification_events WHERE event_id=?',(key,))[0] > datetime.now(timezone.utc).isoformat()


def test_ses_sdk_cannot_retry_non_idempotent_sends_outside_the_ledger():
    captured={}
    class Session:
        def client(self,service,**kwargs):captured.update(service=service,**kwargs);return object()
    delivery.ses_client(Session())
    assert captured['service']=='ses'
    assert captured['config'].retries['total_max_attempts']==1
    assert captured['config'].connect_timeout==5 and captured['config'].read_timeout==20


def test_pending_reminder_cannot_send_an_obsolete_replaced_label(flow,monkeypatch):
    calls=capture(flow,monkeypatch)
    _,db,settings,_,_=flow;row,key=reminder_ready(flow)
    db.execute('UPDATE trade_shipments SET tracking_number=? WHERE shipment_id=?',('NEW-LABEL',row['shipment_id']));db.commit()
    delivery.drain(db,settings,only_event=key)
    assert calls==[]
    assert db.fetchone('SELECT last_result FROM notification_deliveries WHERE event_id=?',(key,))[0]=='skipped_superseded'


def test_fresh_late_carrier_event_uses_ingest_time_for_the_foreground_cursor(flow,monkeypatch):
    calls=capture(flow,monkeypatch)
    _,db,settings,_,_=flow;row=shipment(flow)
    now=datetime.now(timezone.utc)
    db.execute('UPDATE notification_policy SET installed_at=?',((now-timedelta(hours=1)).isoformat(),));db.commit()
    key=delivery.transition(db,row['shipment_id'],snapshot('delivered',(now-timedelta(minutes=2)).isoformat()))
    notices=[n for n in db.list_user_notifications('sender') if n['type']=='shipping-tracking']
    assert delivery.parse(notices[0]['created_at']) >= now
    delivery.drain(db,settings,only_event=key)
    assert len(calls)==4


@pytest.mark.parametrize('reverse',[False,True])
def test_tracking_notice_uses_outbound_item_and_sender_username(flow,monkeypatch,reverse):
    calls=capture(flow,monkeypatch)
    _,db,settings,_,_=flow
    leg=shipment(flow)
    now=datetime.now(timezone.utc).isoformat()
    for listing,owner,title,username in [('listing1','sender','Prada Broccato Top Handle Bag','pradalover'),('listing2','recipient','Cassandre Wallet on Chain','woclover')]:
        db.execute("INSERT INTO listings (listing_id,owner_subject,title,mode,category,brand,condition,estimated_value,city,wants,tags_json,created_at,updated_at) VALUES (?,?,?,'trade','bags','Brand','Good',100,'City','','[]',?,?)",(listing,owner,title,now,now))
        db.execute("INSERT INTO user_profiles(owner_subject,username,created_at,updated_at) VALUES (?,?,?,?)",(owner,username,now,now))
    if reverse:
        db.execute("UPDATE trade_shipments SET from_subject='recipient',to_subject='sender',from_listing_id='listing2',to_listing_id='listing1' WHERE shipment_id=?",(leg['shipment_id'],))
    db.commit()
    key=delivery.transition(db,leg['shipment_id'],snapshot('delivered'))
    delivery.drain(db,settings,only_event=key)
    expected='Cassandre Wallet on Chain from @woclover is delivered.' if reverse else 'Prada Broccato Top Handle Bag from @pradalover is delivered.'
    notices=db.fetchall("SELECT body FROM user_notifications WHERE type='shipping-tracking'")
    assert len(notices)==2 and all(row[0]==expected for row in notices)
    pushes=[kw['notification'] for kind,kw in calls if kind=='push']
    assert len(pushes)==2 and all(x['body']==expected for x in pushes)
    assert all(x['title']=='Shipment delivered' and x['entity_id']=='trade' for x in pushes)
    delivery.drain(db,settings,only_event=key)
    assert len([x for x in calls if x[0]=='push'])==2


@pytest.mark.parametrize('status,phrase',[('shipped','is in transit'),('out_for_delivery','is out for delivery'),('delivered','is delivered'),('returned','has been returned'),('exception','has a delivery issue')])
def test_tracking_notice_status_grammar(status,phrase):
    assert delivery.tracking_body('Item','@member',status)==f'Item from @member {phrase}.'


def test_tracking_notice_fallbacks_and_length():
    assert delivery.tracking_body(None,None,'delivered')=='An item from the sender is delivered.'
    body=delivery.tracking_body('A'*1000,'member','delivered')
    assert len(body)<220 and '… from @member is delivered.' in body
