"""Persistent rate-shopping evidence; no addresses, auth headers or contact fields."""
import json
import uuid
from .db import utc_now_iso


def redact_contacts(value):
    if isinstance(value, dict):
        return {k: redact_contacts(v) for k, v in value.items()
                if k not in {'object_owner', 'address_from', 'address_to', 'email', 'phone', 'street1', 'street2', 'zip'}}
    if isinstance(value, list):
        return [redact_contacts(v) for v in value]
    return value


def save_rate_log(db, *, offer_id, subject, listing_id, quote):
    response = quote.get('_rates_response')
    db.execute(f'INSERT INTO shipping_rate_logs (log_id,offer_id,owner_subject,listing_id,created_at,status,selected_rate_id,selection_reason,response_json) VALUES ({",".join([db.param]*9)})',
        (str(uuid.uuid4()), offer_id, subject, listing_id, utc_now_iso(), quote.get('status') or 'unknown', quote.get('rate_id'),
         'Cheapest USPS rate; cheapest available rate if USPS is unavailable.', json.dumps(redact_contacts(response or {'rates': [], 'status': quote.get('status')}))))
    db.commit()
