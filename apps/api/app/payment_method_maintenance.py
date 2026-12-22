"""Read-only Stripe synchronization and durable, once-per-expiry card reminders."""
import calendar
from datetime import datetime, timezone, timedelta
from html import escape
from urllib.parse import quote

import httpx
from .db import Database, utc_now_iso
from .notification_delivery import transaction, _event, event_id

EVENTS = {'payment_method.updated', 'payment_method.automatically_updated', 'payment_method.card_automatically_updated',
          'payment_method.detached', 'payment_method.attached'}


def refresh(db, settings, owner, method_id, *, now=None):
    now = now or datetime.now(timezone.utc)
    method = db.get_payment_method(owner, method_id)
    if not method or method.get('provider') != 'stripe' or method.get('method_type') not in {'card', 'apple_pay'}:
        return method
    token = str(method.get('provider_token') or '')
    customer = db.get_stripe_customer_id(owner)
    db.commit()
    if not token.startswith('pm_') or not customer or not settings.stripe_secret_key:
        raise RuntimeError('Card synchronization not configured')
    # Webhooks may be duplicated or out of order. Always read current provider state.
    with db.analysis_execution_lock('payment-method:' + owner + ':' + token) as acquired:
        if not acquired:
            raise RuntimeError('Card synchronization in progress')
        with httpx.Client(timeout=15) as client:
            response = client.get('https://api.stripe.com/v1/payment_methods/' + quote(token, safe=''),
                                  auth=(settings.stripe_secret_key, ''))
        value = response.json()
        if response.status_code == 404 and (value.get('error') or {}).get('code') == 'resource_missing':
            db.invalidate_payment_method(owner, method_id, 'Saved card unavailable. Add another card.')
            return db.get_payment_method(owner, method_id)
        response.raise_for_status()
        if value.get('id') != token:
            raise RuntimeError('Unexpected payment method response')
        if value.get('customer') != customer:
            db.invalidate_payment_method(owner, method_id, 'Saved card detached or unavailable. Add another card.')
            return db.get_payment_method(owner, method_id)
        card = value.get('card') or {}
        month, year = card.get('exp_month'), card.get('exp_year')
        if not isinstance(month, int) or not isinstance(year, int) or not 1 <= month <= 12:
            raise RuntimeError('Incomplete provider card details')
        reason = 'Card expired. Add another card.' if (year, month) < (now.year, now.month) else None
        # Update all local aliases for this owner's exact provider method. Never
        # import a card into another customer or retain stale expiry/last-four labels.
        brand = str(card.get('brand') or 'Card')
        last4 = str(card.get('last4') or '')
        db.execute(f'''UPDATE user_payment_methods SET exp_month={db.param},exp_year={db.param},
            brand={db.param},last4={db.param},label={db.param},invalid_reason={db.param},
            is_default=CASE WHEN CAST({db.param} AS TEXT) IS NULL THEN is_default ELSE 0 END,updated_at={db.param}
            WHERE owner_subject={db.param} AND provider='stripe' AND provider_token={db.param}''',
            (month,year,brand,last4,brand.title()+' •••• '+last4,reason,reason,utc_now_iso(),owner,token))
        db.commit()
        return db.get_payment_method(owner, method_id)


def handle_event(db, settings, event):
    token = str(((event.get('data') or {}).get('object') or {}).get('id') or '')
    if not token.startswith('pm_'):
        raise ValueError('Missing provider payment method')
    rows = db.fetchall(f"SELECT owner_subject,payment_method_id FROM user_payment_methods WHERE provider='stripe' AND method_type IN ('card','apple_pay') AND provider_token={db.param}", (token,))
    db.commit()
    for owner, method_id in rows:
        refresh(db, settings, owner, method_id)
    return len(rows)


def queue_expiry_reminder(db, method, now):
    if not method or method.get('is_valid') is False:
        return None
    month, year = int(method['exp_month']), int(method['exp_year'])
    expires = datetime(year, month, calendar.monthrange(year, month)[1], tzinfo=timezone.utc).date()
    if not 0 <= (expires - now.date()).days <= 30:
        return None
    key = event_id('card-expiring', method['owner_subject'], method['provider_token'], year, month)
    payload = {'kind':'card_expiring', 'method_id':method['payment_method_id'],
        'provider_token':method['provider_token'], 'expiry':f'{month:02d}/{year}', 'last4':method.get('last4') or '',
        'recipients':[{'owner_subject':method['owner_subject'],'channels':['payment_email']}]}
    with transaction(db) as (cursor,p):
        _event(cursor,p,key,payload,now.isoformat(),ttl=timedelta(days=7))
    return key


