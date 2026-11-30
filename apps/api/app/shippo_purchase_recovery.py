"""Read-only reconciliation; no new transaction is issued during recovery."""
import httpx


def transaction_result(tx, previous=None):
    previous = previous or {}
    url = tx.get('label_url') or tx.get('label_url_pdf') or ''
    return {**previous, 'transaction_id': tx.get('object_id') or '',
            'status': 'label_created' if tx.get('status') == 'SUCCESS' and url else 'awaiting_label_url',
            'label_url': url, 'tracking_number': tx.get('tracking_number') or '',
            'carrier': previous.get('carrier') or 'USPS',
            'service_level': previous.get('service_level') or 'Shipping'}


def recover(settings, metadata, previous, transaction_id=None):
    headers = {'Authorization': 'ShippoToken ' + settings.shippo_api_key}
    base = settings.shippo_api_base_url.rstrip('/')
    with httpx.Client(timeout=20) as client:
        tid = transaction_id or previous.get('transaction_id')
        if tid:
            from urllib.parse import quote
            response = client.get(base + '/transactions/' + quote(tid, safe='') + '/', headers=headers)
            response.raise_for_status()
            tx = response.json()
            if tx.get('metadata') != metadata:
                raise ValueError('Shippo transaction does not belong to this purchase')
            return transaction_result(tx, previous)
        # A timed-out POST may have succeeded without returning its object_id.
        # Search bounded pages by our unique metadata; absence is not permission to POST again.
        for page in range(1, 11):
            response = client.get(base + '/transactions/', params={'results': 100, 'page': page}, headers=headers)
            response.raise_for_status()
            data = response.json()
            matches = [tx for tx in data.get('results', []) if tx.get('metadata') == metadata]
            if len(matches) > 1:
                raise ValueError('Multiple provider transactions need administrator review')
            if matches:
                return transaction_result(matches[0], previous)
            if not data.get('next'):
                break
    return None
