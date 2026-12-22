from datetime import datetime, timezone, timedelta
from types import SimpleNamespace
import json
import httpx
import pytest
from app.db import Database
from app import payment_method_maintenance as cards
from app import notification_delivery

HTTP_CLIENT = httpx.Client


@pytest.fixture
def saved(tmp_path):
    db=Database('sqlite:///'+str(tmp_path/'cards.db'));db.initialize()
    db.create_payment_method(payment_method_id='local',owner_subject='owner',provider='stripe',
        method_type='card',label='Visa',last4='4242',brand='visa',exp_month=1,exp_year=2020,
        email=None,provider_token='pm_saved',is_default=True)
    db.set_stripe_customer_id('owner','cus_owner')
    yield db,SimpleNamespace(database_url=db.url,stripe_secret_key='sk_test',payment_method_maintenance_enabled=True,app_env="local")
    db.close()


def mock_provider(monkeypatch, *, status=200, expiry=(1,2030), customer='cus_owner', error=False):
    real=HTTP_CLIENT;requests=[]
    def response(request):
        requests.append(request)
        assert request.method=='GET' # maintenance must never authorize or charge
        if error: raise httpx.ReadTimeout('timeout')
        return httpx.Response(status,json={'error':{'code':'resource_missing'}} if status!=200 else {
            'id':'pm_saved','customer':customer,'card':{'exp_month':expiry[0],'exp_year':expiry[1],'last4':'9999','brand':'visa'}})
    monkeypatch.setattr(cards.httpx,'Client',lambda **kw:real(transport=httpx.MockTransport(response),**kw))
    return requests


def test_refresh_updated_card_before_expiry_block(saved,monkeypatch):
    db,s=saved;mock_provider(monkeypatch)
    from app.shipping_payments import selected_card
    method,customer=selected_card(db,s,'owner','local')
    assert method['is_valid'] and method['exp_year']==2030 and method['last4']=='9999'
    assert customer=='cus_owner'


@pytest.mark.parametrize('status,customer',[(404,'cus_owner'),(200,None),(200,'cus_other')])
def test_missing_or_detached_card_invalidated(saved,monkeypatch,status,customer):
    db,s=saved;mock_provider(monkeypatch,status=status,customer=customer)
    result=cards.refresh(db,s,'owner','local')
    assert not result['is_valid'] and not result['is_default']


def test_temporary_failure_keeps_existing_state(saved,monkeypatch):
    db,s=saved;before=db.get_payment_method('owner','local');mock_provider(monkeypatch,error=True)
    with pytest.raises(httpx.ReadTimeout): cards.refresh(db,s,'owner','local')
    assert db.get_payment_method('owner','local')==before


def test_month_boundary_and_updated_card_restores_availability(saved,monkeypatch):
    db,s=saved;mock_provider(monkeypatch,expiry=(12,2026))
    assert cards.refresh(db,s,'owner','local',now=datetime(2026,12,31,tzinfo=timezone.utc))['is_valid']
    assert not cards.refresh(db,s,'owner','local',now=datetime(2027,1,1,tzinfo=timezone.utc))['is_valid']
    mock_provider(monkeypatch,expiry=(12,2030))
    assert cards.refresh(db,s,'owner','local',now=datetime(2027,1,1,tzinfo=timezone.utc))['is_valid']
    assert not db.get_payment_method('owner','local')['is_default']


def test_daily_check_refreshes_before_reminding_and_deduplicates(saved,monkeypatch):
    db,s=saved;now=datetime.now(timezone.utc);calls=mock_provider(monkeypatch,expiry=(now.month,now.year))
    sent=[];monkeypatch.setattr(notification_delivery,'drain',lambda *a,**kw:sent.append(kw))
    cards.tick(s,now=now);cards.tick(s,now=now+timedelta(hours=2))
    assert len(calls)==1
    row=db.fetchone('SELECT payload_json FROM notification_events');payload=json.loads(row[0])
    assert payload['kind']=='card_expiring' and payload['last4']=='9999'
    assert db.fetchone('SELECT COUNT(*) FROM notification_events')[0]==1
    assert cards.reminder_is_current(db,'owner',payload)
    db.invalidate_payment_method('owner','local','detached')
    assert not cards.reminder_is_current(db,'owner',payload)


def test_event_ignores_stale_payload_and_unrelated_cards(saved,monkeypatch):
    db,s=saved;calls=mock_provider(monkeypatch)
    event={'type':'payment_method.detached','data':{'object':{'id':'pm_saved','customer':None}}}
    assert cards.handle_event(db,s,event)==1
    assert db.get_payment_method('owner','local')['is_valid'] # current Stripe state wins
    assert cards.handle_event(db,s,{'data':{'object':{'id':'pm_unknown'}}})==0
    assert len(calls)==1


