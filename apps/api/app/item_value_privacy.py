"""Fail-closed item-valuation privacy at the HTTP response boundary."""
import json
import re
from .access_request_choices import TYPICAL_TRADE_VALUE_RANGES

# Payment amounts are not item valuations. These endpoints may expose actual fees,
# subscriptions, refunds and receipts, but never nested listing valuations.
FINANCIAL_PATHS = ('/v1/me/transactions', '/v1/me/payment', '/v1/me/subscription',
    '/v1/me/billing', '/v1/stripe/', '/v1/trial', '/v1/invitations')
ITEM_CONTEXT = re.compile(r"\b(?:estimated[ _-]+(?:trade[ _-]+)?value|retail(?:[ _-]+(?:price|value))?|resale(?:[ _-]+(?:price|value))?|valuation|MSRP|market[ _-]+value|original[ _-]+price|price|worth|valued[ _-]+at)\s*[\"']?\s*(?:is|was|of|:|=)?\s*[\"']?\s*(?:[$€£]|USD\s*)?\s*\d[\d,]*(?:\.\d+)?",re.I)
VALUE_CLAUSE = re.compile(r"\b(?:estimated (?:trade )?value|retail price|resale price|market value|MSRP|valued at)\b[^.!?\n]*",re.I)
MONEY = re.compile(r'(?:[$€£]\s*\d[\d,]*(?:\.\d+)?|\b(?:USD|EUR|GBP)\s*\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s*(?:dollars|USD|EUR|GBP)\b)', re.I)
PRIVATE = {'estimatedvalue','valuation','valuations','pricing','pricingevidence','price','prices','retail','resale',
    'retailreference','retailprice','resalemarketvalue','estimatedprice','pricerange','rangehigh','rangelow',
    'comparables','comps','adminaireview','adminauthrisk','adminflags','valuegap','valuedifference',
    'prompt','systemprompt','raw','rawresponse','rawoutput','rawtext','responsetext','sourcehtml','valueband','valuationconfidence','marketvalue','msrp','originalprice','purchaseprice'}


PUBLIC_LISTING_FIELDS = set("listing_id id owner_subject owner_name owner ownerSubject title mode category subcategory brand condition size size_details sizeDetails city image images listed_images listedImages generated_images generatedImages description wants tags source_item_id sourceItemId status created_at updated_at analysis match_count matchCount matches conversation_current match_source_listing_id match_source_title item_review_required".split())
PUBLIC_ANALYSIS_FIELDS = set("item_id category item_size brand condition user_condition subcategory title description requested_photos warnings uploaded_images generated_assets item_profile debug status job_id analysis_job item_review_required".split())
PUBLIC_PROFILE_FIELDS = set("model_identification listing_description visual_signatures candidate_brand expected_auth_docs receipt_present shipping_profile subcategory visual_condition_assessment category material materials color colors item_title gender size size_system".split())


def item_value_text(value):
    return VALUE_CLAUSE.sub('[item value hidden]',MONEY.sub('[item value hidden]', ITEM_CONTEXT.sub('[item value hidden]',str(value))))


def private_field(normalized, financial=False):
    if normalized in PRIVATE or ('value' in normalized and normalized != 'value') or normalized in {'valuelow','valuehigh','minvalue','maxvalue','valuemin','valuemax'}:
        return True
    return any(word in normalized for word in ('valuation','estimatedvalue','estimatedprice','resalemarketvalue','valuegap','valuedifference')) or (not financial and any(word in normalized for word in ('price','pricing','retail','resale','msrp','valuetolerance')))


def private_listing_input(payload, principal, db, previous=None):
    """Never trust an ordinary client's echoed or missing valuation when saving."""
    from .auth import principal_has_admin_role
    if principal.auth_type not in {'clerk','admin_impersonation'} or (principal.auth_type=='clerk' and principal_has_admin_role(principal)):
        return
    previous=previous or {}
    saved=None
    if payload.source_item_id:
        row=db.fetchone(f"SELECT a.response_json FROM analyses a JOIN analysis_value_owners o ON o.analysis_id=a.analysis_id WHERE a.item_id={db.param} AND o.owner_subject={db.param} ORDER BY a.created_at DESC LIMIT 1",(payload.source_item_id,principal.subject))
        if row:saved=json.loads(row[0])
        db.commit()
    original=saved or previous.get('analysis') or {}
    def merge(old,new):
        result=dict(old) if isinstance(old,dict) else {}
        for key,value in (new or {}).items():
            normalized=re.sub('[^a-z0-9]','',key.lower())
            if private_field(normalized):continue
            result[key]=merge(result.get(key),value) if isinstance(value,dict) else value
        return result
    payload.analysis=merge(original,payload.analysis)
    payload.estimated_value=float((saved.get('valuation') or {}).get('estimated_value') or 0) if saved else float(previous.get('estimated_value') or 0)
    if not saved:payload.source_item_id=previous.get('source_item_id')


