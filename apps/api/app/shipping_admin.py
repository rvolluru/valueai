"""Admin recovery and refund requests for durable shipping purchases."""
import json
from urllib.parse import quote
import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from .db import utc_now_iso
from .label_purchases import reconcile_result
from .shippo_purchase_recovery import recover


class RecoveryRequest(BaseModel):
    transaction_id: str | None = None
    confirmed: bool = False


def get_purchase(db, purchase_id):
    row = db.fetchone(f'SELECT purchase_id,offer_id,owner_subject,rate_id,status,result_json,created_at,updated_at FROM shipping_label_purchases WHERE purchase_id={db.param}', (purchase_id,))
    db.commit()
    if not row:
        row = db.fetchone(f'SELECT purchase_id,offer_id,owner_subject,rate_id,status,result_json,created_at,updated_at FROM shipping_label_purchase_history WHERE purchase_id={db.param}', (purchase_id,))
        db.commit()
    if not row:
        raise HTTPException(404, 'Shipping purchase not found')
    keys = ['purchase_id','offer_id','owner_subject','rate_id','status','result','created_at','updated_at']
    result = dict(zip(keys,row));result['result'] = json.loads(result['result'])
    return result


def refund_purchase(db, settings, purchase_id, actor):
    with db.analysis_execution_lock('shipping-refund:' + purchase_id) as acquired:
        if not acquired:
            raise HTTPException(409, 'Refund request is already processing')
        purchase = get_purchase(db, purchase_id);result = purchase['result']
        if result.get('refund'):
            # Intent is durable before POST; an unknown result is never reposted automatically.
            if str(result['refund'].get('status') or '').upper()=='SUCCESS':
                from .shipping_payments import refund_card
                return refund_card(db,settings,purchase_id,result)
            return result
        tid = result.get('transaction_id')
        if not tid or purchase['status'] != 'purchased':
            raise HTTPException(409, 'Reconcile this purchase before requesting a refund')
        for shipment in db.list_shipments_for_offer(purchase['offer_id']):
            if shipment.get('from_subject') == purchase['owner_subject'] and (
                str(shipment.get('status') or '').lower() in {'shipped','delivered'} or
                str(shipment.get('tracking_status') or '').upper() in {'TRANSIT','DELIVERED','RETURNED','IN_TRANSIT','OUT_FOR_DELIVERY'}):
                raise HTTPException(409, 'A shipped label cannot be automatically refunded')
        db.commit()
        headers = {'Authorization': 'ShippoToken ' + settings.shippo_api_key}
        base = settings.shippo_api_base_url.rstrip('/')
        with httpx.Client(timeout=20) as client:
            tx_response = client.get(base + '/transactions/' + quote(tid, safe='') + '/', headers=headers)
            tx_response.raise_for_status();tx = tx_response.json()
            if tx.get('metadata') != 'jouft:' + purchase_id:
                raise HTTPException(409, 'Provider transaction identity does not match')
            if str(tx.get('tracking_status') or '').upper() not in {'UNKNOWN','PRE_TRANSIT'}:
                raise HTTPException(409, 'Confirm unused label with Shippo; automatic refund requires a pre-transit tracking state')
            result['refund'] = {'status':'requesting','requested_by':actor,'requested_at':utc_now_iso()}
            reconcile_result(db,purchase_id,result)
            try:
                response = client.post(base + '/refunds/',headers=headers,json={'transaction':tid,'async':False})
                response.raise_for_status();refund=response.json()
                result['refund'].update(status=refund.get('status') or 'PENDING',refund_id=refund.get('object_id'))
            except Exception:
                result['refund']['status']='uncertain'
            reconcile_result(db,purchase_id,result)
        if str(result.get('refund',{}).get('status') or '').upper()=='SUCCESS':
            from .shipping_payments import refund_card
            result=refund_card(db,settings,purchase_id,result)
        return result


