"""Durable events and at-most-once dispatch across restarts and worker replicas.

SES/Expo offer no end-to-end idempotency key. A crashed or ambiguous send is never
reclaimed automatically: its durable `unknown` result requires operator review.
Only an explicit provider rejection can be retried, with a limit and expiry.
"""
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import json
import uuid

from .db import Database, utc_now_iso
from .logging_utils import log_json

MAX_ATTEMPTS = 3
MAX_EVENT_AGE = timedelta(hours=6)


def ses_client(session, endpoint_url=None):
    # Non-idempotent SES sends must never be retried by the SDK below the ledger.
    from botocore.config import Config
    return session.client('ses', endpoint_url=endpoint_url,
        config=Config(retries={'total_max_attempts': 1}, connect_timeout=5, read_timeout=20))


def email_failure(exc):
    code = getattr(exc, 'response', {}).get('Error', {}).get('Code')
    rejected = {'AccessDenied','AccessDeniedException','MessageRejected','MailFromDomainNotVerified',
        'ConfigurationSetDoesNotExist','TemplateDoesNotExist','Throttling','ThrottlingException',
        'TooManyRequestsException','AccountSendingPaused','InvalidParameterValue',
        'InvalidParameterValueException','ConfigurationSetSendingPaused'}
    return ('rejected_ses_' if code in rejected else 'unknown_ses_') + str(code or type(exc).__name__)


def canonical(value):
    token = str(value or '').strip().lower()
    return {'unknown': 'label_created', 'pre_transit': 'label_created', 'transit': 'shipped',
            'in_transit': 'shipped', 'failure': 'exception'}.get(token, token)


def parse(value):
    try:
        result = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        return result.replace(tzinfo=timezone.utc) if result.tzinfo is None else result.astimezone(timezone.utc)
    except (ValueError, TypeError):
        return None


def event_id(*parts):
    return hashlib.sha256(json.dumps(parts, sort_keys=True, default=str).encode()).hexdigest()


@contextmanager
def transaction(db):
    # Use an isolated connection rather than the API's shared read connection.
    owned = db.url != 'sqlite:///:memory:'
    connection = Database(db.url) if owned else db
    with connection._sqlite_lock:
        cursor = connection._sqlite_conn.cursor() if connection._sqlite_conn is not None else connection._pg.cursor()
        try:
            cursor.execute('BEGIN IMMEDIATE' if connection._sqlite_conn is not None else 'BEGIN')
            yield cursor, connection.param
            connection.commit()
        except BaseException:
            (connection._sqlite_conn or connection._pg).rollback()
            raise
        finally:
            cursor.close()
            if owned:
                connection.close()


def _event(cursor, p, key, payload, occurred, alertable=True, ttl=MAX_EVENT_AGE):
    now = utc_now_iso()
    expires = ((parse(occurred) or parse(now)) + ttl).isoformat()
    cursor.execute('SELECT installed_at FROM notification_policy WHERE policy_id=1')
    cutoff = parse(cursor.fetchone()[0])
    eligible = bool(alertable and parse(occurred) and cutoff <= parse(occurred) <= parse(now) + timedelta(minutes=5) and parse(expires) >= parse(now))
    cursor.execute(f'''INSERT INTO notification_events (event_id,payload_json,occurred_at,expires_at,created_at)
        VALUES ({p},{p},{p},{p},{p}) ON CONFLICT(event_id) DO NOTHING''',
        (key, json.dumps(payload), occurred, expires, now))
    inserted = cursor.rowcount == 1
    if not inserted:
        return False
    for recipient in payload.get('recipients', []):
        owner = recipient['owner_subject']
        notice = recipient.get('notification')
        if notice:
            notification_id = notice.get('notification_id') or str(uuid.uuid5(uuid.NAMESPACE_URL, key + ':' + owner))
            notice['notification_id'] = notification_id
            cursor.execute(f'''INSERT INTO user_notifications
                (notification_id,owner_subject,actor_subject,type,title,body,entity_id,action_tab,created_at,read_at)
                VALUES ({','.join([p]*10)}) ON CONFLICT(notification_id) DO NOTHING''',
                (notification_id, owner, notice.get('actor_subject'), notice['type'], notice['title'],
                 notice['body'], notice.get('entity_id'), notice.get('action_tab'), now if eligible else occurred, notice.get('read_at')))
        for channel in recipient.get('channels', []):
            next_attempt=now
            if channel=='email':
                from .notification_email_batches import COLLECTION_SECONDS
                next_attempt=(parse(now)+timedelta(seconds=COLLECTION_SECONDS)).isoformat()
            cursor.execute(f'''INSERT INTO notification_deliveries
                (event_id,owner_subject,channel,state,attempts,next_attempt_at,updated_at)
                VALUES ({p},{p},{p},{p},0,{p},{p}) ON CONFLICT(event_id,owner_subject,channel) DO NOTHING''',
                (key, owner, channel, 'pending' if eligible else 'suppressed',
                 next_attempt, now))
    # Save derived notification IDs, so retries always use the same push ID.
    cursor.execute(f'UPDATE notification_events SET payload_json={p} WHERE event_id={p}', (json.dumps(payload), key))
    return True


