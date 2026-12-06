from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
import pytest

from app.db import Database
from app.settings import Settings
from app import main
from app import notification_delivery as delivery
from app.notification_email import render
from app import notification_email_batches as batches


@pytest.fixture
def grouped(tmp_path,monkeypatch):
    db=Database('sqlite:///'+str(tmp_path/'groups.db'));db.initialize()
    settings=Settings(email_provider='ses')
    calls=[]
    monkeypatch.setattr(main,'_subject_shipping_snapshot',lambda db,owner,s: {'name':owner,'email':owner+'@example.com'})
    monkeypatch.setattr(main,'_send_shipping_email_group',lambda **kw:calls.append(kw) or 'sent_test')
    monkeypatch.setattr(main,'_send_expo_push_notification',lambda **kw:'skipped_push')
    yield db,settings,calls
    db.close()


def leg(db,n,owner='member',reminder=False):
    now=datetime.now(timezone.utc);created=(now-timedelta(hours=24,minutes=10) if reminder else now).isoformat()
    if reminder:db.execute('UPDATE notification_policy SET installed_at=?',((now-timedelta(days=2)).isoformat(),))
    offer='trade-'+str(n);sid='shipment-'+str(n)
    db.execute("INSERT INTO trade_offers(offer_id,target_listing_id,offered_listing_id,from_subject,to_subject,status,created_at,updated_at) VALUES (?,?,?,?,?,'accepted',?,?)",(offer,'item-'+str(n),'other',owner,'counterpart',created,created))
    db.execute("INSERT INTO trade_shipments(shipment_id,offer_id,from_subject,to_subject,from_listing_id,to_listing_id,carrier,service_level,tracking_number,label_url,status,created_at,updated_at) VALUES (?,?,?,?,?,?,'USPS','Priority Mail',?,?,'label_created',?,?)",(sid,offer,owner,'counterpart','item-'+str(n),'other','TRACK-'+str(n),'https://deliver.goshippo.com/'+str(n),created,created));db.commit()
    row=db.get_trade_shipment_by_id(sid)
    key=delivery.queue_reminder(db,sid,24) if reminder else delivery.queue_label(db,row)
    assert key
    return sid,key


def mature(db):
    db.execute("UPDATE notification_deliveries SET next_attempt_at='2000-01-01' WHERE channel IN ('email','email_batch') AND state='pending'")
    db.commit()


def test_multiple_ready_to_ship_events_send_one_email_and_push_stays_immediate(grouped):
    db,s,calls=grouped
    for n in range(4):leg(db,n)
    delivery.drain(db,s)
    assert calls==[]
    assert db.fetchone("SELECT COUNT(*) FROM notification_deliveries WHERE channel='push' AND state='skipped'")[0]==4
    mature(db);delivery.drain(db,s)
    assert len(calls)==1 and calls[0]['status_category']=='ready_to_ship'
    assert {x['offer_id'] for x in calls[0]['items']}=={'trade-0','trade-1','trade-2','trade-3'}
    assert db.fetchone("SELECT COUNT(*) FROM notification_deliveries WHERE channel='email' AND state='sent'")[0]==4
    restart=Database(db.url);delivery.drain(restart,s);restart.close()
    assert len(calls)==1


def test_different_users_and_categories_are_never_mixed(grouped):
    db,s,calls=grouped
    for n,owner in [(1,'alice'),(2,'alice'),(3,'bob')]:leg(db,n,owner)
    sid,key=leg(db,4,'alice')
    delivery.transition(db,sid,{'status':'delivered','tracking_status':'delivered','tracking_status_updated_at':datetime.now(timezone.utc).isoformat()})
    mature(db);delivery.drain(db,s)
    groups={(x['to_email'],x['status_category']):x for x in calls}
    assert set(groups)=={('alice@example.com','ready_to_ship'),('alice@example.com','tracking:delivered'),('bob@example.com','ready_to_ship'),('counterpart@example.com','tracking:delivered')}
    assert len(groups['alice@example.com','ready_to_ship']['items'])==2
    assert len(groups['bob@example.com','ready_to_ship']['items'])==1


