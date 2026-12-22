"""Read-only card charge history, scoped to the authenticated user's Stripe customer."""
from datetime import datetime, timezone
import httpx
from fastapi import HTTPException


# Display only reviewed customer-facing explanations, never raw provider messages,
# fraud/risk signals, bank identifiers, or arbitrary embedded pricing text.
FAILURE_DETAILS = {
    'insufficient_funds': ('Insufficient funds.', 'Use another payment method or contact your bank.'),
    'expired_card': ('This card has expired.', 'Add an updated card in Payment methods.'),
    'incorrect_cvc': ('The card security code could not be verified.', 'Add the card again with the correct security code.'),
    'invalid_cvc': ('The card security code could not be verified.', 'Add the card again with the correct security code.'),
    'incorrect_zip': ('The billing postal code could not be verified.', 'Update the billing details for your card.'),
    'incorrect_address': ('The billing address could not be verified.', 'Update the billing details for your card.'),
    'incorrect_number': ('The card number could not be verified.', 'Add the card again with the correct details.'),
    'invalid_number': ('The card number could not be verified.', 'Add the card again with the correct details.'),
    'authentication_required': ('Your bank requires additional verification.', 'Try again with verification or use another card.'),
    'authentication_not_handled': ('Your bank requires additional verification.', 'Try again with verification or use another card.'),
    'card_not_supported': ('This card does not support this payment.', 'Use another card or contact your bank.'),
    'currency_not_supported': ('This card does not support the payment currency.', 'Use another card or contact your bank.'),
    'card_velocity_exceeded': ('A card spending or transaction limit was reached.', 'Contact your bank or use another card.'),
    'processing_error': ('The payment could not be processed.', 'Try again later or use another card.'),
    'issuer_not_available': ('Your bank was temporarily unavailable.', 'Try again later or use another card.'),
    'duplicate_transaction': ('A similar payment was recently submitted.', 'Check your transaction history before trying again.'),
}
GENERIC_DECLINE = ('Your card was declined.', 'Contact your bank or use another payment method.')


def failure_details(charge):
    if charge.get('status') != 'failed' or charge.get('paid'):
        return None, None
    outcome = charge.get('outcome') if isinstance(charge.get('outcome'), dict) else {}
    codes = [code for code in (outcome.get('reason'), charge.get('failure_code')) if isinstance(code, str)]
    sensitive = {'fraudulent','lost_card','stolen_card','merchant_blacklist','highest_risk_level','blocked'}
    if outcome.get('type') == 'blocked' or any(code in sensitive for code in codes):
        return GENERIC_DECLINE
    for code in codes:
        if code in FAILURE_DETAILS:
            return FAILURE_DETAILS[code]
    if any(code in {'card_declined','generic_decline','do_not_honor','call_issuer'} for code in codes):
        return GENERIC_DECLINE
    return ('The payment could not be completed. No specific reason was provided.',
            'Contact your bank or try another payment method.')


def card_transactions(db, settings, subject, starting_after=None):
    customer = db.get_stripe_customer_id(subject)
    if not customer:
        return {'items': [], 'has_more': False, 'next_cursor': None}
    key = (settings.stripe_secret_key or '').strip()
    if not key:
        raise HTTPException(503, 'Transaction history is temporarily unavailable.')
    params = {'customer': customer, 'limit': 50}
    if starting_after:
        params['starting_after'] = starting_after
    try:
        with httpx.Client(timeout=15) as client:
            response = client.get('https://api.stripe.com/v1/charges', params=params, auth=(key, ''))
            if response.status_code >= 400:
                raise HTTPException(502, 'Transaction history could not be loaded. Please try again.')
            data = response.json()
    except httpx.HTTPError as error:
        raise HTTPException(502, 'Transaction history could not be loaded. Please try again.') from error
    charges = data.get('data') or []
    items = []
    for charge in charges:
        # Never expose another customer, even if an upstream response is unexpected.
        if charge.get('customer') != customer:
            continue
        card = (charge.get('payment_method_details') or {}).get('card')
        if not card:
            continue
        refunded = int(charge.get('amount_refunded') or 0)
        status = ('refunded' if charge.get('refunded') else 'partially_refunded' if refunded else
                  'authorized' if charge.get('paid') and not charge.get('captured') else
                  'succeeded' if charge.get('paid') else charge.get('status') or 'pending')
        receipt = charge.get('receipt_url') or ''
        failure_reason, failure_action = failure_details(charge)
        items.append({'transaction_id': charge['id'],
                      'created_at': datetime.fromtimestamp(charge['created'], timezone.utc).isoformat(),
                      'amount': charge['amount'], 'currency': charge['currency'],
                      'status': status, 'refunded_amount': refunded,
                      'failure_reason': failure_reason, 'failure_action': failure_action,
                      'description': charge.get('description') or 'Card payment',
                      'card_brand': card.get('brand'), 'card_last4': card.get('last4'),
                      'receipt_url': receipt if receipt.startswith('https://') else None,
                      'test_mode': not charge.get('livemode', False)})
    return {'items': items, 'has_more': bool(data.get('has_more')),
            'next_cursor': charges[-1]['id'] if charges and data.get('has_more') else None}
