from datetime import datetime,timedelta,timezone
from app.shipping_lifecycle import lifecycle


def test_exact_thirty_day_boundary_and_weekend_deadline():
    purchased=datetime(2026,11,27,12,tzinfo=timezone.utc) # Friday
    purchase={'purchase_id':'p','status':'purchased','result':{'purchased_at':purchased.isoformat()},'created_at':purchased.isoformat()}
    assert lifecycle(purchase,{},purchased+timedelta(days=30)-timedelta(seconds=1))['label_refresh_available'] is False
    state=lifecycle(purchase,{},purchased+timedelta(days=30))
    assert state['label_refresh_available'] is True
    assert state['ship_by']=='2026-12-04'
    for tracking in ['TRANSIT','DELIVERED','RETURNED','OUT_FOR_DELIVERY']:
        assert not lifecycle(purchase,{'tracking_status':tracking},purchased+timedelta(days=31))['label_refresh_available']
    assert not lifecycle(purchase,{'status':'shipped'},purchased+timedelta(days=31))['label_refresh_available']


def test_unknown_legacy_purchase_date_does_not_invent_expiry():
    assert lifecycle(None,{})['label_refresh_available'] is False
    assert lifecycle({'purchase_id':'p','status':'purchased','result':{},'created_at':'invalid'}, {})['label_refresh_available'] is False