def reminder_is_current(db, owner, payload):
    rows = db.fetchall(f"SELECT payment_method_id FROM user_payment_methods WHERE owner_subject={db.param} AND provider='stripe' AND provider_token={db.param}", (owner,payload.get('provider_token')))
    db.commit()
    for row in rows:
        method = db.get_payment_method(owner,row[0])
        if method and method.get('is_valid') is not False:
            expiry = f"{int(method.get('exp_month') or 0):02d}/{method.get('exp_year')}"
            now = datetime.now(timezone.utc)
            if (expiry == payload.get('expiry') and
                    (int(method.get('exp_year') or 0), int(method.get('exp_month') or 0)) >= (now.year, now.month)):
                return True
    return False


def reminder_content(payload):
    message = f"Your saved card ending in {payload.get('last4') or '—'} expires {payload['expiry']}. Please add or update your payment card in Profile → Payment methods to avoid interrupted payments."
    return ('Your JOUFT card expires soon', 'JOUFT™\n\n'+message,
        '<html><body style="background:#faf7f1;color:#202630;font-family:Arial,sans-serif;padding:24px"><h1 style="color:#53191f;font-family:Georgia,serif">JOUFT™</h1><h2>Your card expires soon</h2><p>'+escape(message)+'</p></body></html>')


def tick(settings, *, now=None):
    if not settings.payment_method_maintenance_enabled or not settings.stripe_secret_key:
        return
    now = now or datetime.now(timezone.utc)
    db = Database(settings.database_url)
    try:
        with db.analysis_execution_lock('payment-method-maintenance') as acquired:
            if not acquired:
                return
            rows = db.fetchall("SELECT owner_subject,payment_method_id,provider_token FROM user_payment_methods WHERE provider='stripe' AND method_type IN ('card','apple_pay')")
            db.commit()
            for owner, method_id, token in rows:
                try:
                    previous = db.fetchone(f'SELECT checked_at FROM payment_method_checks WHERE owner_subject={db.param} AND provider_token={db.param}', (owner,token))
                    db.commit()
                    if previous and datetime.fromisoformat(previous[0]) > now-timedelta(days=1):
                        continue
                    method = refresh(db, settings, owner, method_id, now=now)
                    queue_expiry_reminder(db, method, now)
                    db.execute(f'''INSERT INTO payment_method_checks (owner_subject,provider_token,checked_at)
                        VALUES ({db.param},{db.param},{db.param}) ON CONFLICT(owner_subject,provider_token)
                        DO UPDATE SET checked_at=excluded.checked_at''', (owner,token,now.isoformat()))
                    db.commit()
                except Exception as error:
                    from .logging_utils import log_json
                    log_json('payment_method_maintenance_failed', error_type=type(error).__name__)
            from .notification_delivery import drain
            drain(db, settings)
    finally:
        db.close()


def configure_webhook(settings, url, *, apply=False):
    """Preserve the existing endpoint and events; never create a duplicate endpoint."""
    with httpx.Client(timeout=20, auth=(settings.stripe_secret_key, '')) as client:
        endpoints=[];params={'limit':100}
        while True:
            response=client.get('https://api.stripe.com/v1/webhook_endpoints',params=params)
            response.raise_for_status();body=response.json();endpoints.extend(body['data'])
            if not body.get('has_more'): break
            params['starting_after']=body['data'][-1]['id']
        matches=[endpoint for endpoint in endpoints if endpoint.get('url')==url and endpoint.get('status')=='enabled']
        if len(matches)!=1: raise RuntimeError('Expected exactly one enabled webhook for this URL')
        endpoint=matches[0];previous=set(endpoint.get('enabled_events') or [])
        if '*' in previous:
            raise RuntimeError('Wildcard endpoint: explicitly configure card events in Stripe before enabling maintenance')
        missing=sorted(EVENTS-previous)
        if apply and missing:
            response=client.post('https://api.stripe.com/v1/webhook_endpoints/'+quote(endpoint['id'],safe=''),
                data={'enabled_events[]':sorted(previous|EVENTS)})
            response.raise_for_status()
        return {'missing_events':missing,'updated':bool(apply and missing)}


if __name__ == '__main__':
    import argparse,json
    from .settings import get_settings
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--configure-webhook', help='Existing exact webhook URL; run after deployment')
    parser.add_argument('--apply', action='store_true', help='Save webhook subscriptions; default is read-only')
    args=parser.parse_args();settings=get_settings()
    if args.configure_webhook:
        print(json.dumps(configure_webhook(settings,args.configure_webhook,apply=args.apply)))
    else:
        tick(settings)
