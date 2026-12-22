import pytest
from fastapi import HTTPException
from app.shipping_pricing import customer_shipping_price


@pytest.mark.parametrize('cost,expected', [
    ('2','6.00'),('3','6.00'),('4.49','6.00'),('4.499','6.00'),
    ('4.50','6.00'),('4.51','6.00'),('6','8.00'),('8','10.00'),
    ('11.93','15.00'),('13.25','17.00'),('6.799','8.00'),('6.80','9.00'),
])
def test_confirmed_threshold_and_nearest_dollar_rounding(cost,expected):
    assert customer_shipping_price(cost,'USD') == expected


@pytest.mark.parametrize('cost,currency', [
    (None,'USD'),('','USD'),('NaN','USD'),('Infinity','USD'),
    ('-1','USD'),('0','USD'),('3','EUR'),('3',''),
])
def test_invalid_or_non_usd_rates_cannot_create_customer_quotes(cost,currency):
    with pytest.raises(HTTPException):customer_shipping_price(cost,currency)