def record_notification(db, notification, source_key=None):
    key = event_id('notification', *(notification.get(k) for k in
        ('owner_subject', 'actor_subject', 'type', 'entity_id')))
    notification = {**notification, 'created_at': utc_now_iso()}
    if source_key:
        key = event_id('source', notification['owner_subject'], notification['type'], source_key)
    payload = {'kind': 'notification', 'recipients': [{'owner_subject': notification['owner_subject'],
        'notification': dict(notification), 'channels': ['push']}]}
    with transaction(db) as (c, p):
        _event(c, p, key, payload, utc_now_iso())
        c.execute(f'SELECT payload_json FROM notification_events WHERE event_id={p}', (key,))
        saved = json.loads(c.fetchone()[0])['recipients'][0]['notification']
    return key, saved


def _label_time(c, p, offer, owner, fallback):
    c.execute(f"SELECT result_json,created_at FROM shipping_label_purchases WHERE offer_id={p} AND owner_subject={p} AND status='purchased'", (offer,owner))
    purchase=c.fetchone()
    if purchase:
        try:
            saved=json.loads(purchase[0] or '{}')
        except (ValueError,TypeError):
            saved={}
        return parse(saved.get('purchased_at')) or parse(purchase[1]) or parse(fallback)
    return parse(fallback)


def tracking_body(item_title, sender_username, status):
    title = ' '.join(str(item_title or '').split()) or 'An item'
    if len(title) > 160:
        title = title[:159].rstrip() + '…'
    username = str(sender_username or '').strip().lstrip('@')[:40]
    sender = '@' + username if username else 'the sender'
    movement = {'shipped': 'is in transit', 'out_for_delivery': 'is out for delivery',
                'delivered': 'is delivered', 'returned': 'has been returned',
                'exception': 'has a delivery issue', 'label_created': 'is ready to ship'}
    return f"{title} from {sender} {movement.get(status, 'has a shipping update')}."


