"""Durable, fail-closed label purchases: one charge attempt per outbound trade leg."""
import json
import uuid
from datetime import datetime, timezone, timedelta
from fastapi import HTTPException
from .db import utc_now_iso


def purchase_once(db, *, offer_id, subject, rate_id, buy, reconcile=None):
    with db.analysis_execution_lock(f'label-purchase:{offer_id}:{subject}') as acquired:
        if not acquired:
            raise HTTPException(409, 'A label purchase is already in progress. Refresh its status.')
        row = db.fetchone(f'SELECT purchase_id,status,result_json FROM shipping_label_purchases WHERE offer_id={db.param} AND owner_subject={db.param}', (offer_id, subject))
        db.commit()
        if row:
            if json.loads(row[2]).get('refund'):
                raise HTTPException(409, 'This label has a refund request. Contact support before using it.')
            if row[1] == 'purchased':
                return json.loads(row[2])
            if reconcile:
                recovered = reconcile('jouft:' + row[0], json.loads(row[2]))
                if recovered and recovered.get('status') == 'label_created':
                    return reconcile_result(db, row[0], recovered)
            raise HTTPException(409, 'This label purchase needs reconciliation before another purchase. No new charge was attempted.')
        purchase_id = str(uuid.uuid4())
        now = utc_now_iso()
        db.execute(f'INSERT INTO shipping_label_purchases (purchase_id,offer_id,owner_subject,rate_id,status,result_json,created_at,updated_at) VALUES ({",".join([db.param]*8)})',
                   (purchase_id, offer_id, subject, rate_id, 'purchasing', '{}', now, now))
        db.commit()  # Must survive a crash or timeout after the provider accepts payment.
        try:
            result = buy('jouft:' + purchase_id)
        except Exception as error:
            from .shipping_payments import PaymentRejected
            current = db.fetchone(f'SELECT result_json FROM shipping_label_purchases WHERE purchase_id={db.param}', (purchase_id,))
            db.commit()
            if isinstance(error, PaymentRejected) and not json.loads(current[0] if current else '{}').get('provider_started'):
                db.execute(f'UPDATE shipping_label_purchases SET status={db.param} WHERE purchase_id={db.param}', ('payment_rejected',purchase_id))
                db.execute(f'INSERT INTO shipping_label_purchase_history SELECT * FROM shipping_label_purchases WHERE purchase_id={db.param}',(purchase_id,))
                db.execute(f'DELETE FROM shipping_label_purchases WHERE purchase_id={db.param}',(purchase_id,));db.commit()
                raise
            db.execute(f'UPDATE shipping_label_purchases SET status={db.param},updated_at={db.param} WHERE purchase_id={db.param}', ('uncertain', utc_now_iso(), purchase_id))
            db.commit()
            raise HTTPException(409, 'Shippo purchase outcome is uncertain. Refresh or contact support; do not purchase again.')
        state = 'purchased' if result.get('status') == 'label_created' else 'uncertain'
        db.execute(f'UPDATE shipping_label_purchases SET status={db.param},result_json={db.param},updated_at={db.param} WHERE purchase_id={db.param}',
                   (state, json.dumps(result), utc_now_iso(), purchase_id))
        db.commit()
        if state != 'purchased':
            raise HTTPException(409, 'Label purchase needs reconciliation. No automatic repeat purchase will be made.')
        return result


def save_quote(db, *, offer_id, subject, rate_id, snapshot):
    expires = (datetime.now(timezone.utc) + timedelta(minutes=15)).isoformat()
    db.execute(f'INSERT INTO shipping_label_quotes (rate_id,offer_id,owner_subject,snapshot_json,expires_at) VALUES ({",".join([db.param]*5)}) ON CONFLICT (rate_id) DO UPDATE SET snapshot_json=excluded.snapshot_json,expires_at=excluded.expires_at',
               (rate_id, offer_id, subject, json.dumps(snapshot, sort_keys=True), expires))
    db.commit()
    return expires


def require_quote(db, *, offer_id, subject, rate_id, snapshot):
    row = db.fetchone(f'SELECT snapshot_json,expires_at FROM shipping_label_quotes WHERE rate_id={db.param} AND offer_id={db.param} AND owner_subject={db.param}', (rate_id, offer_id, subject))
    db.commit()
    if not row or datetime.fromisoformat(row[1]) <= datetime.now(timezone.utc) or any(json.loads(row[0]).get(k) != v for k, v in snapshot.items()):
        raise HTTPException(409, 'Shipping quote expired or addresses/package changed. Review a fresh quote before purchasing.')
    return json.loads(row[0])


def reconcile_result(db, purchase_id, result):
    state = 'purchased' if result.get('status') == 'label_created' else 'uncertain'
    db.execute(f'UPDATE shipping_label_purchases SET status={db.param},result_json={db.param},updated_at={db.param} WHERE purchase_id={db.param}',
               (state, json.dumps(result), utc_now_iso(), purchase_id))
    db.execute(f'UPDATE shipping_label_purchase_history SET status={db.param},result_json={db.param},updated_at={db.param} WHERE purchase_id={db.param}',
               (state, json.dumps(result), utc_now_iso(), purchase_id))
    db.commit()
    return result