def test_concurrent_workers_create_and_send_one_frozen_batch(grouped):
    db,s,calls=grouped
    for n in range(8):leg(db,n)
    mature(db)
    def work(_):
        connection=Database(db.url)
        try:delivery.drain(connection,s)
        finally:connection.close()
    with ThreadPoolExecutor(max_workers=8) as pool:list(pool.map(work,range(8)))
    assert len(calls)==1 and len(calls[0]['items'])==8
    assert db.fetchone('SELECT COUNT(DISTINCT batch_id) FROM notification_email_members')[0]==1
    assert db.fetchone("SELECT COUNT(*) FROM notification_delivery_attempts WHERE channel='email_batch'")[0]==1


def test_crash_after_possible_batch_acceptance_holds_every_member(grouped,monkeypatch):
    db,s,calls=grouped
    for n in range(2):leg(db,n)
    mature(db)
    def die(**kw):calls.append(kw);raise SystemExit('provider may have accepted')
    monkeypatch.setattr(main,'_send_shipping_email_group',die)
    with pytest.raises(SystemExit):delivery.drain(db,s)
    db.execute("UPDATE notification_deliveries SET updated_at='2000-01-01' WHERE state='sending'");db.commit()
    restart=Database(db.url);delivery.drain(restart,s);restart.close()
    assert len(calls)==1
    assert db.fetchone("SELECT COUNT(*) FROM notification_deliveries WHERE channel='email' AND state='unknown'")[0]==2
    assert db.fetchone("SELECT COUNT(*) FROM notification_deliveries WHERE channel='email_batch' AND state='unknown'")[0]==1


def test_rejected_batch_retries_keep_membership_and_dont_absorb_new_events(grouped,monkeypatch):
    db,s,calls=grouped
    for n in range(2):leg(db,n)
    mature(db)
    def send(**kw):calls.append(kw);return 'rejected_ses_Throttling' if len(calls)<3 else 'sent_test'
    monkeypatch.setattr(main,'_send_shipping_email_group',send)
    delivery.drain(db,s)
    leg(db,3);mature(db);delivery.drain(db,s)
    mature(db);delivery.drain(db,s)
    assert [len(x['items']) for x in calls]==[2,2,2]
    assert db.fetchone("SELECT COUNT(*) FROM notification_deliveries WHERE channel='email' AND state='sent'")[0]==2
    assert db.fetchone("SELECT COUNT(*) FROM notification_deliveries WHERE channel='email' AND state='pending'")[0]==1
    # A later collection window sends only the new event.
    db.execute("UPDATE notification_email_groups SET next_batch_at='2000-01-01'");db.commit()
    delivery.drain(db,s)
    assert len(calls)==4 and [x['offer_id'] for x in calls[-1]['items']]==['trade-3']


def test_batch_filters_superseded_and_expired_members_before_retry(grouped,monkeypatch):
    db,s,calls=grouped
    first,_=leg(db,1);second,key=leg(db,2);third,_=leg(db,3)
    mature(db)
    def send(**kw):calls.append(kw);return 'rejected_ses_Throttling' if len(calls)==1 else 'sent_test'
    monkeypatch.setattr(main,'_send_shipping_email_group',send)
    delivery.drain(db,s)
    db.execute("UPDATE trade_shipments SET tracking_number='REPLACED' WHERE shipment_id=?",(first,))
    # Membership retains each original expiry, not an extensible retry deadline.
    row=db.fetchone("SELECT event_id,payload_json FROM notification_events WHERE payload_json LIKE '%email_batch%'")
    parent=json.loads(row[1]);next(x for x in parent['members'] if x['event_id']==key)['expires_at']='2000-01-01'
    db.execute('UPDATE notification_events SET payload_json=? WHERE event_id=?',(json.dumps(parent),row[0]));db.commit()
    mature(db);delivery.drain(db,s)
    assert len(calls)==2 and [x['shipment_id'] for x in calls[-1]['items']]==[third]
    assert db.fetchone("SELECT COUNT(*) FROM notification_deliveries WHERE channel='email' AND state='expired'")[0]==1