def transition(db, shipment_id, snapshot, notify=True, manual=False):
    """Persist the transition and its notifications in one row-locked transaction."""
    key = None
    now = datetime.now(timezone.utc)
    with transaction(db) as (c, p):
        c.execute(f'''SELECT status,tracking_status,tracking_status_updated_at,from_subject,to_subject,
            offer_id,carrier,service_level,tracking_number,created_at,shipped_at,from_listing_id
            FROM trade_shipments WHERE shipment_id={p}''' + (' FOR UPDATE' if p == '%s' else ''), (shipment_id,))
        row = c.fetchone()
        if not row:
            return None
        old, raw, previous_date, sender, recipient, offer, carrier, service, number, created, shipped_at, listing_id = row
        old_state, next_state = canonical(raw or old), canonical(snapshot['tracking_status'] or snapshot['status'])
        occurrence = parse(snapshot.get('tracking_status_updated_at'))
        previous = parse(previous_date)
        if old in ('delivered', 'cancelled') or (not manual and previous and occurrence and occurrence < previous):
            return None
        # UNKNOWN/pre-transit may not move an already travelling parcel backwards.
        if next_state == 'label_created' and old_state in ('shipped', 'out_for_delivery', 'returned', 'exception'):
            return None
        c.execute(f'SELECT installed_at FROM notification_policy WHERE policy_id=1')
        cutoff = parse(c.fetchone()[0])
        fresh = bool(occurrence and cutoff <= occurrence <= now + timedelta(minutes=5) and now - occurrence <= MAX_EVENT_AGE)
        label_time = _label_time(c,p,offer,sender,created)
        if not occurrence and label_time and label_time >= cutoff:
            fresh = True
        event_time = occurrence or (now if fresh else cutoff - timedelta(seconds=1))
        if not shipped_at and next_state in ('shipped', 'out_for_delivery', 'delivered'):
            shipped_at = utc_now_iso()
        c.execute(f'''UPDATE trade_shipments SET status={p},tracking_status={p},tracking_status_details={p},
            tracking_status_updated_at={p},tracking_eta={p},tracking_history_json={p},shipped_at={p},updated_at={p}
            WHERE shipment_id={p}''', (snapshot['status'], snapshot.get('tracking_status'), snapshot.get('tracking_status_details'),
            previous_date if manual else snapshot.get('tracking_status_updated_at'), snapshot.get('tracking_eta'), json.dumps(snapshot.get('tracking_history') or []),
            shipped_at, utc_now_iso(), shipment_id))
        if notify and old_state != next_state:
            key = event_id('tracking', shipment_id, next_state, event_time.isoformat())
            from .main import _tracking_status_label
            label = _tracking_status_label(next_state)
            c.execute(f'SELECT title FROM listings WHERE listing_id={p}', (listing_id,))
            listing = c.fetchone()
            c.execute(f'SELECT username FROM user_profiles WHERE owner_subject={p}', (sender,))
            profile = c.fetchone()
            body = tracking_body(listing[0] if listing else None, profile[0] if profile else None, next_state)
            recipients = []
            for owner in sorted({sender, recipient} - {None, ''}):
                recipients.append({'owner_subject': owner, 'channels': ['push', 'email'], 'notification': {
                    'owner_subject': owner, 'actor_subject': sender, 'type': 'shipping-tracking',
                    'title': 'Shipment ' + label.lower(), 'body': body,
                    'entity_id': offer, 'action_tab': 'inbox'}})
            payload = {'kind': 'tracking', 'shipment_id': shipment_id, 'status_label': label,
                'offer_id': offer, 'tracking_number': number, 'carrier': carrier, 'service_level': service,
                'tracking_status': next_state, 'status_details': snapshot.get('tracking_status_details'), 'tracking_eta': snapshot.get('tracking_eta'),
                'recipients': recipients}
            _event(c, p, key, payload, event_time.isoformat(), alertable=fresh)
    return key


def queue_reminder(db, shipment_id, interval_hours):
    now = datetime.now(timezone.utc)
    with transaction(db) as (c, p):
        c.execute(f'''SELECT status,last_ship_reminder_at,created_at,from_subject,offer_id,label_url,
            tracking_number,carrier,service_level,ship_reminder_count FROM trade_shipments
            WHERE shipment_id={p}''' + (' FOR UPDATE' if p == '%s' else ''), (shipment_id,))
        row = c.fetchone()
        if not row or canonical(row[0]) != 'label_created':
            return None
        status, last, created, owner, offer, url, number, carrier, service, count = row
        c.execute(f'SELECT status FROM trade_offers WHERE offer_id={p}', (offer,))
        trade = c.fetchone()
        if not trade or trade[0] != 'accepted':
            return None
        c.execute('SELECT installed_at FROM notification_policy WHERE policy_id=1')
        cutoff = parse(c.fetchone()[0])
        # Legacy labels with no successful reminder baseline never auto-catch-up.
        # A known future deadline from an existing successful send is retained.
        label_time = _label_time(c,p,offer,owner,created)
        last_time = parse(last)
        if label_time and last_time and last_time < label_time:
            last_time = None
        if not label_time or (label_time < cutoff and not last_time):
            return None
        due = (last_time or label_time) + timedelta(hours=max(1, interval_hours))
        if due < cutoff:
            return None
        if not (due <= now <= due + timedelta(hours=1)):
            return None
        key = event_id('reminder', shipment_id, (last_time or label_time).isoformat())
        _event(c, p, key, {'kind': 'reminder', 'shipment_id': shipment_id, 'offer_id': offer,
            'label_url': url, 'tracking_number': number, 'carrier': carrier, 'service_level': service,
            'reminder_count': int(count or 0) + 1,
            'recipients': [{'owner_subject': owner, 'channels': ['email']}]}, due.isoformat(), ttl=timedelta(hours=1))
    return key


