"""Customer shipping prices, separate from the carrier's selected rate."""
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from fastapi import HTTPException

PRICING_POLICY = 'carrier-cost-below-4.50-six-otherwise-25pct-whole-dollar-v2'


def usd_amount(value):
    try:
        amount = Decimal(str(value))
        if not amount.is_finite() or amount <= 0:
            raise ValueError()
        return amount
    except (InvalidOperation, ValueError, TypeError):
        raise HTTPException(400, 'A valid positive carrier shipping cost is required. Request a fresh quote.')


def customer_shipping_price(carrier_amount, currency):
    if str(currency or '').upper() != 'USD':
        raise HTTPException(400, 'Shipping quotes must be in USD. Request a fresh quote.')
    cost = usd_amount(carrier_amount)
    amount = Decimal('6.00') if cost < Decimal('4.50') else cost * Decimal('1.25')
    return format(amount.quantize(Decimal('1'), rounding=ROUND_HALF_UP), '.2f')


def quoted_payment_cents(quote):
    if not quote or str(quote.get('currency') or '').upper() != 'USD':
        raise HTTPException(409, 'Review a fresh USD shipping quote before paying.')
    return int((usd_amount(quote.get('amount')) * 100).quantize(Decimal('1'), rounding=ROUND_HALF_UP))
