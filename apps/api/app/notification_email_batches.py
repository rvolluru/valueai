"""Freeze and claim grouped emails; every source delivery stays individually audited."""
from datetime import datetime, timedelta, timezone
import json

from .notification_delivery import transaction, event_id, _event, parse, MAX_ATTEMPTS
from .notification_email import category
from .db import utc_now_iso
from .logging_utils import log_json

COLLECTION_SECONDS = 300
MAX_ITEMS = 100


def maintain(c, p):
    # A parent's ambiguous/terminal state must never expose its children to regrouping.
    c.execute('''SELECT m.event_id,m.owner_subject,d.state,d.last_result FROM notification_email_members m
        JOIN notification_deliveries d ON d.event_id=m.batch_id AND d.owner_subject=m.owner_subject AND d.channel='email_batch'
        WHERE d.state IN ('unknown','expired','failed')''')
    for key, owner, state, result in c.fetchall():
        c.execute(f"UPDATE notification_deliveries SET state={p},last_result={p} WHERE event_id={p} AND owner_subject={p} AND channel='email' AND state='batched'",(state,result,key,owner))


def form(db, only_event=None):
    now = datetime.now(timezone.utc)
    with transaction(db) as (c,p):
        c.execute(f'''SELECT d.owner_subject,e.payload_json FROM notification_deliveries d
            JOIN notification_events e ON e.event_id=d.event_id WHERE d.channel='email' AND d.state='pending'
            AND d.next_attempt_at<={p} AND e.expires_at>={p} AND d.attempts<{p}''' + (f' AND d.event_id={p}' if only_event else '') +
            ' ORDER BY d.next_attempt_at,d.event_id LIMIT 1000', (now.isoformat(),now.isoformat(),MAX_ATTEMPTS)+((only_event,) if only_event else ()))
        groups=sorted({(owner,category(json.loads(raw))) for owner,raw in c.fetchall()})
    for owner,cat in groups:
        with transaction(db) as (c,p):
            c.execute(f'INSERT INTO notification_email_groups(owner_subject,category,next_batch_at) VALUES ({p},{p},{p}) ON CONFLICT(owner_subject,category) DO NOTHING',(owner,cat,'2000-01-01'))
            c.execute(f'SELECT active_batch_id,next_batch_at FROM notification_email_groups WHERE owner_subject={p} AND category={p}'+(' FOR UPDATE' if p=='%s' else ''),(owner,cat))
            active,due=c.fetchone()
            if active:
                c.execute(f"SELECT state FROM notification_deliveries WHERE event_id={p} AND owner_subject={p} AND channel='email_batch'",(active,owner))
                state=c.fetchone()
                if state and state[0] in ('pending','sending'):continue
            if parse(due)>now:continue
            c.execute(f'''SELECT d.event_id,e.payload_json,e.expires_at,d.attempts FROM notification_deliveries d
                JOIN notification_events e ON e.event_id=d.event_id WHERE d.owner_subject={p} AND d.channel='email'
                AND d.state='pending' AND d.next_attempt_at<={p} AND e.expires_at>={p} AND d.attempts<{p}
                ORDER BY d.next_attempt_at,d.event_id LIMIT 1000''',(owner,now.isoformat(),now.isoformat(),MAX_ATTEMPTS))
            selected=[(key,json.loads(raw),expiry,attempts) for key,raw,expiry,attempts in c.fetchall() if category(json.loads(raw))==cat][:MAX_ITEMS]
            members=[]
            for key,payload,expiry,attempts in selected:
                c.execute(f"UPDATE notification_deliveries SET state='batched',updated_at={p} WHERE event_id={p} AND owner_subject={p} AND channel='email' AND state='pending'",(utc_now_iso(),key,owner))
                if c.rowcount==1:members.append({'event_id':key,'payload':payload,'expires_at':expiry,'attempts':attempts})
            if not members:continue
            batch=event_id('email_batch',owner,cat,sorted(m['event_id'] for m in members))
            expiry=max(parse(m['expires_at']) for m in members)
            _event(c,p,batch,{'kind':'email_batch','category':cat,'members':members,
                'recipients':[{'owner_subject':owner,'channels':['email_batch']}]},now.isoformat(),ttl=expiry-now)
            for m in members:
                c.execute(f'INSERT INTO notification_email_members(event_id,owner_subject,batch_id) VALUES ({p},{p},{p})',(m['event_id'],owner,batch))
            c.execute(f"UPDATE notification_deliveries SET attempts={p} WHERE event_id={p} AND owner_subject={p} AND channel='email_batch'",(max(m['attempts'] for m in members),batch,owner))
            c.execute(f'UPDATE notification_email_groups SET active_batch_id={p},next_batch_at={p} WHERE owner_subject={p} AND category={p}',(batch,(now+timedelta(seconds=COLLECTION_SECONDS)).isoformat(),owner,cat))