def queue_label(db, shipment):
    key = event_id('label', shipment['shipment_id'], shipment.get('tracking_number'))
    owner = shipment['from_subject']
    recipients = []
    for subject in sorted({owner, shipment.get('to_subject')} - {None, ''}):
        recipients.append({'owner_subject': subject, 'channels': ['email'] if subject == owner else ['push'],
            'notification': dict(owner_subject=subject, actor_subject=owner, type='shipping-label',
                title='Shipping label ready', body='A shipping label is ready for your trade.',
                entity_id=shipment['offer_id'], action_tab='inbox',
                # The purchaser already sees the explicit action confirmation.
                read_at=utc_now_iso() if subject == owner else None)})
    with transaction(db) as (c, p):
        _event(c, p, key, {'kind': 'label', 'shipment_id': shipment['shipment_id'],
            **{k: shipment.get(k) for k in ['offer_id', 'label_url', 'tracking_number', 'carrier', 'service_level']},
            'recipients': recipients}, (_label_time(c,p,shipment['offer_id'],owner,shipment.get('created_at')) or datetime.now(timezone.utc)).isoformat())
    return key


def drain(db, settings, only_event=None, limit=100):
    from . import main
    now = datetime.now(timezone.utc)
    # Stale sends may have reached the provider. Never retry them blindly.
    with transaction(db) as (c, p):
        c.execute(f"UPDATE notification_deliveries SET state='unknown',last_result='interrupted_send' WHERE state='sending' AND updated_at<{p}", ((now-timedelta(minutes=5)).isoformat(),))
        c.execute(f"UPDATE notification_delivery_attempts SET state='unknown',result='interrupted_send',completed_at={p} WHERE state='sending' AND started_at<{p}", (now.isoformat(), (now-timedelta(minutes=5)).isoformat()))
        c.execute(f'''UPDATE notification_deliveries SET state='expired',last_result='event_expired'
            WHERE state='pending' AND event_id IN (SELECT event_id FROM notification_events WHERE expires_at<{p})''', (now.isoformat(),))
    from .notification_email_batches import maintain
    with transaction(db) as (c,p):
        maintain(c,p)
    attempts = []
    for _ in range(limit):
        now = datetime.now(timezone.utc)
        with transaction(db) as (c, p):
            c.execute(f'''SELECT d.event_id,d.owner_subject,d.channel,e.payload_json FROM notification_deliveries d
                JOIN notification_events e ON e.event_id=d.event_id
                WHERE d.channel IN ('push','payment_email') AND d.state='pending' AND d.next_attempt_at<={p} AND e.expires_at>={p}
                AND d.attempts<{p}''' + (f' AND d.event_id={p}' if only_event else '') +
                ' ORDER BY d.next_attempt_at,d.event_id LIMIT 1' + (' FOR UPDATE OF d SKIP LOCKED' if p == '%s' else ''),
                (now.isoformat(), now.isoformat(), MAX_ATTEMPTS) + ((only_event,) if only_event else ()))
            row = c.fetchone()
            if not row:
                break
            key, owner, channel, raw = row
            c.execute(f"UPDATE notification_deliveries SET state='sending',attempts=attempts+1,updated_at={p} WHERE event_id={p} AND owner_subject={p} AND channel={p}", (utc_now_iso(), key, owner, channel))
            c.execute(f"SELECT attempts FROM notification_deliveries WHERE event_id={p} AND owner_subject={p} AND channel={p}",(key,owner,channel))
            attempt=c.fetchone()[0]
            c.execute(f"INSERT INTO notification_delivery_attempts(event_id,owner_subject,channel,attempt,started_at,state) VALUES ({p},{p},{p},{p},{p},'sending')",(key,owner,channel,attempt,utc_now_iso()))
        payload = json.loads(raw)
        recipient = next(r for r in payload['recipients'] if r['owner_subject'] == owner)
        # The claim is committed before any provider call. A process kill after
        # acceptance therefore leaves a reviewable unknown, not replayable work.
        try:
            current = db.get_trade_shipment_by_id(payload['shipment_id']) if payload.get('shipment_id') else None
            obsolete = (payload['kind'] == 'tracking' and (not current or canonical(current.get('tracking_status') or current.get('status')) != payload.get('tracking_status') or current.get('tracking_number') != payload.get('tracking_number')))
            if payload['kind'] == 'reminder':
                obsolete = not current or canonical(current.get('status')) != 'label_created' or current.get('tracking_number') != payload.get('tracking_number')
                trade = db.get_trade_offer_by_id(payload['offer_id'])
                obsolete = obsolete or bool(trade and trade.get('status') != 'accepted')
            if payload['kind'] == 'label':
                trade = db.get_trade_offer_by_id(payload['offer_id'])
                obsolete = not current or canonical(current.get('status')) != 'label_created' or current.get('tracking_number') != payload.get('tracking_number') or bool(trade and trade.get('status') != 'accepted')
            if payload['kind'] == 'card_expiring':
                from .payment_method_maintenance import reminder_is_current
                obsolete = not reminder_is_current(db, owner, payload)
            if obsolete:
                result = 'skipped_superseded'
            elif channel == 'payment_email':
                from .payment_receipts import send_receipt
                result = send_receipt(db, settings, owner, payload)
            elif channel == 'push':
                result = main._send_expo_push_notification(db=db, settings=settings, notification=recipient['notification']) or 'sent_test'
            state = 'sent' if result.startswith('sent') else 'pending' if result.startswith('rejected_') else 'unknown' if result.startswith(('unknown_', 'failed_')) else 'skipped'
        except Exception as exc:
            result, state = 'unknown_' + type(exc).__name__, 'unknown'
        with transaction(db) as (c, p):
            c.execute(f'''UPDATE notification_deliveries SET state={p},last_result={p},next_attempt_at={p},updated_at={p}
                WHERE event_id={p} AND owner_subject={p} AND channel={p}''',
                (state, result, (datetime.now(timezone.utc)+timedelta(minutes=5)).isoformat(), utc_now_iso(), key, owner, channel))
            c.execute(f'UPDATE notification_delivery_attempts SET state={p},result={p},completed_at={p} WHERE event_id={p} AND owner_subject={p} AND channel={p} AND attempt={p}',('rejected' if state == 'pending' else state,result,utc_now_iso(),key,owner,channel,attempt))
            if payload['kind'] == 'reminder' and state == 'sent':
                c.execute(f'''UPDATE trade_shipments SET last_ship_reminder_at={p},ship_reminder_count=COALESCE(ship_reminder_count,0)+1
                    WHERE shipment_id={p}''', (utc_now_iso(), payload['shipment_id']))
            c.execute("UPDATE notification_deliveries SET state='failed' WHERE state='pending' AND attempts>=3")
        log_json('notification_delivery_result', environment=settings.app_env, event_id=key, owner_subject=owner, channel=channel, state=state, result=result)
        attempts.append(result)
    from .notification_email_batches import drain as drain_emails
    return attempts + drain_emails(db,settings,only_event,limit)
