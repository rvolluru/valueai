"""Purchase-age policy and explicit, durable expired-label replacement."""
import json
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException


def lifecycle(purchase, shipment, now=None):
    result = {'label_purchase_id': None, 'label_purchased_at': None, 'label_refresh_available': False}
    if not purchase:
        return result
    result['label_purchase_id'] = purchase['purchase_id']
    purchased_at = purchase['result'].get('purchased_at') or purchase['created_at']
    try:
        purchased = datetime.fromisoformat(purchased_at.replace('Z','+00:00'))
        if purchased.tzinfo is None: purchased = purchased.replace(tzinfo=timezone.utc)
    except (TypeError, ValueError, AttributeError):
        return result
    result['label_purchased_at'] = purchased.isoformat()
    result['label_refresh_after'] = (purchased + timedelta(days=30)).isoformat()
    due = purchased
    remaining = 5
    while remaining:
        due += timedelta(days=1)
        if due.weekday() < 5: remaining -= 1
    result['ship_by'] = due.date().isoformat()
    used = str(shipment.get('status') or '').lower() in {'shipped','delivered'} or str(shipment.get('tracking_status') or '').upper() in {'TRANSIT','IN_TRANSIT','DELIVERED','RETURNED','OUT_FOR_DELIVERY'}
    result['label_refresh_available'] = purchase['status'] == 'purchased' and not used and (now or datetime.now(timezone.utc)) >= purchased + timedelta(days=30)
    return result


def shipment_lifecycle(db, shipment):
    row = db.fetchone(f'SELECT purchase_id,status,result_json,created_at FROM shipping_label_purchases WHERE offer_id={db.param} AND owner_subject={db.param}', (shipment.get('offer_id'),shipment.get('from_subject')))
    db.commit()
    purchase = dict(zip(['purchase_id','status','result','created_at'],row)) if row else None
    if purchase: purchase['result'] = json.loads(purchase['result'])
    return lifecycle(purchase,shipment)


def prepare_replacement(db, settings, offer_id, subject, expected_purchase_id):
    from .shipping_admin import get_purchase, refund_purchase
    row = db.fetchone(f'SELECT purchase_id FROM shipping_label_purchases WHERE offer_id={db.param} AND owner_subject={db.param}', (offer_id,subject));db.commit()
    if not expected_purchase_id:
        raise HTTPException(400,'Original purchase ID is required to refresh a label')
    if not row or row[0] != expected_purchase_id:
        # A retried refresh can only continue a previously archived replacement, never replace its new label.
        archived = db.fetchone(f'SELECT purchase_id FROM shipping_label_purchase_history WHERE purchase_id={db.param} AND offer_id={db.param} AND owner_subject={db.param}', (expected_purchase_id,offer_id,subject));db.commit()
        if not archived: raise HTTPException(409,'Label changed. Reload shipping labels before refreshing.')
        return
    purchase = get_purchase(db,expected_purchase_id)
    shipments = [s for s in db.list_shipments_for_offer(offer_id) if s.get('from_subject')==subject]
    if len(shipments)!=1 or not lifecycle(purchase,shipments[0])['label_refresh_available']:
        raise HTTPException(409,'Only unused labels purchased at least 30 days ago can be refreshed')
    # Provider tracking must independently confirm unused; refund intent is durable before replacement.
    result = refund_purchase(db,settings,expected_purchase_id,subject)
    if str(result.get('refund',{}).get('status') or '').upper() not in {'QUEUED','PENDING','SUCCESS'}:
        raise HTTPException(409,'Old-label refund needs admin review before replacement. No new label was purchased.')
    purchase = get_purchase(db,expected_purchase_id)
    db.execute(f'INSERT INTO shipping_label_purchase_history SELECT * FROM shipping_label_purchases WHERE purchase_id={db.param}', (expected_purchase_id,))
    db.execute(f'DELETE FROM shipping_label_purchases WHERE purchase_id={db.param}', (expected_purchase_id,))
    # Clear the saved label in the same transaction as archiving its purchase.
    db.execute(f"UPDATE trade_shipments SET label_url=NULL,tracking_number=NULL,status='awaiting_label_url' WHERE shipment_id={db.param}", (shipments[0]['shipment_id'],))
    db.commit()