def test_upgrade_adds_availability_column_to_existing_database(saved):
    db,s=saved
    db.execute('ALTER TABLE user_payment_methods DROP COLUMN invalid_reason')
    db.execute("DELETE FROM schema_migrations WHERE version='0024_payment_method_availability'");db.commit()
    db.initialize();assert db.get_payment_method('owner','local')['is_valid']


@pytest.mark.parametrize('event_type',['payment_method.automatically_updated','payment_method.card_automatically_updated'])
def test_signed_webhook_marks_success_only_after_refresh(saved,monkeypatch,event_type):
    import asyncio
    from starlette.requests import Request
    from app import main
    db,s=saved;s.stripe_webhook_secret='whsec_test'
    monkeypatch.setattr(main,'_stripe_signature_is_valid',lambda **kwargs:True)
    event={'id':'evt_card','type':event_type,'data':{'object':{'id':'pm_saved'}}}
    async def invoke():
        async def receive(): return {'type':'http.request','body':json.dumps(event).encode()}
        return await main.stripe_webhook(Request({'type':'http','headers':[]},receive),db,s)
    mock_provider(monkeypatch,error=True)
    with pytest.raises(httpx.ReadTimeout): asyncio.run(invoke())
    assert db.fetchone("SELECT COUNT(*) FROM stripe_webhook_events WHERE event_id='evt_card'")[0]==0
    mock_provider(monkeypatch)
    assert asyncio.run(invoke())['payment_methods_updated']==1
    assert db.fetchone("SELECT COUNT(*) FROM stripe_webhook_events WHERE event_id='evt_card'")[0]==1
    # Replayed signed events read current state and do not duplicate method rows.
    asyncio.run(invoke())
    assert db.fetchone('SELECT COUNT(*) FROM user_payment_methods')[0]==1


def test_reminder_replay_and_stale_message_are_not_sent_twice(saved,monkeypatch):
    db,s=saved;now=datetime.now(timezone.utc)
    mock_provider(monkeypatch,expiry=(now.month,now.year))
    method=cards.refresh(db,s,'owner','local',now=now)
    key=cards.queue_expiry_reminder(db,method,now)
    assert cards.queue_expiry_reminder(db,method,now)==key
    sent=[]
    monkeypatch.setattr('app.payment_receipts.send_receipt',lambda *a:sent.append(a[-1]['kind']) or 'sent_test')
    notification_delivery.drain(db,s,only_event=key)
    notification_delivery.drain(db,s,only_event=key)
    assert sent==['card_expiring']
    mock_provider(monkeypatch,expiry=(12,2030))
    cards.refresh(db,s,'owner','local')
    assert not cards.reminder_is_current(db,'owner',json.loads(db.fetchone('SELECT payload_json FROM notification_events')[0]))


def test_webhook_configuration_preserves_existing_event_subscriptions(saved,monkeypatch):
    _,s=saved;requests=[]
    def handler(request):
        requests.append(request)
        if request.method=='GET':
            return httpx.Response(200,json={'data':[{'id':'we_saved','url':'https://example.test/webhook','status':'enabled','enabled_events':['charge.succeeded']}],'has_more':False})
        from urllib.parse import parse_qs
        events=parse_qs(request.content.decode())['enabled_events[]']
        assert set(events)==cards.EVENTS|{'charge.succeeded'}
        return httpx.Response(200,json={'id':'we_saved'})
    monkeypatch.setattr(cards.httpx,'Client',lambda **kw:HTTP_CLIENT(transport=httpx.MockTransport(handler),**kw))
    assert not cards.configure_webhook(s,'https://example.test/webhook')['updated']
    assert all(request.method=='GET' for request in requests)
    assert cards.configure_webhook(s,'https://example.test/webhook',apply=True)['updated']
    assert len([request for request in requests if request.method=='POST'])==1


def test_missing_provider_method_invalidates_all_local_aliases_only_for_owner(saved,monkeypatch):
    db,s=saved
    for method_id,owner in [('alias','owner'),('foreign','other')]:
        db.create_payment_method(payment_method_id=method_id,owner_subject=owner,provider='stripe',method_type='card',label='Visa',last4='4242',brand='visa',exp_month=12,exp_year=2030,email=None,provider_token='pm_saved',is_default=False)
    mock_provider(monkeypatch,status=404)
    cards.refresh(db,s,'owner','local')
    assert not db.get_payment_method('owner','alias')['is_valid']
    assert db.get_payment_method('other','foreign')['is_valid']


def test_non_card_webhooks_do_not_run_card_expiry_validation(saved,monkeypatch):
    db,s=saved
    db.execute("UPDATE user_payment_methods SET method_type='link' WHERE payment_method_id='local'");db.commit()
    monkeypatch.setattr(cards.httpx,'Client',lambda **kw:pytest.fail('Link must not use card validation'))
    assert cards.handle_event(db,s,{'data':{'object':{'id':'pm_saved'}}})==0
    assert cards.refresh(db,s,'owner','local')['method_type']=='link'
