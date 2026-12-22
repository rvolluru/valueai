from datetime import datetime, timezone
"""Accepted-trade tracking checks; external delivery is captured, never sent."""
import httpx
import pytest

from app.auth import AuthPrincipal
from app.schemas import ShippingLabelCreateRequest
from test_shipping_purchase_flow import flow


@pytest.mark.parametrize('code,expected', [
    ('PRE_TRANSIT', 'label_created'),
    ('TRANSIT', 'shipped'),
    ('DELIVERED', 'delivered'),
    ('RETURNED', 'returned'),
    ('FAILURE', 'exception'),
])
def test_accepted_trade_tracking_notifies_both_participants_once(flow, monkeypatch, code, expected):
    m, db, settings, offer, purchases = flow
    principal = AuthPrincipal('clerk', 'sender', {})
    quote = m.get_shipping_quote('trade', principal, db, settings)
    created = m.create_shipping_labels(
        'trade', ShippingLabelCreateRequest(confirmed=True, payment_method_id="card", rate_id=quote.rate_id),
        principal, db, settings,
    )
    shipment_id = created['shipments'][0]['shipment_id']
    db.execute('UPDATE trade_shipments SET carrier=?, tracking_number=? WHERE shipment_id=?',
               ('shippo', 'SHIPPO_' + code, shipment_id))
    db.commit()
    baseline = {subject: len(db.list_user_notifications(subject)) for subject in ('sender', 'recipient')}
    pushes, emails, requests = [], [], []
    monkeypatch.setattr(m, '_send_expo_push_notification', lambda **kw: pushes.append(kw['notification']))
    monkeypatch.setattr(m, '_send_tracking_update_email_if_configured', lambda **kw: emails.append(kw) or 'captured_test')

    def respond(request):
        requests.append(request)
        assert request.url.path == '/tracks/shippo/SHIPPO_' + code
        return httpx.Response(200, json={
            'test': True, 'carrier': 'shippo', 'tracking_number': 'SHIPPO_' + code,
            'tracking_status': {'status': code, 'status_details': 'Test ' + code,
                                'status_date': datetime.now(timezone.utc).isoformat()},
            'tracking_history': [{'status': code}],
        })

    original_client = httpx.Client
    monkeypatch.setattr(m.httpx, 'Client', lambda **kw: original_client(transport=httpx.MockTransport(respond), **kw))
    settings.shipping_reminder_auto_track = True
    for _ in range(2):
        result = m.list_shipping_labels('trade', principal, db, settings)
        assert result['shipments'][0]['status'] == expected
        assert result['shipping_progress'][0]['tracking_status'] == code.lower()
    assert len(purchases) == 1
    expected_alerts = 0 if code == 'PRE_TRANSIT' else 2
    assert len(emails) == expected_alerts
    assert {p['owner_subject'] for p in pushes} == ({'sender', 'recipient'} if expected_alerts else set())
    assert len(pushes) == expected_alerts
    for subject in ('sender', 'recipient'):
        notifications = db.list_user_notifications(subject)
        assert len(notifications) == baseline[subject] + (1 if expected_alerts else 0)
        tracking = [n for n in notifications if n['type'] == 'shipping-tracking']
        assert len(tracking) == (1 if expected_alerts else 0)
        if not tracking: continue
        assert tracking[0]['entity_id'] == offer['offer_id']
    assert len(requests) == (1 if code == 'DELIVERED' else 2)


def test_background_poll_keeps_shipped_leg_until_delivery(flow, monkeypatch):
    m, db, settings, offer, purchases = flow
    principal = AuthPrincipal('clerk', 'sender', {})
    quote = m.get_shipping_quote('trade', principal, db, settings)
    created = m.create_shipping_labels(
        'trade', ShippingLabelCreateRequest(confirmed=True, payment_method_id="card", rate_id=quote.rate_id),
        principal, db, settings,
    )
    shipment_id = created['shipments'][0]['shipment_id']
    db.update_trade_shipment_tracking(shipment_id=shipment_id, status='shipped', tracking_status='transit')
    assert shipment_id in {s['shipment_id'] for s in db.list_shipments_pending_reminder()}
    monkeypatch.setattr(m, 'Database', lambda _: __import__('app.db', fromlist=['Database']).Database(db.url))
    monkeypatch.setattr(m, '_shippo_tracking_snapshot', lambda **kw: {
        'status': 'delivered', 'tracking_status': 'delivered',
        'tracking_status_updated_at': datetime.now(timezone.utc).isoformat(),
        'tracking_status_details': 'Delivered to recipient',
    })
    monkeypatch.setattr(m, '_send_expo_push_notification', lambda **kw: None)
    emails = []
    monkeypatch.setattr(m, '_send_tracking_update_email_if_configured', lambda **kw: emails.append(kw) or 'captured_test')
    monkeypatch.setattr(m, '_send_shipping_reminder_email_if_configured', lambda **kw: pytest.fail('Shipped items must not receive drop-off reminders'))
    settings.shipping_reminder_enabled = True
    settings.shipping_reminder_auto_track = True
    m._process_shipping_reminders_once(settings=settings)
    assert db.get_trade_shipment_by_id(shipment_id)['status'] == 'delivered'
    assert len(emails) == 2
    assert db.list_shipments_pending_reminder() == []
    m._process_shipping_reminders_once(settings=settings)
    assert len(emails) == 2


@pytest.mark.parametrize('status', ['shipped', 'out_for_delivery', 'returned', 'exception'])
def test_background_tracking_does_not_send_dropoff_reminders_after_handoff(flow, monkeypatch, status):
    m, db, settings, offer, purchases = flow
    principal = AuthPrincipal('clerk', 'sender', {})
    quote = m.get_shipping_quote('trade', principal, db, settings)
    created = m.create_shipping_labels('trade', ShippingLabelCreateRequest(confirmed=True, payment_method_id="card", rate_id=quote.rate_id), principal, db, settings)
    db.update_trade_shipment_tracking(shipment_id=created['shipments'][0]['shipment_id'], status=status, tracking_status=status)
    monkeypatch.setattr(m, 'Database', lambda _: __import__('app.db', fromlist=['Database']).Database(db.url))
    monkeypatch.setattr(m, '_send_shipping_reminder_email_if_configured', lambda **kw: pytest.fail('Unexpected drop-off reminder'))
    settings.shipping_reminder_enabled = True
    settings.shipping_reminder_auto_track = False
    m._process_shipping_reminders_once(settings=settings)