def test_subject_count_and_html_escape_and_private_label_links():
    items=[dict(item_title='<script>alert(1)</script>',offer_id='trade-1',tracking_number='TRACK-1',carrier='USPS',label_url='javascript:alert(1)'),
           dict(item_title='Balenciaga 3XL',offer_id='trade-2',tracking_number='TRACK-2',carrier='USPS',label_url='https://deliver.goshippo.com/label?a=1&b=2')]
    subject,text,html=render('A&B','ready_to_ship',items,'https://jouft.com/?tab=inbox')
    assert subject=='Jouft: 2 shipments ready to ship'
    assert 'trade-1' in text and 'trade-2' in text
    assert '<script>' not in html and '&lt;script&gt;' in html and 'javascript:' not in html
    assert 'A&amp;B' in html and 'VIEW YOUR TRADES' in html


def test_labels_and_due_reminders_share_ready_to_ship_summary(grouped):
    db,s,calls=grouped
    leg(db,1,reminder=True)
    leg(db,2)
    mature(db);delivery.drain(db,s)
    assert len(calls)==1 and calls[0]['status_category']=='ready_to_ship'
    assert {x['kind'] for x in calls[0]['items']}=={'label','reminder'}
    assert len(calls[0]['items'])==2


def test_group_provider_sends_one_message_with_both_text_and_html(monkeypatch):
    from app import notification_email as email
    sent=[]
    class Client:
        def send_email(self,**kw):sent.append(kw)
    monkeypatch.setattr(email,'ses_client',lambda *args:Client())
    monkeypatch.setattr(email.boto3.session,'Session',lambda **kw:object())
    result=email.send_group(settings=Settings(email_provider='ses',notification_from_email='updates@jouft.com'),
        to_email='member@example.com',customer_name='Member',status_category='tracking:delivered',
        items=[dict(item_title='Item '+str(i),offer_id='trade-'+str(i),tracking_number='TRACK-'+str(i)) for i in (1,2)])
    assert result=='sent_ses' and len(sent)==1
    assert sent[0]['Destination']=={'ToAddresses':['member@example.com']}
    assert sent[0]['Message']['Subject']['Data']=='Jouft: 2 shipments delivered'
    for body in sent[0]['Message']['Body'].values():
        assert 'trade-1' in body['Data'] and 'trade-2' in body['Data']


def test_email_uses_public_logo_and_encoded_trade_and_carrier_links():
    from app.notification_email import shipment_links
    item=dict(item_title='Item',offer_id='trade &/1',tracking_number='TRACK &/1',carrier='USPS')
    trade,tracking,logo=shipment_links(item,'https://staging.jouft.com/?tab=inbox')
    assert trade=='https://staging.jouft.com/?tab=inbox&offer=trade%20%26%2F1'
    assert tracking=='https://tools.usps.com/go/TrackConfirmAction?tLabels=TRACK%20%26%2F1'
    assert logo=='https://staging.jouft.com/ui/branding/jouft-logo.png'
    _,text,html=render('Member','ready_to_ship',[item],'https://staging.jouft.com/?tab=inbox')
    assert '<img src="'+logo+'" alt="Jouft"' in html
    assert 'href="'+trade.replace('&','&amp;')+'"' in html
    assert 'href="'+tracking+'"' in html
    assert trade in text and tracking in text
    assert '__JOUFT_LOGO__' not in html
    assert shipment_links({**item,'carrier':'Other'},'https://jouft.com/?tab=inbox')[1].startswith('https://jouft.com/?tab=inbox&offer=')