def redact_item_values(value, financial=False):
    if isinstance(value, list):
        return [redact_item_values(item, financial) for item in value]
    if isinstance(value, dict):
        # A listing nested inside a payment response still has private values.
        listing = ('listing_id' in value or 'id' in value) and any(k in value for k in ('brand','category','estimated_value','estimatedValue'))
        analysis = 'item_id' in value and any(k in value for k in ('valuation','item_profile'))
        result = {}
        if 'estimated_value' in value and ('listing_id' in value or 'title' in value):
            result['item_review_required'] = (float(value.get('estimated_value') or 0) <= 0 and str(value.get('status') or 'review').lower() not in {'analyzing','analysisfailed'}) or (value.get('pricing_review') or (value.get('analysis') or {}).get('pricing_review') or {}).get('status') == 'pending'
        for key, item in value.items():
            if listing and key not in PUBLIC_LISTING_FIELDS:continue
            if analysis and key not in PUBLIC_ANALYSIS_FIELDS:continue
            if key == 'analysis' and isinstance(item,dict):item={k:v for k,v in item.items() if k in PUBLIC_ANALYSIS_FIELDS}
            if key == 'item_profile' and isinstance(item,dict):item={k:v for k,v in item.items() if k in PUBLIC_PROFILE_FIELDS}
            normalized = re.sub('[^a-z0-9]', '', key.lower())
            if normalized == 'debug':
                if isinstance(item,dict):
                    safe_debug={k: item[k] for k in ('analysis_job','pipeline_components','photo_coverage') if k in item}
                    if safe_debug:result[key]=redact_item_values(safe_debug)
                continue
            if private_field(normalized, financial and not listing):
                continue
            result[key] = redact_item_values(item, financial and not listing)
        return result
    if isinstance(value, str) and not financial:
        if value.lstrip().startswith(('{','[')):
            try:return json.dumps(redact_item_values(json.loads(value)),ensure_ascii=False)
            except ValueError:pass
        return item_value_text(value)
    if isinstance(value,str) and financial:
        return ITEM_CONTEXT.sub('[item value hidden]',value)
    return value


class ItemValuePrivacyMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http' or not scope.get('path','').startswith('/v1/'):
            return await self.app(scope, receive, send)
        start = None
        chunks = []
        async def filtered(message):
            nonlocal start
            if message['type'] == 'http.response.start':
                headers = dict(message.get('headers', []))
                if b'application/json' not in headers.get(b'content-type', b''):
                    return await send(message)
                start = message
                return
            if message['type'] != 'http.response.body' or start is None:
                return await send(message)
            chunks.append(message.get('body', b''))
            if message.get('more_body'):
                return
            body = b''.join(chunks)
            from .auth import principal_has_admin_role
            principal = scope.get('jouft_principal')
            admin = principal is not None and principal.auth_type == 'clerk' and principal_has_admin_role(principal)
            if not admin:
                path = scope['path']
                financial = path.startswith(FINANCIAL_PATHS) or '/shipping-' in path
                try:
                    payload = json.loads(body)
                    safe = redact_item_values(payload, financial)
                    # Only exact, static signup choices may contain money here.
                    # The endpoint and every nested listing remain fully redacted.
                    if (path == '/v1/access-request-options' and scope.get('method') == 'GET'
                            and start['status'] == 200 and isinstance(payload, dict)
                            and payload.get('typical_values') == list(TYPICAL_TRADE_VALUE_RANGES)):
                        safe['typical_values'] = list(TYPICAL_TRADE_VALUE_RANGES)
                    body = json.dumps(safe, ensure_ascii=False, separators=(',',':')).encode()
                except (ValueError, UnicodeDecodeError):
                    # Never pass through a malformed JSON valuation response.
                    body = b'{"detail":"Response unavailable"}'
                    start['status'] = 500
            start['headers'] = [(k,v) for k,v in start['headers'] if k.lower() not in (b'content-length', b'etag', b'cache-control')]
            start['headers'].append((b'content-length', str(len(body)).encode()))
            start['headers'].append((b'cache-control', b'private, no-store'))
            await send(start)
            await send({'type':'http.response.body','body':body})
        await self.app(scope, receive, filtered)
