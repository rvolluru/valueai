"""One quoted-price card authorization/capture per durable label purchase, never per retry."""
import json
from datetime import datetime, timezone, timedelta
from urllib.parse import quote
import httpx
from fastapi import HTTPException
from .db import utc_now_iso
from .shipping_pricing import quoted_payment_cents


class PaymentRejected(HTTPException):
    """Definite pre-postage rejection; no carrier purchase may have started."""


class PaymentMethodUnavailable(PaymentRejected):
    """Stripe definitively rejected the saved PaymentMethod, not the customer."""


def selected_card(db, settings, subject, method_id):
    if not str(settings.stripe_secret_key or '').strip():
        raise HTTPException(400, 'Card payments are not configured. Contact support before purchasing a label.')
    method = db.get_payment_method(subject, str(method_id or '')) if method_id else None
    if not method or method.get('provider') != 'stripe' or not str(method.get('provider_token') or '').startswith('pm_'):
        raise HTTPException(402, 'Select a saved payment card before purchasing your label.')
    now = datetime.now(timezone.utc)
    try:
        month, year = int(method.get('exp_month') or 0), int(method.get('exp_year') or 0)
    except (TypeError, ValueError):
        month, year = 0, 0
    if not 1 <= month <= 12 or (year, month) < (now.year, now.month):
        from .payment_method_maintenance import refresh
        try:
            method = refresh(db, settings, subject, method['payment_method_id'])
        except Exception:
            raise HTTPException(503, 'Unable to verify updated card details. Try again shortly or add another card.')
        if not method or method.get('is_valid') is False:
            raise PaymentRejected(402, 'This saved card is expired or unavailable. Add another payment card.')
        month, year = int(method.get('exp_month') or 0), int(method.get('exp_year') or 0)
        if not 1 <= month <= 12 or (year, month) < (now.year, now.month):
            raise PaymentRejected(402, 'Selected payment card is expired. Add another card.')
    if method.get('is_valid') is False:
        raise PaymentRejected(402, 'This saved card is unavailable. Add another payment card before purchasing.')
    customer = db.get_stripe_customer_id(subject)
    if not customer:
        raise HTTPException(402, 'Add a payment card before purchasing your label.')
    return method, customer


def _stripe(settings, path, data=None, key=None):
    with httpx.Client(timeout=20) as client:
        response = client.request('GET' if data is None else 'POST', 'https://api.stripe.com/v1/'+path,
            auth=(settings.stripe_secret_key,''), data=data,
            headers={'Idempotency-Key':key} if key else {})
        body = response.json()
        if response.status_code >= 400:
            error = body.get('error') or {}
            intent = error.get('payment_intent') or {}
            # Only definite uncharged outcomes allow a new purchase attempt.
            if (path == 'payment_intents' and data is not None
                    and response.status_code == 400
                    and error.get('code') == 'payment_method_unexpected_state'
                    and not intent):
                method_id = str(data.get('payment_method') or '')
                lookup = client.get('https://api.stripe.com/v1/payment_methods/' + quote(method_id, safe=''),
                    auth=(settings.stripe_secret_key, ''))
                if lookup.status_code == 200:
                    method = lookup.json()
                    if method.get('id') == method_id and method.get('customer') is None:
                        raise PaymentMethodUnavailable(402, 'This saved card is detached. Add another payment card. No label was purchased and no payment was taken.')
            if (path == 'payment_intents' and data is not None
                    and response.status_code in {400, 404}
                    and error.get('type') == 'invalid_request_error'
                    and error.get('code') == 'resource_missing'
                    and error.get('param') in {'customer', 'payment_method'}
                    and not intent):
                raise (PaymentMethodUnavailable if error.get('param') == 'payment_method' else PaymentRejected)(402, 'Your saved payment card is no longer available. Add a payment card again before purchasing. No label was purchased and no payment was taken.')
            if error.get('type') == 'card_error' and intent.get('status') in {'requires_payment_method','canceled'}:
                raise PaymentRejected(402, 'Card payment was declined or requires verification. Add another card and try again. No label was purchased.')
            raise HTTPException(409, 'Payment outcome needs verification before another attempt. Contact support; do not purchase again.')
        return body


def persist(db, purchase_id, result):
    db.execute(f'UPDATE shipping_label_purchases SET result_json={db.param},updated_at={db.param} WHERE purchase_id={db.param}',
               (json.dumps(result),utc_now_iso(),purchase_id));db.commit()