def obsolete(db,payload):
    current=db.get_trade_shipment_by_id(payload['shipment_id']) if payload.get('shipment_id') else None
    from .notification_delivery import canonical
    if not current:return True
    if current.get('tracking_number')!=payload.get('tracking_number'):return True
    if payload['kind']=='tracking':return canonical(current.get('tracking_status') or current.get('status'))!=payload.get('tracking_status')
    trade=db.get_trade_offer_by_id(payload['offer_id'])
    if trade and trade.get('status')!='accepted':return True
    return canonical(current.get('status'))!='label_created'


def item(db,payload):
    current=db.get_trade_shipment_by_id(payload['shipment_id']) or {}
    listing=db.get_listing_by_id(current.get('from_listing_id') or '') or {}
    return {**{k:payload.get(k) for k in ['kind','offer_id','tracking_number','carrier','service_level','label_url','status_details','tracking_eta','reminder_count']},
        'shipment_id':payload['shipment_id'],'item_title':listing.get('title') or 'Trade shipment'}


def drain(db,settings,only_event=None,limit=100):
    from . import main
    form(db,only_event)
    results=[]
    for _ in range(limit):
        now=datetime.now(timezone.utc)
        with transaction(db) as (c,p):
            c.execute(f'''SELECT d.event_id,d.owner_subject,e.payload_json FROM notification_deliveries d
                JOIN notification_events e ON e.event_id=d.event_id WHERE d.channel='email_batch' AND d.state='pending'
                AND d.next_attempt_at<={p} AND e.expires_at>={p} AND d.attempts<{p}''' +
                (f' AND (d.event_id={p} OR EXISTS(SELECT 1 FROM notification_email_members m WHERE m.batch_id=d.event_id AND m.event_id={p}))' if only_event else '')+
                ' ORDER BY d.next_attempt_at,d.event_id LIMIT 1'+(' FOR UPDATE OF d SKIP LOCKED' if p=='%s' else ''),
                (now.isoformat(),now.isoformat(),MAX_ATTEMPTS)+((only_event,only_event) if only_event else ()))
            row=c.fetchone()
            if not row:break
            batch,owner,raw=row;payload=json.loads(raw)
            c.execute(f"UPDATE notification_deliveries SET state='sending',attempts=attempts+1,updated_at={p} WHERE event_id={p} AND owner_subject={p} AND channel='email_batch'",(utc_now_iso(),batch,owner))
            c.execute(f"SELECT attempts FROM notification_deliveries WHERE event_id={p} AND owner_subject={p} AND channel='email_batch'",(batch,owner));attempt=c.fetchone()[0]
            c.execute(f"INSERT INTO notification_delivery_attempts(event_id,owner_subject,channel,attempt,started_at,state) VALUES ({p},{p},'email_batch',{p},{p},'sending')",(batch,owner,attempt,utc_now_iso()))
        valid=[]
        visible_count=0
        try:
            for m in payload['members']:
                state='expired' if parse(m['expires_at'])<=datetime.now(timezone.utc) else 'skipped' if obsolete(db,m['payload']) else None
                if state:
                    with transaction(db) as (c,p):
                        c.execute(f"UPDATE notification_deliveries SET state={p},last_result={p} WHERE event_id={p} AND owner_subject={p} AND channel='email' AND state='batched'",(state,'event_expired' if state=='expired' else 'skipped_superseded',m['event_id'],owner))
                    continue
                valid.append(m)
            with transaction(db) as (c,p):
                for m in valid:
                    c.execute(f"UPDATE notification_deliveries SET attempts=attempts+1,updated_at={p} WHERE event_id={p} AND owner_subject={p} AND channel='email'",(utc_now_iso(),m['event_id'],owner))
                    c.execute(f"SELECT attempts FROM notification_deliveries WHERE event_id={p} AND owner_subject={p} AND channel='email'",(m['event_id'],owner));n=c.fetchone()[0];m['attempt']=n
                    c.execute(f"INSERT INTO notification_delivery_attempts(event_id,owner_subject,channel,attempt,started_at,state) VALUES ({p},{p},'email',{p},{p},'sending')",(m['event_id'],owner,n,utc_now_iso()))
            if valid:
                # One visible item per shipment; every underlying event remains audited.
                unique={}
                for m in valid:
                    entry=item(db,m['payload']);unique[entry['shipment_id']]=entry
                visible_count=len(unique)
                person=main._subject_shipping_snapshot(db,owner,settings)
                result=main._send_shipping_email_group(settings=settings,to_email=person.get('email'),customer_name=person.get('name'),status_category=payload['category'],items=list(unique.values()))
            else:result='skipped_empty_group'
            state='sent' if result.startswith('sent') else 'pending' if result.startswith('rejected_') and attempt<MAX_ATTEMPTS else 'failed' if result.startswith('rejected_') else 'unknown' if result.startswith(('unknown_','failed_')) else 'skipped'
        except Exception as exc:
            state,result='unknown','unknown_'+type(exc).__name__
        with transaction(db) as (c,p):
            c.execute(f"UPDATE notification_deliveries SET state={p},last_result={p},next_attempt_at={p},updated_at={p} WHERE event_id={p} AND owner_subject={p} AND channel='email_batch'",(state,result,(datetime.now(timezone.utc)+timedelta(minutes=5)).isoformat(),utc_now_iso(),batch,owner))
            c.execute(f"UPDATE notification_delivery_attempts SET state={p},result={p},completed_at={p} WHERE event_id={p} AND owner_subject={p} AND channel='email_batch' AND attempt={p}",('rejected' if state=='pending' else state,result,utc_now_iso(),batch,owner,attempt))
            for m in valid:
                c.execute(f"UPDATE notification_deliveries SET state={p},last_result={p},updated_at={p} WHERE event_id={p} AND owner_subject={p} AND channel='email' AND state='batched'",('batched' if state=='pending' else state,result,utc_now_iso(),m['event_id'],owner))
                if 'attempt' in m:
                    c.execute(f"UPDATE notification_delivery_attempts SET state={p},result={p},completed_at={p} WHERE event_id={p} AND owner_subject={p} AND channel='email' AND attempt={p}",('rejected' if state=='pending' else state,result,utc_now_iso(),m['event_id'],owner,m['attempt']))
                if state=='sent' and m['payload']['kind']=='reminder':
                    c.execute(f'UPDATE trade_shipments SET last_ship_reminder_at={p},ship_reminder_count=COALESCE(ship_reminder_count,0)+1 WHERE shipment_id={p}',(utc_now_iso(),m['payload']['shipment_id']))
            if state not in ('pending','sending'):
                c.execute(f'UPDATE notification_email_groups SET active_batch_id=NULL,next_batch_at={p} WHERE owner_subject={p} AND category={p} AND active_batch_id={p}',((datetime.now(timezone.utc)+timedelta(seconds=COLLECTION_SECONDS)).isoformat(),owner,payload['category'],batch))
        log_json('notification_email_batch_result',environment=settings.app_env,batch_id=batch,owner_subject=owner,category=payload['category'],item_count=visible_count,member_count=len(valid),state=state,result=result)
        results.append(result)
    return results
