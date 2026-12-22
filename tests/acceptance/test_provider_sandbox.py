"""Explicit provider acceptance: NEVER included by the deterministic host runner.

Requires dedicated test keys in environment. Missing/unsafe configuration fails,
not skips. No credentials or provider response bodies belong in test artifacts.
"""
import os
import uuid
import httpx
import pytest

def require(condition, message='Sandbox provider contract failed'):
    # Avoid assertion rewriting dumping PaymentIntent client secrets on failure.
    if not condition:pytest.fail(message)

@pytest.fixture
def stripe():
    key=os.environ.get('JOUFT_ACCEPTANCE_STRIPE_KEY','')
    if not key.startswith('sk_test_'):pytest.fail('Supply a dedicated Stripe TEST key')
    with httpx.Client(base_url='https://api.stripe.com/v1/',auth=(key,''),timeout=30) as client:
        yield client


def test_stripe_authorize_capture_duplicate_retry_and_refund(stripe):
    key='jouft-acceptance-'+uuid.uuid4().hex
    values=dict(amount='600',currency='usd',capture_method='manual',confirm='true',
        payment_method='pm_card_visa',**{'automatic_payment_methods[enabled]':'true','automatic_payment_methods[allow_redirects]':'never'})
    result=stripe.post('payment_intents',data=values,headers={'Idempotency-Key':key})
    require(result.status_code==200, 'Stripe test authorization failed')
    intent=result.json();require(intent.get('livemode') is False)
    require(intent['status']=='requires_capture')
    try:
        retried=stripe.post('payment_intents',data=values,headers={'Idempotency-Key':key})
        require(retried.status_code==200 and retried.json()['id']==intent['id'])
        result=stripe.post('payment_intents/'+intent['id']+'/capture',headers={'Idempotency-Key':key+'-capture'})
        require(result.status_code==200 and result.json()['status']=='succeeded')
        require(result.json()['amount_received']==600)
        refunded=stripe.post('refunds',data={'payment_intent':intent['id']},headers={'Idempotency-Key':key+'-refund'})
        require(refunded.status_code==200 and refunded.json()['status']=='succeeded')
    finally:
        # Cancellation also cleans up an authorization if a later assertion failed.
        latest=stripe.get('payment_intents/'+intent['id'])
        if latest.status_code==200 and latest.json()['status']=='requires_capture':
            stripe.post('payment_intents/'+intent['id']+'/cancel',headers={'Idempotency-Key':key+'-cancel'})
        elif latest.status_code==200 and latest.json()['status']=='succeeded':
            stripe.post('refunds',data={'payment_intent':intent['id']},headers={'Idempotency-Key':key+'-refund'})


@pytest.mark.parametrize('method,code',[('pm_card_visa_chargeDeclined','card_declined'),('pm_card_chargeDeclinedExpiredCard','expired_card')])
def test_stripe_rejected_cards_have_machine_readable_reasons(stripe,method,code):
    result=stripe.post('payment_intents',data=dict(amount='600',currency='usd',confirm='true',
        payment_method=method,**{'automatic_payment_methods[enabled]':'true','automatic_payment_methods[allow_redirects]':'never'}),headers={'Idempotency-Key':'jouft-decline-'+uuid.uuid4().hex})
    require(result.status_code==402,'Expected a test-mode card rejection')
    require(result.json()['error']['code']==code)


def test_shippo_test_mode_returns_rates_for_estimated_parcel():
    key=os.environ.get('JOUFT_ACCEPTANCE_SHIPPO_KEY','')
    if not key.startswith('shippo_test_'):pytest.fail('Supply a dedicated Shippo TEST key')
    # Quoting only: never buys a label. Fixture addresses are public carrier locations.
    address=lambda street,city,state,zip:dict(name='Jouft QA',street1=street,city=city,state=state,zip=zip,country='US')
    result=httpx.post('https://api.goshippo.com/shipments/',headers={'Authorization':'ShippoToken '+key},timeout=60,json={
        'address_from':address('525 N 2nd St','San Jose','CA','95112'),
        'address_to':address('3900 Crown Rd SW','Atlanta','GA','30304'),
        'parcels':[dict(length='12',width='8',height='4',distance_unit='in',weight='32',mass_unit='oz')],
        'async':False})
    require(result.status_code in {200,201},'Shippo test quote failed')
    data=result.json();require(data.get('test') is True)
    rates=data.get('rates') or [];require(bool(rates),'No test carrier rates returned')
    require(all(float(rate['amount'])>0 and rate['currency']=='USD' for rate in rates))


def test_staging_receives_real_stripe_webhook_delivery(stripe):
    """Exercise Stripe's own HTTPS delivery, not a locally generated signature."""
    import time
    target='https://staging.jouft.com/v1/stripe/webhook'
    response=stripe.get('webhook_endpoints',params={'limit':100})
    require(response.status_code==200,'Cannot inspect test webhook endpoints')
    endpoints=response.json().get('data') or []
    selected=[row for row in endpoints if row.get('url')==target and row.get('status')=='enabled' and row.get('livemode') is False]
    require(len(selected)==1,'Expected exactly one enabled staging test webhook')
    require('charge.succeeded' in selected[0].get('enabled_events',[]),'Staging must subscribe to charge.succeeded')
    key='jouft-webhook-acceptance-'+uuid.uuid4().hex
    started=int(time.time())
    result=stripe.post('payment_intents',data=dict(amount='600',currency='usd',confirm='true',payment_method='pm_card_visa',
        **{'metadata[jouft_acceptance]':key,'automatic_payment_methods[enabled]':'true','automatic_payment_methods[allow_redirects]':'never'}),
        headers={'Idempotency-Key':key})
    require(result.status_code==200,'Test webhook payment could not be created')
    intent=result.json();require(intent.get('livemode') is False)
    try:
        require(intent.get('status')=='succeeded','Test payment did not succeed')
        deadline=time.monotonic()+120
        while time.monotonic()<deadline:
            events=stripe.get('events',params={'type':'charge.succeeded','created[gte]':started-3,'limit':100})
            require(events.status_code==200,'Cannot inspect test delivery acknowledgement')
            event=next((e for e in events.json().get('data',[]) if (e.get('data') or {}).get('object',{}).get('payment_intent')==intent['id']),None)
            if event and event.get('pending_webhooks')==0:
                require(event.get('livemode') is False)
                folder=os.environ.get('JOUFT_ACCEPTANCE_REPORT_DIR')
                if folder:
                    import json
                    from pathlib import Path
                    path=Path(folder);path.mkdir(parents=True,exist_ok=True)
                    (path/'stripe-webhook.json').write_text(json.dumps({'target':target,'endpoint_id':selected[0]['id'],
                        'event_id':event['id'],'livemode':False,'pending_webhooks':0,
                        'all_destinations_acknowledged':True,'enabled_endpoints':sum(e.get('status')=='enabled' for e in endpoints)},indent=2)+'\n')
                return
            time.sleep(2)
        pytest.fail('Stripe test event still has unacknowledged webhook deliveries; inspect its delivery attempts')
    finally:
        # No real funds move. Always refund the sandbox transaction after the check.
        refunded=stripe.post('refunds',data={'payment_intent':intent['id']},headers={'Idempotency-Key':key+'-refund'})
        require(refunded.status_code==200,'Sandbox webhook payment cleanup failed')