def paid_label(db, settings, metadata, subject, method_id, buy, previous=None, *, customer_quote=None):
    purchase_id=metadata.removeprefix('jouft:')
    result=dict(previous or {})
    payment=result.get('payment') or {}
    if not payment.get('intent_id'):
        # A persisted attempt always keeps its originally authorized amount.
        amount = payment.get('amount') if payment.get('started_at') else quoted_payment_cents(customer_quote)
        if not isinstance(amount, int) or isinstance(amount, bool) or amount <= 0:
            raise HTTPException(409, 'Shipping payment amount needs reconciliation.')
        # Preserve the method before an external call, including timeout/crash recovery.
        method,customer=selected_card(db,settings,subject,payment.get('method_id') or method_id)
        if payment.get('started_at') and datetime.fromisoformat(payment['started_at']) < datetime.now(timezone.utc)-timedelta(hours=23):
            raise HTTPException(409,'Payment authorization needs manual reconciliation. No new authorization was attempted.')
        pricing = payment if payment.get('started_at') else (customer_quote or {})
        payment={'owner_subject':subject,'method_id':method['payment_method_id'],'customer_id':customer,'brand':method.get('brand'),
                 'last4':method.get('last4'),'amount':amount,'currency':'usd','status':'authorizing',
                 'started_at':payment.get('started_at') or utc_now_iso(),
                 'authorization_text':f'I authorize JOUFT to charge USD {amount / 100:.2f} to this selected card for this shipping label.',
                 'provider_amount':pricing.get('provider_amount'),
                 'provider_currency':pricing.get('provider_currency'),
                 'pricing_policy':pricing.get('pricing_policy'),
                 'confirmed_at':payment.get('confirmed_at') or utc_now_iso()}
        result['payment']=payment;persist(db,purchase_id,result)
        try:
            intent=_stripe(settings,'payment_intents',dict(amount=amount,currency='usd',customer=customer,
                payment_method=method['provider_token'],confirm='true',capture_method='manual',
                off_session='true',error_on_requires_action='true', **{'payment_method_types[]':'card',
                'metadata[jouft_label_purchase_id]':purchase_id}),key=metadata+':authorize')
        except PaymentMethodUnavailable:
            db.invalidate_payment_method(subject, method['payment_method_id'], 'Saved card unavailable at payment provider. Add another card.')
            raise
        if intent.get('status')!='requires_capture':
            raise HTTPException(409,'Card authorization needs review. No shipping label was purchased.')
        payment.update(intent_id=intent['id'],status='authorized');persist(db,purchase_id,result)
    if not result.get('provider_started'):
        intent=_stripe(settings,'payment_intents/'+quote(payment['intent_id'],safe=''))
        if intent.get('status')!='requires_capture':
            raise HTTPException(409,'Card authorization is no longer available. Contact support before purchasing a label.')
        result['provider_started']=True;persist(db,purchase_id,result)
        provider=buy(metadata)
        result.update(provider);result['payment']=payment
        persist(db,purchase_id,result)
    if result.get('status')=='label_created':
        return capture_payment(db,settings,purchase_id,result)
    return result


def capture_payment(db,settings,purchase_id,result):
    payment=result.get('payment') or {}
    if not payment.get('intent_id'):return result
    if payment.get('status')=='succeeded':
        record_payment(db,purchase_id,payment)
        return result
    path='payment_intents/'+quote(payment['intent_id'],safe='')
    intent=_stripe(settings,path)
    if intent.get('status')=='requires_capture':
        intent=_stripe(settings,path+'/capture',{},key='jouft:'+purchase_id+':capture')
    if intent.get('status')!='succeeded' or intent.get('amount_received')!=payment.get('amount') or intent.get('currency')!='usd':
        raise HTTPException(409,'Shipping payment needs reconciliation. No repeat purchase will be made.')
    payment.update(status='succeeded',paid_at=utc_now_iso());result['payment']=payment
    record_payment(db,purchase_id,payment)
    persist(db,purchase_id,result)
    return result


def refund_card(db,settings,purchase_id,result):
    payment=result.get('payment') or {}
    if payment.get('status')!='succeeded' or payment.get('refund_id'):return result
    refund=_stripe(settings,'refunds',{'payment_intent':payment['intent_id']},key='jouft:'+purchase_id+':refund')
    payment.update(refund_id=refund['id'],refund_status=refund.get('status'));result['payment']=payment
    record_payment(db,purchase_id,payment)
    persist(db,purchase_id,result)
    # A replacement may already have archived the original purchase.
    db.execute(f'UPDATE shipping_label_purchase_history SET result_json={db.param},updated_at={db.param} WHERE purchase_id={db.param}',(json.dumps(result),utc_now_iso(),purchase_id));db.commit()
    return result


def record_payment(db,purchase_id,payment):
    db.upsert_payment_transaction(transaction_id='shipping:'+purchase_id,
        owner_subject=payment['owner_subject'],purpose='shipping',amount=payment['amount'],currency='usd',
        status='refunded' if payment.get('refund_status')=='succeeded' else 'succeeded',
        stripe_customer_id=payment.get('customer_id'),stripe_payment_intent_id=payment['intent_id'],
        description='JOUFT shipping label',
        metadata={'label_purchase_id':purchase_id,'payment_method_id':payment.get('method_id'),
                  'authorization_text':payment.get('authorization_text'),'confirmed_at':payment.get('confirmed_at'),
                  'refund_id':payment.get('refund_id'),'refund_status':payment.get('refund_status'),
                  'provider_amount':payment.get('provider_amount'),'provider_currency':payment.get('provider_currency'),
                  'pricing_policy':payment.get('pricing_policy')})