def router_for(get_db, get_settings, require_admin):
    router = APIRouter()

    @router.get('/v1/admin/shipping-rates')
    def rates(offer_id: str | None = None, principal=Depends(require_admin), db=Depends(get_db)):
        query = 'SELECT log_id,offer_id,owner_subject,listing_id,created_at,status,selected_rate_id,selection_reason,response_json FROM shipping_rate_logs'
        rows = db.fetchall(query + (f' WHERE offer_id={db.param}' if offer_id else '') + ' ORDER BY created_at DESC LIMIT 100', (offer_id,) if offer_id else ())
        db.commit()
        keys = ['log_id','offer_id','owner_subject','listing_id','created_at','status','selected_rate_id','selection_reason','response']
        items = []
        for row in rows:
            item = dict(zip(keys, row)); item['response'] = json.loads(item['response']); items.append(item)
        return {'items': items}

    @router.get('/v1/admin/shipping-purchases')
    def listing(principal=Depends(require_admin), db=Depends(get_db)):
        rows=db.fetchall('SELECT purchase_id FROM (SELECT purchase_id,updated_at FROM shipping_label_purchases UNION ALL SELECT purchase_id,updated_at FROM shipping_label_purchase_history) purchases ORDER BY updated_at DESC LIMIT 200');db.commit()
        items=[]
        for row in rows:
            p=get_purchase(db,row[0]);p['shipments']=db.list_shipments_for_offer(p['offer_id']);p['offer_status']=(db.get_trade_offer_by_id(p['offer_id']) or {}).get('status');items.append(p)
        db.commit()
        return {'items':items}

    @router.post('/v1/admin/shipping-purchases/{purchase_id}/reconcile')
    def reconcile(purchase_id: str,payload: RecoveryRequest,principal=Depends(require_admin),db=Depends(get_db),settings=Depends(get_settings)):
        with db.analysis_execution_lock('admin-label-reconcile:' + purchase_id) as acquired:
            if not acquired:raise HTTPException(409,'Reconciliation in progress')
            p=get_purchase(db,purchase_id)
            if p['result'].get('refund'):raise HTTPException(409,'Refund request exists; inspect its status first')
            try:result=recover(settings,'jouft:'+purchase_id,p['result'],payload.transaction_id)
            except Exception:raise HTTPException(409,'Provider transaction could not be verified')
            if not result:raise HTTPException(409,'No matching transaction found; purchase remains blocked')
            from .shipping_payments import capture_payment
            result=capture_payment(db,settings,purchase_id,result)
            result['reconciled_by']=principal.subject;result['reconciled_at']=utc_now_iso()
            reconcile_result(db,purchase_id,result)
            return get_purchase(db,purchase_id)

    @router.post('/v1/admin/shipping-purchases/{purchase_id}/refund')
    def refund(purchase_id: str,payload: RecoveryRequest,principal=Depends(require_admin),db=Depends(get_db),settings=Depends(get_settings)):
        if not payload.confirmed:raise HTTPException(400,'Confirm the unused-label refund request')
        return refund_purchase(db,settings,purchase_id,principal.subject)

    @router.post('/v1/admin/shipping-purchases/{purchase_id}/refund-status')
    def refund_status(purchase_id: str,principal=Depends(require_admin),db=Depends(get_db),settings=Depends(get_settings)):
        p=get_purchase(db,purchase_id);result=p['result'];refund=result.get('refund') or {};rid=refund.get('refund_id')
        if not rid:raise HTTPException(409,'Refund outcome needs manual reconciliation with Shippo')
        with httpx.Client(timeout=20) as client:
            response=client.get(settings.shippo_api_base_url.rstrip('/')+'/refunds/'+quote(rid,safe='')+'/',headers={'Authorization':'ShippoToken '+settings.shippo_api_key})
            response.raise_for_status();refund['status']=response.json().get('status') or 'UNKNOWN'
        result['refund']=refund;reconcile_result(db,purchase_id,result)
        if str(refund.get('status') or '').upper()=='SUCCESS':
            from .shipping_payments import refund_card
            result=refund_card(db,settings,purchase_id,result)
        return result
    return router
