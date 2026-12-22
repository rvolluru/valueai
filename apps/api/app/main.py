from __future__ import annotations

from .notification_delivery import ses_client
from .notification_policy import email_recipient, push_allowed, is_staging
from .notification_email import send_group as _send_shipping_email_group

from .usernames import UsernameError

import json
import base64
import os
import re
import smtplib
import asyncio
import copy
import hashlib
import hmac
import time
import uuid
from datetime import date, datetime, timedelta, timezone
from html import escape as html_escape
from io import BytesIO
from pathlib import Path
from email.message import EmailMessage
from typing import Annotated
from urllib.parse import urlparse

import boto3
import httpx
from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.responses import HTMLResponse
from fastapi.responses import RedirectResponse
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageFilter, ImageOps, ImageStat
from starlette.datastructures import Headers

from brand.types import ImageInput
from valuation import ValuationConfig, ValuationService
from valuation.types import ValuationRequest

from .invitation_trials import router as invitation_trials_router, active_grant, effective_profile, complete_checkout
from .auth import AuthPrincipal, create_impersonation_token, get_request_principal, principal_has_admin_role, require_admin_or_api_key, require_admin_user, require_clerk_user
from .analysis_execution import guard_analysis_job, recover_analysis_success
from .pipeline_results import StalePipelineResult, merge_result, mark_pricing_failure, original_urls, photo_key
from .analysis_queue import enqueue_listing_analysis
from .db import TrialListingLimitError, Database, PersistedImage, TradeListingUnavailableError, ActiveTradeRequestError, utc_now_iso
from .deps import (
    get_db,
    get_gpt_item_profiler,
    get_settings,
    get_storage,
    get_valuation_service,
)
from .logging_utils import log_json
from .experience_agent import build_experience_report
from .marketplace_intelligence_agent import build_marketplace_intelligence_report
from .schemas import (
    AnalyzeResponse,
    AdminAnalysisCorrectionRequest,
    AdminImpersonationRequest,
    AdminIncidentUpdateRequest,
    AdminEvaluationRunRequest,
    AdminSupportNoteCreateRequest,
    AuthMeResponse,
    BrandOut,
    ClientStateResponse,
    ClientStateUpdateRequest,
    ConfirmPresignedImageUploadRequest,
    ConditionGrade,
    ConditionOut,
    DependencyHealthCheck,
    DependencyHealthResponse,
    ExperienceEventCreateRequest,
    HealthResponse,
    ImageRoleClassificationResponse,
    ListingCreateRequest,
    ListingAssistantRequest,
    ListingAssistantResponse,
    AppAssistantRequest,
    AppAssistantResponse,
    ListingConversationUpdateRequest,
    ListingResponse,
    ListingSupportRequest,
    ListingSupportResponse,
    OfferActionRequest,
    OfferCreateRequest,
    OfferResponse,
    OfferWithListingsResponse,
    ShippingLabelCreateRequest,
    ShippingQuoteResponse,
    PaymentMethodCreateRequest,
    PaymentMethodListResponse,
    PaymentMethodResponse,
    PresignImageUploadRequest,
    PresignImageUploadResponse,
    PresignedImageUploadSlot,
    StripeSetupCheckoutRequest,
    StripeSetupCheckoutResponse,
    StripeAttachPaymentMethodRequest,
    StripeSetupIntentResponse,
    SubscriptionActivateRequest,
    SubscriptionActivateResponse,
    SubscriptionCancelRequest,
    TermsAcceptanceRequest,
    ComplianceRequestCreate,
    TradeCaseCreate,
    PushTokenRegisterRequest,
    TradeMatchListResponse,
    TradeMatchResponse,
    TradeMatchRunResponse,
    TradeMatchStatusUpdateRequest,
    UploadedImageOut,
    UploadImagesResponse,
    UserNotificationResponse,
    UserProfileQuizResponse,
    UserProfileQuizUpdateRequest,
    VersionResponse,
)
from .settings import Settings
from .listing_agent_routes import router as listing_agent_router
from .storage import Storage, build_storage
from .trade_match_agent import build_trade_match_suggestions


app = FastAPI(title="ValueAI Fashion Analyzer", version="0.1.0")
from .item_value_privacy import ItemValuePrivacyMiddleware
app.add_middleware(ItemValuePrivacyMiddleware)
app.include_router(listing_agent_router)
# Entrupy integration is paused. Keep its router unregistered even if a
# runtime environment still has ENTRUPY_ENABLED=true. Source is retained in entrupy.py.
from .assistant_conversation_routes import router as assistant_conversation_router
app.include_router(assistant_conversation_router)
from .match_feed import router as match_feed_router
app.include_router(match_feed_router)
from .style_recommendations import router as style_recommendations_router
app.include_router(style_recommendations_router)

IMAGE_ROLE_VALUES = [
    "full_front", "full_back", "side_or_profile", "brand_label",
    "size_or_material_label", "hardware_or_detail", "condition_or_wear",
    "shoe_sole", "bag_interior", "serial_or_authentication_mark", "other",
]
IMAGE_ROLE_REQUIREMENTS = {
    "clothes": {
        "required": ["full_front", "brand_label"],
        "recommended": ["full_back", "size_or_material_label", "condition_or_wear"],
    },
    "shoes": {
        "required": ["side_or_profile", "brand_label", "shoe_sole"],
        "recommended": ["size_or_material_label", "condition_or_wear"],
    },
    "handbag": {
        "required": ["full_front", "brand_label", "bag_interior"],
        "recommended": ["full_back", "hardware_or_detail", "condition_or_wear", "serial_or_authentication_mark"],
    },
    "accessories": {
        "required": ["full_front", "brand_label"],
        "recommended": ["size_or_material_label", "hardware_or_detail", "condition_or_wear"],
    },
}

ANALYSIS_JOB_MAX_ATTEMPTS = 2
ANALYSIS_JOB_ATTEMPT_TIMEOUT_S = int(os.getenv("LISTING_ANALYSIS_ATTEMPT_TIMEOUT_S", "180"))
API_REQUEST_SLOW_THRESHOLD_SECONDS = 5.0
SUBSCRIPTION_PLANS = {
    "free": {
        "label": "Free",
        "monthly_cents": 0,
        "annual_cents": 0,
    },
    "starter_15": {
        "label": "JOUFT $15 Plan",
        "monthly_cents": 1500,
        "annual_cents": 16200,
    },
    "pro_25": {
        "label": "JOUFT $25 Plan",
        "monthly_cents": 2500,
        "annual_cents": 27000,
    },
}
PAYMENT_TERMS_VERSION = "2026-09-22"
app.include_router(invitation_trials_router)
from .access_requests import router as access_requests_router
app.include_router(access_requests_router)


@app.exception_handler(UsernameError)
async def username_error_handler(request, exc):
    return JSONResponse(status_code=409 if 'already taken' in str(exc) else 400, content={'detail': str(exc)})


@app.exception_handler(TrialListingLimitError)
async def trial_listing_limit_error(request: Request, exc: TrialListingLimitError):
    return JSONResponse(status_code=409, content={"detail":str(exc)})


@app.middleware("http")
async def log_api_request_timing(request: Request, call_next):
    path = request.url.path
    should_log = path.startswith("/v1/")
    started = time.perf_counter()
    status_code = 500
    completed_logged = False
    try:
        response = await call_next(request)
        status_code = response.status_code
        return response
    except Exception:
        duration_s = time.perf_counter() - started
        if should_log:
            duration_ms = round(duration_s * 1000, 2)
            log_json(
                "api_request_completed",
                method=request.method,
                path=path,
                status_code=status_code,
                duration_ms=duration_ms,
                ok=False,
            )
            if duration_s > API_REQUEST_SLOW_THRESHOLD_SECONDS:
                log_json(
                    "api_request_slow_alert",
                    method=request.method,
                    path=path,
                    status_code=status_code,
                    duration_ms=duration_ms,
                    threshold_ms=int(API_REQUEST_SLOW_THRESHOLD_SECONDS * 1000),
                    ok=False,
                )
            completed_logged = True
        raise
    finally:
        duration_s = time.perf_counter() - started
        if should_log and not completed_logged:
            duration_ms = round(duration_s * 1000, 2)
            log_json(
                "api_request_completed",
                method=request.method,
                path=path,
                status_code=status_code,
                duration_ms=duration_ms,
                ok=status_code < 500,
            )
            if duration_s > API_REQUEST_SLOW_THRESHOLD_SECONDS:
                log_json(
                    "api_request_slow_alert",
                    method=request.method,
                    path=path,
                    status_code=status_code,
                    duration_ms=duration_ms,
                    threshold_ms=int(API_REQUEST_SLOW_THRESHOLD_SECONDS * 1000),
                    ok=status_code < 500,
                )
_default_local_origins = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5174",
    "http://localhost:5175",
    "http://127.0.0.1:5175",
}
_settings_for_cors = get_settings()
_configured_origins = {o.strip() for o in _settings_for_cors.cors_allow_origins.split(",") if o.strip()}
_cors_origins = sorted(_configured_origins | _default_local_origins)
_cors_origin_regex = r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$"
# In local development, allow any browser origin so frontend can run on
# arbitrary hosts/ports (localhost, local network hostname/IP, tunnels).
if _settings_for_cors.app_env.lower() == "local":
    _cors_origin_regex = r"^https?://[a-zA-Z0-9.-]+(:\d+)?$"
if _cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_cors_origins,
        allow_origin_regex=_cors_origin_regex,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
STATIC_DIR = Path(__file__).parent / "static"
if STATIC_DIR.exists():
    app.mount("/ui", StaticFiles(directory=str(STATIC_DIR)), name="ui")
ASSETS_DIR = STATIC_DIR / "assets"
if ASSETS_DIR.exists():
    app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")
_settings = get_settings()
if _settings.storage_backend == "local":
    _uploads_dir = Path(_settings.local_storage_dir) / "uploads"
    _uploads_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=str(_uploads_dir)), name="uploads")

VALID_CATEGORIES = {"clothes", "shoes", "handbag", "accessories"}
VALID_CONDITION_GRADES = {
    "newwithtags": "NewWithTags",
    "newwithtag": "NewWithTags",
    "brandnewwithtags": "NewWithTags",
    "nwt": "NewWithTags",
    "new": "New",
    "likenew": "LikeNew",
}
CONDITION_SEVERITY_RANK = {"NewWithTags": 6, "New": 5, "LikeNew": 4}


def _trade_match_tolerance(value: float) -> tuple[float, float]:
    v = float(value or 0.0)
    if v <= 0:
        return 0.0, 0.0
    if v < 250:
        pct = 0.30
    elif v < 500:
        pct = 0.25
    elif v < 1000:
        pct = 0.20
    elif v < 1500:
        pct = 0.15
    elif v < 3000:
        pct = 0.12
    elif v < 5000:
        pct = 0.10
    elif v < 10000:
        pct = 0.075
    else:
        pct = 0.05
    tolerance = v * pct
    if v >= 10000:
        tolerance = min(tolerance, 1000.0)
    return tolerance, pct


def _normalize_size_token(value: object) -> str:
    return re.sub(r"\s+", "", str(value or "").strip().casefold())


def _split_size_tokens(value: object) -> set[str]:
    if not isinstance(value, str):
        return set()
    tokens: set[str] = set()
    for part in re.split(r"[,\n;/|]+", value):
        token = _normalize_size_token(part)
        if token:
            tokens.add(token)
    return tokens


def _profile_size_preferences(profile: dict | None) -> dict[str, set[str]]:
    p = profile or {}
    clothes = set()
    for key in ("tops_size", "dresses_size", "bottoms_size"):
        clothes |= _split_size_tokens(p.get(key))
    shoes = _split_size_tokens(p.get("shoes_size"))
    return {"clothes": clothes, "shoes": shoes}


def _listing_matches_viewer_preferences(listing: dict, profile: dict | None) -> bool:
    profile = profile or {}
    category = str(listing.get("category") or "").casefold()
    text = str(listing.get("title") or "").casefold()
    subtype = None
    size_field = None
    if category == "clothes":
        for pattern, name, field in (
            (r"\b(dress|dresses|gown|gowns)\b", "dresses", "dresses_size"),
            (r"\b(skirt|skirts)\b", "skirts", "bottoms_size"),
            (r"\b(jacket|jackets|blazer|blazers|coat|coats|bomber)\b", "jackets", "tops_size"),
            (r"\b(pants|trousers|jeans|shorts)\b", "bottoms", "bottoms_size"),
            (r"\b(top|tops|shirt|shirts|blouse|sweater|t-shirt)\b", "tops", "tops_size"),
        ):
            if re.search(pattern, text):
                subtype, size_field = name, field
                break
    preferred = {str(value).strip().casefold() for value in profile.get("category_preferences") or []}
    aliases = {"handbag": {"handbag", "handbags", "bags"}, "shoes": {"shoes", "footwear"}, "accessories": {"accessories"}}
    if preferred:
        if category == "clothes":
            if "clothes" not in preferred and "clothing" not in preferred and subtype not in preferred:
                return False
        elif not (aliases.get(category, {category}) & preferred):
            return False
    size_prefs = _profile_size_preferences(profile)
    if size_field:
        size_prefs["clothes"] = _split_size_tokens(profile.get(size_field))
    return _listing_matches_viewer_size_preferences(listing, size_prefs)


def _listing_matches_viewer_size_preferences(
    listing: dict,
    viewer_size_prefs: dict[str, set[str]],
) -> bool:
    category = str(listing.get("category") or "").strip().casefold()
    if category not in {"clothes", "shoes"}:
        return True
    listing_size = _normalize_size_token(listing.get("size"))
    if not listing_size:
        return False
    allowed = viewer_size_prefs.get(category) or set()
    if not allowed:
        return False
    if category == 'shoes':
        from .listing_sizes import shoe_size_matches
        return shoe_size_matches(listing, allowed)
    aliases = {listing_size}
    details = listing.get('size_details')
    if isinstance(details, dict) and details.get('system') == 'UNSPECIFIED':
        return False
    if isinstance(details, dict) and details.get('chart_id'):
        from .listing_sizes import resolve_size_details
        try:
            _, verified = resolve_size_details(brand=listing.get('brand'), category=category,
                subcategory=listing.get('subcategory'), title=listing.get('title'), details=details)
            if verified['system'] == 'ALPHA':
                aliases.add(_normalize_size_token(verified['tag_size']))
            aliases.update(_normalize_size_token(value) for value in verified['equivalents'].get('ALPHA', []))
            for value in verified['equivalents'].get('US', []):
                if re.fullmatch(r'\d+(?:\.\d+)?', value):
                    aliases.add(_normalize_size_token(f'US {value}' if category == 'shoes' else value))
        except ValueError:
            pass
    return bool(aliases & allowed)


def _sent_offer_match_pairs(db: Database, subject: str) -> set[tuple[str, str]]:
    """Return active marketplace target/offered-listing pairs already sent by this viewer."""
    active_statuses = {"requested", "proposed", "pending", "accepted", "countered"}
    pairs: set[tuple[str, str]] = set()
    for offer in db.list_trade_offers_for_subject(subject, limit=200, status=None):
        if str(offer.get("from_subject") or "") != subject:
            continue
        if str(offer.get("status") or "").lower() not in active_statuses:
            continue
        target_id = str(offer.get("target_listing_id") or "").strip()
        offered_ids = [
            str(x).strip()
            for x in (offer.get("offered_listing_ids") or [])
            if isinstance(x, str) and str(x).strip()
        ]
        if not offered_ids and isinstance(offer.get("offered_listing_id"), str):
            offered_ids = [offer["offered_listing_id"].strip()]
        for offered_id in offered_ids:
            if target_id and offered_id:
                pairs.add((target_id, offered_id))
    return pairs


def _public_image_url_from_storage_uri(storage_uri: str, settings: Settings) -> str:
    if storage_uri.startswith("http://") or storage_uri.startswith("https://"):
        return storage_uri
    if storage_uri.startswith("s3://"):
        return storage_uri
    if settings.storage_backend == "local":
        marker = "/uploads/"
        norm = storage_uri.replace("\\", "/")
        idx = norm.find(marker)
        if idx >= 0:
            return f"/uploads/{norm[idx + len(marker):]}"
    return storage_uri


def _normalize_public_image_url(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    s = value.strip()
    if not s:
        return None
    if s.startswith("http://") or s.startswith("https://"):
        parsed = urlparse(s)
        hostname = (parsed.hostname or "").lower()
        if parsed.path.startswith("/v1/images/") and (
            hostname.endswith(".elb.amazonaws.com")
            or hostname in {"jouft.com", "www.jouft.com", "api.jouft.com"}
        ):
            return parsed.path
        return s
    if s.startswith("/"):
        return s
    return None


def _image_url_dedupe_key(value: object) -> str:
    normalized = _normalize_public_image_url(value)
    return normalized or str(value or "").strip()


def _normalize_listing_media_for_storage(
    *,
    db: Database,
    image: str | None,
    images: list[object] | None,
    source_item_id: str | None,
) -> tuple[str | None, list[object]]:
    def resolve(value: object) -> str | None:
        if not isinstance(value, str):
            return None
        s = value.strip()
        if not s:
            return None
        image_id = db.get_image_id_by_public_url(s, source_item_id)
        if image_id:
            return f"/v1/images/{image_id}"
        normalized_public_url = _normalize_public_image_url(s)
        if normalized_public_url:
            return normalized_public_url
        if s.startswith("s3://"):
            image_id = db.get_image_id_by_storage_uri(s)
            if image_id:
                return f"/v1/images/{image_id}"
            return None
        return None

    normalized_images: list[object] = []
    seen_image_keys: set[str] = set()
    if isinstance(images, list):
        for entry in images:
            if isinstance(entry, dict):
                original = resolve(entry.get("p_img") or entry.get("original_image") or entry.get("source_image"))
                display = resolve(entry.get("d_img") or entry.get("display_image") or entry.get("image") or original)
                key = _image_url_dedupe_key(display)
                if display and key not in seen_image_keys:
                    normalized_images.append({
                        "p_img": original or display,
                        "d_img": display,
                        "is_hero": bool(entry.get("is_hero")),
                    })
                    seen_image_keys.add(key)
                continue
            url = resolve(entry)
            key = _image_url_dedupe_key(url)
            if url and key not in seen_image_keys:
                normalized_images.append(url)
                seen_image_keys.add(key)

    normalized_image = resolve(image)
    normalized_image_key = _image_url_dedupe_key(normalized_image)
    if normalized_image and normalized_image_key not in seen_image_keys:
        normalized_images.insert(0, normalized_image)
        seen_image_keys.add(normalized_image_key)

    if not normalized_image and normalized_images:
        first = normalized_images[0]
        normalized_image = first.get("d_img") if isinstance(first, dict) else first

    return normalized_image, normalized_images


def _display_image_urls_from_storage_images(images: list[object] | None) -> list[str]:
    urls: list[str] = []
    seen: set[str] = set()
    for entry in images or []:
        value = entry.get("d_img") if isinstance(entry, dict) else entry
        if not isinstance(value, str) or not value.strip():
            continue
        key = _image_url_dedupe_key(value)
        if key in seen:
            continue
        urls.append(value.strip())
        seen.add(key)
    return urls


def _same_listing_image_urls(left: list[str] | None, right: list[str] | None) -> bool:
    def normalize(values: list[str] | None) -> list[str]:
        return [str(value or "").strip() for value in (values or []) if str(value or "").strip()]

    return normalize(left) == normalize(right)


def _image_content_hash(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


_ANALYSIS_IMAGE_ROLE_PRIORITY = {
    "full_item": 0,
    "full_front": 0,
    "full_back": 1,
    "side_or_profile": 2,
    "brand_label": 3,
    "size_label": 4,
    "size_or_material_label": 4,
    "sole_or_bottom": 5,
    "shoe_sole": 5,
    "bag_interior": 6,
    "serial_or_authentication_mark": 7,
    "hardware_or_detail": 8,
    "condition_detail": 9,
    "condition_or_wear": 9,
    "accessory_or_box": 10,
    "close_up": 11,
    "other": 12,
}

_ANALYSIS_FULL_ITEM_ROLES = {"full_item", "full_front", "full_back", "side_or_profile"}

_ANALYSIS_IMAGE_ROLE_TOKENS = (
    ("brand_label", ("brand", "label", "logo", "tag", "insole", "stamp", "serial")),
    ("size_label", ("size", "sizing")),
    ("sole_or_bottom", ("sole", "outsole", "bottom", "heel")),
    ("accessory_or_box", ("box", "dust", "receipt", "invoice", "authentic", "card", "certificate", "proof")),
    ("full_item", ("full", "front", "back", "side", "hero", "main", "product")),
    ("condition_detail", ("detail", "close", "wear", "scratch", "stain", "damage", "corner", "hardware")),
)


def _normalized_analysis_image_role(role_hint: object) -> str:
    value = str(role_hint or "").strip().replace("-", "_").replace(" ", "_").casefold()
    if not value:
        return "other"
    aliases = {
        "tag": "brand_label",
        "label": "brand_label",
        "logo": "brand_label",
        "brand": "brand_label",
        "receipt": "accessory_or_box",
        "authenticity": "accessory_or_box",
        "authenticity_card": "accessory_or_box",
        "authenticity_receipt": "accessory_or_box",
        "box": "accessory_or_box",
        "bottom": "sole_or_bottom",
        "sole": "sole_or_bottom",
        "outsole": "sole_or_bottom",
        "closeup": "close_up",
    }
    value = aliases.get(value, value)
    return value if value in _ANALYSIS_IMAGE_ROLE_PRIORITY else "other"


def _analysis_image_filename_role(filename: object) -> str:
    value = str(filename or "").casefold()
    if not value:
        return "other"
    for role, tokens in _ANALYSIS_IMAGE_ROLE_TOKENS:
        if any(token in value for token in tokens):
            return role
    return "other"


def _analysis_image_metrics(data: bytes) -> dict[str, float]:
    try:
        image = Image.open(BytesIO(data))
        image = ImageOps.exif_transpose(image).convert("RGB")
        image.thumbnail((160, 160))
        width, height = image.size
        grayscale = image.convert("L")
        edges = grayscale.filter(ImageFilter.FIND_EDGES)
        mean_edge = float(ImageStat.Stat(edges).mean[0])
        pixel_bytes = image.tobytes()
        pixel_count = max(width * height, 1)
        non_white = 0
        for offset in range(0, len(pixel_bytes), 3):
            r, g, b = pixel_bytes[offset], pixel_bytes[offset + 1], pixel_bytes[offset + 2]
            if min(abs(r - 245), abs(g - 245), abs(b - 245)) > 18:
                non_white += 1
        return {
            "aspect": width / height if height else 1.0,
            "edge_mean": mean_edge,
            "non_white_ratio": non_white / pixel_count,
        }
    except Exception:
        return {"aspect": 1.0, "edge_mean": 0.0, "non_white_ratio": 0.0}


def _analysis_full_item_score(entry: dict[str, object]) -> float:
    role_from_name = _analysis_image_filename_role(entry.get("filename"))
    if role_from_name == "full_item":
        return 100.0
    if role_from_name in {"brand_label", "size_label", "sole_or_bottom", "accessory_or_box"}:
        return -100.0
    data = entry.get("data")
    metrics = _analysis_image_metrics(data) if isinstance(data, bytes) else {}
    aspect = float(metrics.get("aspect") or 1.0)
    edge_mean = float(metrics.get("edge_mean") or 0.0)
    non_white_ratio = float(metrics.get("non_white_ratio") or 0.0)
    aspect_score = 10.0 if 0.45 <= aspect <= 2.2 else 0.0
    coverage_score = min(max(non_white_ratio, 0.0), 1.0) * 12.0
    edge_score = min(edge_mean / 8.0, 8.0)
    return aspect_score + coverage_score + edge_score


def _canonicalize_analysis_file_entries(entries: list[dict[str, object]]) -> list[dict[str, object]]:
    prepared: list[dict[str, object]] = []
    for idx, entry in enumerate(entries):
        data = entry.get("data")
        if not isinstance(data, bytes):
            continue
        normalized = dict(entry)
        normalized["_analysis_original_index"] = idx
        normalized["content_hash"] = str(entry.get("content_hash") or _image_content_hash(data))
        explicit_role = _normalized_analysis_image_role(entry.get("role_hint"))
        filename_role = _analysis_image_filename_role(entry.get("filename"))
        normalized["role_hint"] = explicit_role if entry.get("_persisted_photo_role") else filename_role if filename_role != "other" else explicit_role
        prepared.append(normalized)

    if prepared and not any(entry.get("role_hint") in _ANALYSIS_FULL_ITEM_ROLES for entry in prepared):
        best = max(prepared, key=_analysis_full_item_score)
        best["role_hint"] = "full_item"

    for entry in prepared:
        if entry.get("role_hint") == "other":
            entry["role_hint"] = "condition_detail"

    return sorted(
        prepared,
        key=lambda entry: (
            _ANALYSIS_IMAGE_ROLE_PRIORITY.get(str(entry.get("role_hint") or "other"), 99),
            str(entry.get("content_hash") or ""),
            str(entry.get("filename") or ""),
            int(entry.get("_analysis_original_index") or 0),
        ),
    )


def _canonicalize_image_inputs_for_analysis(images: list[ImageInput]) -> list[ImageInput]:
    entries = [
        {
            "image": image,
            "filename": image.filename,
            "role_hint": None
            if _normalized_analysis_image_role(image.role_hint) in {"full_item", "close_up"}
            else image.role_hint,
            "data": image.bytes_data,
        }
        for image in images
    ]
    ordered_entries = _canonicalize_analysis_file_entries(entries)
    ordered: list[ImageInput] = []
    for entry in ordered_entries:
        image = entry.get("image")
        if not isinstance(image, ImageInput):
            continue
        ordered.append(
            ImageInput(
                image_id=image.image_id,
                filename=image.filename,
                content_type=image.content_type,
                bytes_data=image.bytes_data,
                role_hint=str(entry.get("role_hint") or image.role_hint or "condition_detail"),
            )
        )
    return ordered


def _profile_owner_display_name(db: Database, owner_subject: object, fallback: object = None) -> str:
    subject = str(owner_subject or "").strip()
    profile = db.get_user_profile_quiz(subject) if subject else None
    if profile:
        if profile.get("username"):
            return profile["username"]
        profile_name = " ".join(
            p for p in [profile.get("first_name"), profile.get("last_name")]
            if isinstance(p, str) and p.strip()
        ).strip()
        if profile_name:
            return profile_name
    fallback_name = str(fallback or "").strip()
    if fallback_name and fallback_name != subject and not fallback_name.lower().startswith("user_"):
        return fallback_name
    return "Member"


def _profile_subject_first_name(db: Database, owner_subject: object, fallback: object = None) -> str:
    subject = str(owner_subject or "").strip()
    profile = db.get_user_profile_quiz(subject) if subject else None
    if profile:
        first_name = profile.get("first_name")
        if isinstance(first_name, str) and first_name.strip():
            return first_name.strip()
    fallback_name = str(fallback or "").strip()
    if fallback_name and fallback_name != subject and not fallback_name.lower().startswith("user_"):
        return fallback_name.split()[0]
    return "Member"


def _hydrate_listing_owner_name(db: Database, record: dict) -> dict:
    if not isinstance(record, dict):
        return record
    record["owner_name"] = _profile_owner_display_name(
        db,
        record.get("owner_subject"),
        record.get("owner_name"),
    )
    return record


def _uploaded_image_urls_from_analysis(analysis: object) -> list[str]:
    if not isinstance(analysis, dict):
        return []
    uploaded = analysis.get("uploaded_images")
    if not isinstance(uploaded, list):
        return []
    urls: list[str] = []
    for entry in uploaded:
        if not isinstance(entry, dict):
            continue
        url = entry.get("image_url")
        if not isinstance(url, str):
            continue
        value = url.strip()
        normalized = _normalize_public_image_url(value)
        if normalized and normalized not in urls:
            urls.append(normalized)
    return urls


def _listing_storage_images(
    payload_images: list[str] | None,
    analysis: object,
    listed_images: list[object] | None = None,
) -> list[object]:
    explicit_listed_images: list[dict[str, object]] = []
    for entry in listed_images or []:
        if hasattr(entry, "model_dump"):
            entry = entry.model_dump()
        if not isinstance(entry, dict):
            continue
        original = entry.get("p_img") or entry.get("original_image") or entry.get("source_image")
        display = entry.get("d_img") or entry.get("display_image") or entry.get("image") or original
        if isinstance(display, str) and display.strip() and _normalize_public_image_url(display):
            explicit_listed_images.append({
                "p_img": original if isinstance(original, str) and original.strip() else display,
                "d_img": display,
                "is_hero": bool(entry.get("is_hero")),
            })
    if explicit_listed_images:
        return explicit_listed_images

    explicit_images = [
        url
        for url in (payload_images or [])
        if isinstance(url, str) and url.strip() and _normalize_public_image_url(url)
    ]
    if explicit_images:
        original_images = _uploaded_image_urls_from_analysis(analysis)
        return [
            {
                "p_img": original_images[idx] if idx < len(original_images) else url,
                "d_img": url,
                "is_hero": idx == 0,
            }
            for idx, url in enumerate(explicit_images)
        ]
    return _uploaded_image_urls_from_analysis(analysis)


def _uploaded_images_for_item(db: Database, item_id: str | None) -> list[dict]:
    if not item_id:
        return []
    uploaded: list[dict] = []
    for idx, record in enumerate(db.list_image_records_for_item(item_id, limit=20)):
        if str(record.get("role_hint") or "").strip().startswith("ai_"):
            continue
        image_id = str(record.get("image_id") or "").strip()
        if not image_id:
            continue
        uploaded.append(
            {
                "image_id": image_id,
                "role_hint": record.get("role_hint") or ("full_item" if idx == 0 else "close_up"),
                "storage_uri": record.get("storage_uri") or "",
                "image_url": f"/v1/images/{image_id}",
            }
        )
    return uploaded


def _profile_description_from_analysis(response_payload: dict) -> tuple[str, str]:
    profile = response_payload.get("item_profile") if isinstance(response_payload.get("item_profile"), dict) else {}
    model_identification = profile.get("model_identification") if isinstance(profile.get("model_identification"), dict) else {}
    model_name = str(model_identification.get("name") or "").strip()
    generated_description = str(profile.get("listing_description") or "").strip()
    condition = str(response_payload.get("user_condition") or "").strip()
    contradictory_condition = condition in {"New", "NewWithTags"} and "pre-owned" in generated_description.casefold()
    mentions_listing_action = any(
        phrase in generated_description.casefold()
        for phrase in ("i'm listing", "i’m listing", "i am listing", "listing my", "i'm selling", "i’m selling")
    )
    if generated_description and not mentions_listing_action and not contradictory_condition:
        return model_name, generated_description

    attributes = model_identification.get("attributes")
    details = [str(a).strip() for a in attributes if isinstance(a, str) and a.strip()] if isinstance(attributes, list) else []
    if not details:
        signatures = profile.get("visual_signatures")
        details = [str(a).strip() for a in signatures if isinstance(a, str) and a.strip()] if isinstance(signatures, list) else []

    brand = str((response_payload.get("brand") or {}).get("name") or profile.get("candidate_brand") or "").strip()
    item_name = model_name
    if brand and model_name and brand.casefold() not in model_name.casefold():
        item_name = f"{brand} {model_name}"
    elif not item_name:
        item_name = brand or "item"

    sentences = [f"{item_name}."]
    if condition == "NewWithTags":
        sentences.append("It's new with tags.")
    elif condition == "New":
        sentences.append("It's new.")
    elif condition == "LikeNew":
        sentences.append("It's in like-new condition.")
    if details:
        sentences.append(f"It features {', '.join(details[:4])}.")
    return model_name, " ".join(sentences)


def _description_from_analysis_or_user(
    current_description: object,
    *,
    response_payload: dict,
    model_name: str,
    profile_description: str,
) -> str:
    current = str(current_description or "").strip()
    profile = response_payload.get("item_profile") if isinstance(response_payload.get("item_profile"), dict) else {}
    model = profile.get("model_identification") if isinstance(profile.get("model_identification"), dict) else {}
    attributes = model.get("attributes")
    details = [str(value).strip() for value in attributes if isinstance(value, str) and value.strip()] if isinstance(attributes, list) else []
    legacy_descriptions = {f"Pre-owned {model_name}."} if model_name else set()
    if model_name and details:
        legacy_descriptions.add(f"{model_name}. Key details: {', '.join(details[:6])}.")
    elif details:
        legacy_descriptions.add(f"Key details: {', '.join(details[:6])}.")
    if current and current not in legacy_descriptions:
        return current
    return profile_description


_DEFAULT_LISTING_TITLES = {
    "",
    "new listing",
    "unknown",
    "unknown unknown",
    "unclear",
    "unidentified",
    "n/a",
    "none",
}


def _listing_title_from_analysis(
    current_title: object,
    *,
    model_name: str,
    profile: dict,
    brand: str,
    category: str,
) -> str:
    existing = str(current_title or "").strip()
    if existing.casefold() not in _DEFAULT_LISTING_TITLES:
        return existing

    normalized_brand = str(brand or "").strip()
    if normalized_brand.casefold() in {"", "unknown", "n/a", "none"}:
        normalized_brand = ""

    model = str(model_name or "").strip()
    if model.casefold() in _DEFAULT_LISTING_TITLES:
        model = ""
    unidentified_prefix = "unidentified "
    model_was_generic = model.casefold().startswith(unidentified_prefix)
    if model_was_generic:
        model = model[len(unidentified_prefix):].strip()

    if model:
        if model_was_generic and normalized_brand and not model.casefold().startswith(normalized_brand.casefold()):
            return f"{normalized_brand} {model}".strip()
        return model

    shipping_profile = profile.get("shipping_profile") if isinstance(profile.get("shipping_profile"), dict) else {}
    item_type = str(shipping_profile.get("item_type") or "").strip()
    if not item_type or item_type.casefold() in {"unknown", "item"}:
        item_type = str(category or "").strip()
    if item_type.casefold() in {"", "unknown", "accessories"}:
        item_type = "item"
    elif item_type.casefold() == "clothes":
        item_type = "clothing item"
    if normalized_brand:
        return f"{normalized_brand} {item_type}".strip()
    return "New listing"


def _normalize_condition_for_analysis_reuse(value: object) -> str:
    normalized = str(value or "").strip().replace("-", "").replace("_", "").replace(" ", "").casefold()
    return VALID_CONDITION_GRADES.get(normalized, "")


def _cached_analysis_is_strong_enough_for_reuse(response_payload: dict) -> bool:
    from .pricing_evidence import POLICY_VERSION
    policy = (response_payload.get("item_profile") or {}).get("pricing_evidence_policy") or {}
    if policy.get("version") != POLICY_VERSION or policy.get("status") != "qualified":
        return False
    brand = response_payload.get("brand") if isinstance(response_payload.get("brand"), dict) else {}
    brand_name = str(brand.get("name") or "").strip()
    brand_confidence = float(brand.get("confidence") or 0)
    profile = response_payload.get("item_profile") if isinstance(response_payload.get("item_profile"), dict) else {}
    model = profile.get("model_identification") if isinstance(profile.get("model_identification"), dict) else {}
    model_name = str(model.get("name") or "").strip()
    unknown_values = {"", "unknown", "unknown unknown", "n/a", "none"}
    if brand_name.casefold() in unknown_values:
        return False
    if model_name.casefold() in unknown_values:
        return False
    return brand_confidence >= 0.7


def _reuse_recent_analysis_for_listing(
    *,
    db: Database,
    listing_id: str,
    owner_subject: str,
    current: dict,
    persist: bool = True,
    files: list[dict] | None = None,
) -> dict | None:
    source_item_id = str(current.get("source_item_id") or "").strip()
    if not source_item_id:
        return None
    # A listing can still point at its old source item after its gallery changes.
    # Only current resolved bytes (or the pipeline's verified frozen originals)
    # are valid reuse evidence. Missing photos must not become a subset match.
    if files is None:
        files = _collect_listing_analysis_files(db=db, settings=get_settings(), listing=current)
        expected = sorted(photo_key(url) for url in original_urls(current))
        resolved = sorted(photo_key(entry.get('source_url')) for entry in files)
        if not expected or resolved != expected:
            return None
    if not files or any(not isinstance(entry.get('data'), bytes) or not entry['data'] for entry in files):
        return None
    image_hashes = [_image_content_hash(entry['data']) for entry in files]
    if not image_hashes:
        return None
    cached = db.find_recent_analysis_by_image_hashes(
        image_hashes,
        limit=50,
        condition_grade=current.get('condition'),
        category=current.get('category'),
        brand_name=((current.get('analysis') or {}).get('user_corrections') or {}).get('brand'),
    )
    if not cached or not isinstance(cached.get("response"), dict):
        return None
    if not _cached_analysis_is_strong_enough_for_reuse(cached["response"]):
        brand = cached["response"].get("brand") if isinstance(cached["response"].get("brand"), dict) else {}
        log_json(
            "listing_analysis_reuse_skipped_weak_cached_analysis",
            listing_id=listing_id,
            actor=owner_subject,
            source_item_id=source_item_id,
            source_analysis_id=cached.get("analysis_id"),
            cached_brand=brand.get("name"),
            cached_brand_confidence=brand.get("confidence"),
            image_count=len(image_hashes),
        )
        return None
    cached_condition = _normalize_condition_for_analysis_reuse(cached["response"].get("user_condition"))
    current_condition = _normalize_condition_for_analysis_reuse(current.get("condition"))
    if not cached_condition or not current_condition or cached_condition != current_condition:
        log_json(
            "listing_analysis_reuse_skipped_condition_mismatch",
            listing_id=listing_id,
            actor=owner_subject,
            source_item_id=source_item_id,
            source_analysis_id=cached.get("analysis_id"),
            cached_condition=cached_condition or None,
            current_condition=current_condition or None,
            image_count=len(image_hashes),
        )
        return None
    response_payload = copy.deepcopy(cached["response"])
    # Reuse model evidence, not another listing's review state, gallery, owner
    # context or component checkpoints.
    for key in ('generated_assets', 'presentation_assets', 'pricing_review', 'user_corrections'):
        response_payload.pop(key, None)
    corrections = (current.get('analysis') or {}).get('user_corrections')
    if corrections:
        response_payload['user_corrections'] = copy.deepcopy(corrections)
    response_payload['_original_photo_hashes'] = sorted(image_hashes)
    # Cached prices may have been selected by older, permissive band logic.
    # Revalidate condition alignment instead of copying that price unchanged.
    aligned_valuation = valuation_from_gpt_item_profile(
        response_payload.get("item_profile"),
        default_currency=str((response_payload.get("valuation") or {}).get("currency") or "USD"),
        condition_grade=current_condition,
    )
    if aligned_valuation is None:
        return None
    if current_condition == "New" and aligned_valuation.get("basis") == "gpt_retail_reference_resale_fallback":
        # Older cache entries must not bypass the new condition-specific retry.
        return None
    response_payload["valuation"] = aligned_valuation
    # Reused model evidence does not transfer ownership of its original item.
    db.link_analysis_item(source_item_id, listing_id, owner_subject)
    response_payload["item_id"] = source_item_id
    uploaded_images = _uploaded_images_for_item(db, source_item_id)
    if all(entry.get('source_url') for entry in files):
        uploaded_images = []
        for index, entry in enumerate(files):
            image_id = db.get_image_id_by_public_url(entry['source_url'])
            if not image_id:
                return None
            uploaded_images.append({'image_id': image_id, 'image_url': f'/v1/images/{image_id}',
                'storage_uri': db.get_image_storage_uri(image_id),
                'role_hint': entry.get('role_hint') or ('full_item' if index == 0 else 'close_up')})
    if uploaded_images:
        response_payload["uploaded_images"] = uploaded_images
    debug_payload = response_payload.get("debug") if isinstance(response_payload.get("debug"), dict) else {}
    for key in ('analysis_job', 'analysis_execution', 'pipeline_results', 'pipeline_components', 'uploads'):
        debug_payload.pop(key, None)
    workflow = (((debug_payload.get('enrichment') or {}).get('gpt_item_profile') or {}).get('workflow') or {})
    workflow.pop('identity_reuse', None)
    profile_workflow = (response_payload.get('item_profile') or {}).get('_workflow') or {}
    profile_workflow.pop('identity_reuse', None)
    debug_payload['input_hints'] = {'user_condition': current_condition, 'item_size': current.get('size'),
                                   'item_description': current.get('description')}
    debug_payload["analysis_reuse"] = {
        "reused": True,
        "source_analysis_id": cached.get("analysis_id"),
        "source_item_id": cached.get("item_id"),
        "matched_image_count": len(image_hashes),
        "scope": "global",
    }
    debug_payload["valuation"] = {**(debug_payload.get("valuation") or {}),
                                  "condition_alignment": aligned_valuation.get("condition_alignment")}
    response_payload["debug"] = debug_payload

    profile = response_payload.get("item_profile") if isinstance(response_payload.get("item_profile"), dict) else {}
    model_name, profile_description = _profile_description_from_analysis(response_payload)
    brand = str(response_payload.get("brand", {}).get("name") or current.get("brand") or "unknown")
    condition = str(response_payload.get("user_condition") or current.get("condition") or "LikeNew")
    resolved_category = str(response_payload.get("category") or current.get("category") or "handbag")
    valuation = response_payload.get("valuation") if isinstance(response_payload.get("valuation"), dict) else {}
    estimated_value = float(valuation.get("estimated_value") or current.get("estimated_value") or 0)
    image_urls = [entry["image_url"] for entry in uploaded_images if isinstance(entry.get("image_url"), str)]
    if not image_urls:
        existing_images = current.get("images") if isinstance(current.get("images"), list) else []
        image_urls = [url for url in existing_images if isinstance(url, str) and url.strip()]
    if not image_urls and isinstance(current.get("image"), str) and current.get("image"):
        image_urls = [str(current["image"])]
    title = _listing_title_from_analysis(
        current.get("title"),
        model_name=model_name,
        profile=profile,
        brand=brand,
        category=resolved_category,
    )
    description = _description_from_analysis_or_user(
        current.get("description"),
        response_payload=response_payload,
        model_name=model_name,
        profile_description=profile_description,
    )
    if persist:
        db.update_listing(
        listing_id=listing_id,
        owner_subject=owner_subject,
        title=title or "New listing",
        mode="trade",
        category=resolved_category,
        brand=brand,
        condition=condition,
        size=current.get("size"),
        estimated_value=estimated_value,
        city=str(current.get("city") or "Your area"),
        image=image_urls[0] if image_urls else None,
        images=image_urls,
        description=description,
        wants=str(current.get("wants") or "Open to similar-value offers"),
        tags=[condition, brand, "trade"],
        source_item_id=source_item_id,
        analysis=response_payload,
        status="Review",
    )
    log_json(
        "listing_analysis_reused",
        listing_id=listing_id,
        actor=owner_subject,
        item_id=source_item_id,
        source_analysis_id=cached.get("analysis_id"),
        source_item_id=cached.get("item_id"),
        image_count=len(image_hashes),
    )
    return {
        "title": title or "New listing",
        "category": resolved_category,
        "brand": brand,
        "condition": condition,
        "estimated_value": estimated_value,
        "image": image_urls[0] if image_urls else None,
        "images": image_urls,
        "description": description,
        "tags": [condition, brand, "trade"],
        "source_item_id": source_item_id,
        "analysis": response_payload,
        "status": "Review",
    }


def _presign_s3_uri(storage_uri: str, settings: Settings) -> str | None:
    if not storage_uri.startswith("s3://"):
        return None
    parsed = urlparse(storage_uri)
    bucket = parsed.netloc
    key = parsed.path.lstrip("/")
    if not bucket or not key:
        return None
    session = boto3.session.Session()
    client = session.client(
        "s3",
        region_name=settings.s3_region,
        endpoint_url=settings.s3_endpoint_url,
        aws_access_key_id=settings.s3_access_key_id,
        aws_secret_access_key=settings.s3_secret_access_key,
    )
    return client.generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket, "Key": key},
        ExpiresIn=900,
    )


def _stream_s3_uri(storage_uri: str, settings: Settings) -> StreamingResponse | None:
    if not storage_uri.startswith("s3://"):
        return None
    parsed = urlparse(storage_uri)
    bucket = parsed.netloc
    key = parsed.path.lstrip("/")
    if not bucket or not key:
        return None
    session = boto3.session.Session()
    client = session.client(
        "s3",
        region_name=settings.s3_region,
        endpoint_url=settings.s3_endpoint_url,
        aws_access_key_id=settings.s3_access_key_id,
        aws_secret_access_key=settings.s3_secret_access_key,
    )
    try:
        obj = client.get_object(Bucket=bucket, Key=key)
    except Exception:
        return None
    body = obj.get("Body")
    content_type = obj.get("ContentType") or "application/octet-stream"
    if body is None:
        return None
    return StreamingResponse(
        body.iter_chunks(chunk_size=64 * 1024),
        media_type=content_type,
        headers={"Cache-Control": "public, max-age=3600"},
    )


def _read_storage_uri_bytes(storage_uri: str, settings: Settings) -> tuple[bytes, str]:
    if storage_uri.startswith("http://") or storage_uri.startswith("https://"):
        with httpx.Client(timeout=20) as client:
            resp = client.get(storage_uri)
            resp.raise_for_status()
            return resp.content, resp.headers.get("content-type") or "image/jpeg"

    if storage_uri.startswith("s3://"):
        parsed = urlparse(storage_uri)
        bucket = parsed.netloc
        key = parsed.path.lstrip("/")
        if not bucket or not key:
            raise FileNotFoundError("invalid s3 image uri")
        session = boto3.session.Session()
        client = session.client(
            "s3",
            region_name=settings.s3_region,
            endpoint_url=settings.s3_endpoint_url,
            aws_access_key_id=settings.s3_access_key_id,
            aws_secret_access_key=settings.s3_secret_access_key,
        )
        obj = client.get_object(Bucket=bucket, Key=key)
        return obj["Body"].read(), obj.get("ContentType") or "image/jpeg"

    path = Path(storage_uri)
    candidate_paths = [path]
    if not path.is_absolute():
        base = Path(settings.local_storage_dir).resolve().parent
        candidate_paths.append((base / path).resolve())
        candidate_paths.append((Path(settings.local_storage_dir).resolve() / path).resolve())
    for candidate in candidate_paths:
        if candidate.exists():
            suffix = candidate.suffix.lower()
            content_type = "image/png" if suffix == ".png" else "image/webp" if suffix == ".webp" else "image/jpeg"
            return candidate.read_bytes(), content_type
    raise FileNotFoundError("image not found")


def _image_file_from_listing_url(
    *,
    db: Database,
    settings: Settings,
    url: str,
    index: int,
    source_item_id: str | None = None,
) -> dict[str, object] | None:
    image_id = db.get_image_id_by_public_url(url, source_item_id)
    if not image_id:
        return None
    storage_uri = db.get_image_storage_uri(image_id)
    if not storage_uri:
        return None
    data, content_type = _read_storage_uri_bytes(storage_uri, settings)
    content_hash = _image_content_hash(data)
    role_reader = getattr(db, "get_image_role_for_content", None)
    stored_role = role_reader(image_id, content_hash) if role_reader else None
    ext = ".png" if "png" in content_type else ".webp" if "webp" in content_type else ".jpg"
    return {
        "filename": f"listing-image-{index + 1}{ext}",
        "content_type": content_type,
        "data": data,
        "source_url": f"/v1/images/{image_id}",
        "role_hint": stored_role,
        "_persisted_photo_role": stored_role,
        "content_hash": content_hash,
    }


def _mark_listing_analysis_failed(db: Database, listing: dict | None, owner_subject: str) -> None:
    if not listing:
        return
    image_urls = listing.get("images") if isinstance(listing.get("images"), list) else []
    try:
        db.update_listing(
            listing_id=str(listing.get("listing_id") or ""),
            owner_subject=owner_subject,
            title=str(listing.get("title") or "New listing"),
            mode="trade",
            category=str(listing.get("category") or "handbag"),
            brand=str(listing.get("brand") or "unknown"),
            condition=str(listing.get("condition") or "LikeNew"),
            size=listing.get("size"),
            estimated_value=float(listing.get("estimated_value") or 0),
            city=str(listing.get("city") or "Your area"),
            image=str(listing.get("image") or "") or None,
            images=image_urls,
            description=str(listing.get("description") or ""),
            wants=str(listing.get("wants") or "Open to similar-value offers"),
            tags=["Analysis failed"],
            source_item_id=listing.get("source_item_id"),
            analysis=listing.get("analysis"),
            status="AnalysisFailed",
        )
    except Exception as exc:
        log_json(
            "listing_analysis_failed_status_update_error",
            listing_id=listing.get("listing_id"),
            actor=owner_subject,
            error=str(exc),
        )


def _create_listing_analysis_job(db: Database, *, listing_id: str, owner_subject: str) -> dict:
    return db.create_listing_analysis_job(
        job_id=f"analysis-job-{uuid.uuid4()}",
        listing_id=listing_id,
        owner_subject=owner_subject,
        max_attempts=ANALYSIS_JOB_MAX_ATTEMPTS,
    )


def _enqueue_existing_listing_analysis(
    *,
    background_tasks: BackgroundTasks,
    settings: Settings,
    valuation_service: ValuationService,
    gpt_item_profiler,
    listing_id: str,
    owner_subject: str,
    category: str | None,
    item_size: str | None,
    user_condition: str | None,
    item_description: str | None,
    debug: bool,
    stage_images_after_analysis: bool,
    job_id: str,
    brand_override: str | None = None,
    force_fresh_analysis: bool = False,
) -> None:
    payload = {
        "listing_id": listing_id,
        "owner_subject": owner_subject,
        "category": category,
        "item_size": item_size,
        "user_condition": user_condition,
        "item_description": item_description,
        "brand_override": brand_override,
        "force_fresh_analysis": force_fresh_analysis,
        "debug": debug,
        "stage_images_after_analysis": stage_images_after_analysis,
        "job_id": job_id,
    }
    if enqueue_listing_analysis(settings, payload):
        return
    background_tasks.add_task(
        _run_listing_analysis_for_existing_listing_job,
        **payload,
        settings=settings,
        valuation_service=valuation_service,
        gpt_item_profiler=gpt_item_profiler,
    )


def _with_latest_analysis_job(db: Database, listing: dict, owner_subject: str) -> dict:
    job = db.get_latest_listing_analysis_job(str(listing.get("listing_id") or ""), owner_subject)
    if not job:
        return listing
    out = dict(listing)
    analysis = out.get("analysis") if isinstance(out.get("analysis"), dict) else {}
    debug = analysis.get("debug") if isinstance(analysis.get("debug"), dict) else {}
    debug = dict(debug)
    debug["analysis_job"] = job
    analysis = dict(analysis)
    analysis["debug"] = debug
    out["analysis"] = analysis
    return out


def _analysis_job_public_payload(job: dict | None, db: Database | None = None) -> dict:
    if not job:
        return {"status": "not_found"}
    return {
        "job_id": job.get("job_id"),
        "components": db.list_pipeline_components(job['job_id']) if db else [],
        "listing_id": job.get("listing_id"),
        "status": job.get("status"),
        "stage": job.get("stage"),
        "attempts": job.get("attempts"),
        "max_attempts": job.get("max_attempts"),
        "error": job.get("error"),
        "result_item_id": job.get("result_item_id"),
        "created_at": job.get("created_at"),
        "updated_at": job.get("updated_at"),
        "started_at": job.get("started_at"),
        "completed_at": job.get("completed_at"),
    }


def _collect_listing_analysis_files(
    *,
    db: Database,
    settings: Settings,
    listing: dict,
    image_urls: list[str] | None = None,
) -> list[dict[str, object]]:
    raw_urls = image_urls if image_urls is not None else []
    if image_urls is None:
        listed_images = listing.get("listed_images") if isinstance(listing.get("listed_images"), list) else []
        raw_urls = [
            str(entry.get("p_img") or "").strip()
            for entry in listed_images
            if isinstance(entry, dict) and str(entry.get("p_img") or "").strip()
        ]
    if not raw_urls:
        images = listing.get("images") if isinstance(listing.get("images"), list) else []
        raw_urls = [str(url).strip() for url in images if isinstance(url, str) and url.strip()]
        image = listing.get("image")
        if isinstance(image, str) and image.strip() and image.strip() not in raw_urls:
            raw_urls.insert(0, image.strip())
    analysis = listing.get("analysis") if isinstance(listing.get("analysis"), dict) else {}
    generated_urls = {
        str(asset.get("image_url") or "").strip()
        for asset in (analysis.get("generated_assets") or [])
        if isinstance(asset, dict) and asset.get("synthetic") and str(asset.get("image_url") or "").strip()
    }
    raw_urls = [url for url in raw_urls if url not in generated_urls]
    source_item_id = str(listing.get("source_item_id") or "").strip() or None
    files: list[dict[str, object]] = []
    for idx, image_url in enumerate(raw_urls):
        try:
            resolved = _image_file_from_listing_url(
                db=db,
                settings=settings,
                url=image_url,
                index=idx,
                source_item_id=source_item_id,
            )
        except Exception as exc:
            log_json(
                "listing_analysis_image_resolve_error",
                listing_id=listing.get("listing_id"),
                image_url=image_url,
                error=str(exc),
            )
            resolved = None
        if resolved:
            files.append(resolved)
    deduped_files: list[dict[str, object]] = []
    seen_signatures: set[tuple[str, str]] = set()
    for entry in files:
        data = entry.get("data")
        if not isinstance(data, bytes):
            continue
        signature = (str(entry.get('source_url') or entry.get('filename') or ''), _image_content_hash(data))
        if signature in seen_signatures:
            continue
        seen_signatures.add(signature)
        deduped_files.append(entry)
    return _canonicalize_analysis_file_entries(deduped_files)[: settings.max_images_per_request]


def _remove_background_with_photoroom(
    raw: bytes,
    content_type: str,
    settings: Settings,
    *,
    transparent_background: bool = False,
) -> tuple[bytes, str, dict[str, object]]:
    api_key = (settings.photoroom_api_key or "").strip()
    debug: dict[str, object] = {
        "attempted": bool(settings.image_staging_photoroom_enabled and api_key),
        "status_code": None,
        "reason": None,
        "error": None,
        "endpoint": settings.photoroom_segment_url,
    }
    if not settings.image_staging_photoroom_enabled:
        return raw, content_type, {**debug, "reason": "disabled"}
    if not api_key:
        return raw, content_type, {**debug, "reason": "api_key_missing"}

    output_format = "png" if transparent_background else (settings.photoroom_output_format or "jpg").strip().lower()
    if output_format == "jpeg":
        output_format = "jpg"
    if output_format not in {"jpg", "png", "webp"}:
        output_format = "jpg"
    output_content_type = {
        "jpg": "image/jpeg",
        "png": "image/png",
        "webp": "image/webp",
    }[output_format]
    filename_ext = "jpg" if output_format == "jpg" else output_format
    data = {
        "format": output_format,
        "size": (settings.photoroom_output_size or "full").strip() or "full",
        "crop": "false",
        "despill": "false",
    }
    bg_color = "" if transparent_background else (settings.photoroom_background_color or "").strip()
    if bg_color:
        data["bg_color"] = bg_color

    try:
        with httpx.Client(timeout=settings.photoroom_timeout_s) as client:
            response = client.post(
                settings.photoroom_segment_url,
                headers={"x-api-key": api_key},
                data=data,
                files={"image_file": (f"upload.{filename_ext}", raw, content_type or "image/jpeg")},
            )
        debug["status_code"] = response.status_code
        response.raise_for_status()
        processed = response.content
        with Image.open(BytesIO(processed)) as result:
            result.verify()
        return processed, output_content_type, {
            **debug,
            "reason": "success",
            "format": output_format,
            "background_color": bg_color or None,
            "size": data["size"],
            "synthetic_shadow": False,
        }
    except Exception as exc:
        return raw, content_type, {
            **debug,
            "reason": "exception",
            "error": str(exc)[:500],
        }


def _composite_original_over_white(
    original: Image.Image,
    mask_image: Image.Image,
) -> tuple[bytes | None, dict[str, object]]:
    source = original.convert("RGBA")
    mask_rgba = mask_image.convert("RGBA")
    if mask_rgba.size != source.size:
        mask_rgba = mask_rgba.resize(source.size, Image.Resampling.LANCZOS)
    alpha = mask_rgba.getchannel("A")
    pixels = list(alpha.getdata())
    coverage = sum(1 for value in pixels if value > 20) / max(len(pixels), 1)
    if coverage < 0.03 or coverage > 0.97 or alpha.getbbox() is None:
        return None, {"reason": "invalid_mask_coverage", "coverage": round(coverage, 4)}

    # Only the mask is taken from the segmentation provider. Product RGB pixels,
    # canvas size, position, lighting, and texture all come from the original.
    source.putalpha(alpha)
    white = Image.new("RGBA", source.size, (255, 255, 255, 255))
    white.alpha_composite(source)
    output = BytesIO()
    white.convert("RGB").save(output, format="PNG", optimize=True)
    return output.getvalue(), {"reason": "success", "coverage": round(coverage, 4)}


def _replace_background_with_gemini(raw: bytes, content_type: str, settings: Settings) -> tuple[bytes, str, dict[str, object]]:
    model = (settings.image_staging_gemini_model or "gemini-2.5-flash-image").strip()
    api_key = (settings.gemini_api_key or "").strip()
    debug: dict[str, object] = {
        "attempted": bool(settings.image_staging_gemini_enabled and api_key),
        "status_code": None,
        "reason": None,
        "error": None,
        "model": model,
    }
    if not settings.image_staging_gemini_enabled:
        return raw, content_type, {**debug, "reason": "disabled"}
    if not api_key:
        return raw, content_type, {**debug, "reason": "api_key_missing"}

    prompt = (
        "BACKGROUND REPLACEMENT ONLY. Treat every pixel belonging to the product as a locked, read-only region. Replace only pixels "
        "outside the product boundary with a seamless solid pure white (#FFFFFF) ecommerce background. Copy the product from the "
        "source image without regenerating, redrawing, reconstructing, or interpreting it. The product must remain visually identical "
        "to the source at pixel level. Preserve its exact shape, dimensions, proportions, position, orientation, framing, crop, edges, "
        "colors, white balance, exposure, brightness, contrast, saturation, highlights, shadows, reflections, transparency, sharpness, "
        "focus, noise, grain, resolution, image quality, pattern, material, texture, stitching, hardware, straps, labels, logos, text, "
        "wear, damage, and imperfections. Do not relight, retouch, enhance, beautify, denoise, sharpen, upscale, smooth, repair, recolor, "
        "resize, reposition, rotate, crop, distort, or add or remove any part of the product. Do not invent obscured edges or details. "
        "Do not alter shadows or reflections that fall on the product. Retain an existing natural contact shadow only where necessary "
        "to avoid changing the product boundary; do not generate a new shadow. Do not add props, text, people, hands, mannequins, "
        "reflections, or decorative elements. Keep the original canvas dimensions and product placement. Return exactly one image."
    )
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    try:
        with httpx.Client(timeout=settings.image_staging_gemini_timeout_s) as client:
            response = client.post(
                endpoint,
                params={"key": api_key},
                json={
                    "contents": [{
                        "role": "user",
                        "parts": [
                            {"inline_data": {"mime_type": content_type or "image/jpeg", "data": base64.b64encode(raw).decode("ascii")}},
                            {"text": prompt},
                        ],
                    }],
                    "generationConfig": {"responseModalities": ["IMAGE"]},
                },
            )
        debug["status_code"] = response.status_code
        response.raise_for_status()
        payload = response.json()
        output_parts = (((payload.get("candidates") or [{}])[0].get("content") or {}).get("parts") or [])
        image_part = next(
            (part for part in reversed(output_parts) if isinstance(part, dict) and isinstance(part.get("inlineData") or part.get("inline_data"), dict)),
            None,
        )
        inline_data = (image_part or {}).get("inlineData") or (image_part or {}).get("inline_data") or {}
        encoded = inline_data.get("data")
        if not isinstance(encoded, str) or not encoded:
            return raw, content_type, {**debug, "reason": "no_generated_image"}
        generated_raw = base64.b64decode(encoded)
        generated_content_type = str(inline_data.get("mimeType") or inline_data.get("mime_type") or "image/png")
        with Image.open(BytesIO(generated_raw)) as generated_image:
            generated_image.verify()
        return generated_raw, generated_content_type, {
            **debug,
            "reason": "success",
            "prompt": prompt,
            "synthetic": True,
        }
    except Exception as exc:
        return raw, content_type, {
            **debug,
            "reason": "exception",
            "error": str(exc)[:500],
        }


def _apply_exif_orientation(raw: bytes, content_type: str) -> tuple[bytes, str, bool]:
    try:
        with Image.open(BytesIO(raw)) as src:
            orientation = src.getexif().get(274)
            if not orientation or orientation == 1:
                return raw, content_type, False
            transposed = ImageOps.exif_transpose(src)
            output_type = content_type or Image.MIME.get(src.format or "", "image/jpeg")
            output_type = output_type.lower()
            out = BytesIO()
            if output_type == "image/png":
                transposed.save(out, format="PNG")
                return out.getvalue(), "image/png", True
            if output_type == "image/webp":
                transposed.save(out, format="WEBP", quality=95)
                return out.getvalue(), "image/webp", True
            transposed.convert("RGB").save(out, format="JPEG", quality=95, optimize=True)
            return out.getvalue(), "image/jpeg", True
    except Exception:
        return raw, content_type, False


def _prepare_uploaded_image_for_storage(raw: bytes, content_type: str) -> tuple[bytes, str, dict[str, object]]:
    oriented_raw, oriented_content_type, orientation_applied = _apply_exif_orientation(raw, content_type or "image/jpeg")
    return oriented_raw, oriented_content_type, {
        "applied": orientation_applied,
        "provider": "exif_orientation",
        "exif_orientation_applied": orientation_applied,
        "background_staging": "deferred",
    }


def _stage_item_image(raw: bytes, content_type: str, settings: Settings) -> tuple[bytes, str, dict[str, object]]:
    if not settings.image_staging_enabled:
        return raw, content_type, {"applied": False, "reason": "disabled"}
    oriented_raw, oriented_content_type, orientation_applied = _apply_exif_orientation(raw, content_type or "image/jpeg")
    try:
        with Image.open(BytesIO(oriented_raw)) as src:
            src_rgba = src.convert("RGBA")
    except Exception:
        return raw, content_type, {"applied": False, "reason": "open_failed", "exif_orientation_applied": orientation_applied}

    # Generative background replacement can alter the product itself. Use a
    # segmentation provider only for its alpha mask and retain original pixels.
    gemini_debug: dict[str, object] = {"attempted": False, "reason": "disabled_for_product_fidelity"}
    photoroom_debug: dict[str, object] = {"attempted": False, "reason": "disabled"}
    if settings.image_staging_photoroom_enabled:
        photoroom_raw, _, photoroom_debug = _remove_background_with_photoroom(
            oriented_raw,
            oriented_content_type,
            settings,
            transparent_background=True,
        )
        if photoroom_debug.get("reason") == "success":
            try:
                with Image.open(BytesIO(photoroom_raw)) as mask_image:
                    composited, composite_debug = _composite_original_over_white(src_rgba, mask_image)
                if composited is not None:
                    return composited, "image/png", {
                        "applied": True,
                        "provider": "photoroom_mask_original_composite",
                        "synthetic": False,
                        "synthetic_shadow": False,
                        "product_pixels_preserved": True,
                        "exif_orientation_applied": orientation_applied,
                        "mask": composite_debug,
                        "gemini_edit": gemini_debug,
                        "photoroom": photoroom_debug,
                    }
                photoroom_debug["composite"] = composite_debug
            except Exception as exc:
                photoroom_debug["composite"] = {"reason": "exception", "error": str(exc)[:500]}

    # Listing display cleanup is Photoroom-only; condition segmentation is separate.
    return oriented_raw, oriented_content_type, {
        "applied": False,
        "provider": None,
        "reason": "no_staging_provider_succeeded",
        "synthetic_shadow": False,
        "exif_orientation_applied": orientation_applied,
        "photoroom": photoroom_debug,
        "gemini_edit": gemini_debug,
    }


def infer_category_from_item_profile(item_profile: dict[str, object] | None) -> str | None:
    if not isinstance(item_profile, dict):
        return None
    explicit_category = item_profile.get("category")
    if isinstance(explicit_category, str):
        normalized = explicit_category.strip().casefold()
        if normalized == "handbags":
            normalized = "handbag"
        if normalized in VALID_CATEGORIES:
            return normalized
    model_identification = item_profile.get("model_identification")
    if not isinstance(model_identification, dict):
        return None

    text_parts: list[str] = []
    name = model_identification.get("name")
    if isinstance(name, str):
        text_parts.append(name)
    attributes = model_identification.get("attributes")
    if isinstance(attributes, list):
        text_parts.extend(attr for attr in attributes if isinstance(attr, str))
    if not text_parts:
        return None

    text = " ".join(text_parts).casefold()
    shoes_terms = ("shoe", "boot", "sandal", "sneaker", "heel", "pump", "loafer", "mule")
    handbag_terms = ("handbag", "bag", "purse", "tote", "satchel", "crossbody", "clutch")
    clothes_terms = ("dress", "jacket", "coat", "shirt", "top", "jeans", "pants", "skirt", "blouse", "sweater")
    accessory_terms = (
        "accessory", "belt", "scarf", "shawl", "sunglasses", "glasses", "wallet", "card holder",
        "cardholder", "keychain", "key ring", "hat", "cap", "gloves", "tie", "jewelry", "bracelet",
        "necklace", "earrings", "ring",
    )

    if any(term in text for term in shoes_terms):
        return "shoes"
    if any(term in text for term in handbag_terms):
        return "handbag"
    if any(term in text for term in clothes_terms):
        return "clothes"
    if any(term in text for term in accessory_terms):
        return "accessories"
    return None


def infer_brand_from_item_profile(item_profile: dict[str, object] | None) -> tuple[str | None, float | None, str | None]:
    if not isinstance(item_profile, dict):
        return None, None, None
    candidate_brand = item_profile.get("candidate_brand")
    if isinstance(candidate_brand, str):
        brand = candidate_brand.strip()
        if brand:
            confidence = item_profile.get("confidence")
            try:
                conf = max(0.0, min(float(confidence), 1.0))
            except Exception:
                conf = None
            return brand, conf, "gpt_item_profile"

    label_ocr = item_profile.get("label_ocr") if isinstance(item_profile.get("label_ocr"), dict) else None
    if label_ocr:
        raw_confidence = label_ocr.get("confidence")
        try:
            confidence = float(raw_confidence)
            if confidence > 1.0:
                confidence = confidence / 5.0 if confidence <= 5.0 else confidence / 100.0
            confidence = max(0.0, min(confidence, 1.0))
        except Exception:
            confidence = 0.0
        brand = str(label_ocr.get("brand_text") or "").strip()
        raw_text = label_ocr.get("raw_visible_text")
        if isinstance(raw_text, list):
            raw_text_value = " ".join(str(part or "") for part in raw_text)
        else:
            raw_text_value = str(raw_text or "")
        if (
            confidence >= 0.85
            and brand
            and brand.casefold() not in {"unknown", "unclear", "null", "none", "n/a"}
            and brand.casefold() in raw_text_value.casefold()
        ):
            return brand, min(confidence, 0.9), "label_ocr"
    return None, None, None


def _coerce_positive_float(value: object) -> float | None:
    if isinstance(value, (int, float)):
        num = float(value)
        return num if num > 0 else None
    if isinstance(value, str):
        try:
            num = float(value.strip())
            return num if num > 0 else None
        except Exception:
            return None
    return None


def _extract_prices_from_text(value: object) -> list[float]:
    if not isinstance(value, str):
        return []
    nums = re.findall(r"\$?\s*(\d{1,6}(?:,\d{3})*(?:\.\d{1,2})?)", value)
    out: list[float] = []
    for n in nums:
        try:
            v = float(n.replace(",", ""))
            if v > 0:
                out.append(v)
        except Exception:
            continue
    return out


def _extract_retail_prices_from_text(value: object) -> list[float]:
    if not isinstance(value, str):
        return []
    patterns = [
        r"retail(?:\s+(?:price|value|reference|msrp))?[^$]{0,80}\$\s*(\d{1,6}(?:,\d{3})*(?:\.\d{1,2})?)",
        r"\$\s*(\d{1,6}(?:,\d{3})*(?:\.\d{1,2})?)[^.\n]{0,80}\bretail\b",
    ]
    values: list[float] = []
    for pattern in patterns:
        for match in re.findall(pattern, value, flags=re.IGNORECASE):
            try:
                price = float(str(match).replace(",", ""))
            except Exception:
                continue
            if price > 0:
                values.append(price)
    return values


def _retail_to_resale_factor_for_category(category: object) -> float:
    category_key = str(category or "").strip().casefold()
    if category_key == "handbag":
        return 0.88
    if category_key == "shoes":
        return 0.80
    if category_key == "clothes":
        return 0.72
    if category_key == "accessories":
        return 0.75
    return 0.80


def _condition_multiplier_for_retail_fallback(condition_grade: str | None) -> float:
    condition_key = str(condition_grade or "").strip()
    return {
        "NewWithTags": 1.10,
        "New": 1.00,
        "LikeNew": 0.90,
        "Good": 0.75,
        "Fair": 0.55,
        "Poor": 0.35,
    }.get(condition_key, 0.90)


def _visual_condition_pricing_multiplier(item_profile: dict[str, object]) -> tuple[float, dict[str, object]]:
    assessment = item_profile.get("visual_condition_assessment")
    if not isinstance(assessment, dict):
        return 1.0, {"applied": False}
    pricing_tier = str(assessment.get("pricing_tier") or "").strip().casefold()
    wear_level = str(assessment.get("wear_level") or "").strip().casefold()
    box_included = str(assessment.get("box_included") or "").strip().casefold()
    dust_bag_included = str(assessment.get("dust_bag_included") or "").strip().casefold()
    new_in_box_signal = str(assessment.get("new_in_box_signal") or "").strip().casefold()
    try:
        confidence = max(0.0, min(float(assessment.get("confidence")), 1.0))
    except Exception:
        confidence = 0.0

    multiplier = 1.0
    reasons: list[str] = []
    if confidence >= 0.55 and pricing_tier == "new_in_box":
        multiplier = 1.18
        reasons.append("new_in_box_pricing_tier")
    elif confidence >= 0.55 and pricing_tier == "pristine":
        multiplier = 1.10
        reasons.append("pristine_pricing_tier")

    if confidence >= 0.55 and wear_level == "pristine":
        multiplier = max(multiplier, 1.08)
        reasons.append("pristine_wear_level")
    if confidence >= 0.55 and box_included == "yes":
        multiplier += 0.04
        reasons.append("box_included")
    if confidence >= 0.55 and dust_bag_included == "yes":
        multiplier += 0.03
        reasons.append("dust_bag_included")
    if confidence >= 0.55 and new_in_box_signal == "yes":
        multiplier = max(multiplier, 1.18)
        reasons.append("new_in_box_signal")

    multiplier = min(multiplier, 1.18)
    if multiplier <= 1.0:
        return 1.0, {
            "applied": False,
            "pricing_tier": pricing_tier or "unclear",
            "confidence": round(confidence, 3),
        }
    return multiplier, {
        "applied": True,
        "multiplier": round(multiplier, 3),
        "pricing_tier": pricing_tier,
        "wear_level": wear_level,
        "box_included": box_included,
        "dust_bag_included": dust_bag_included,
        "new_in_box_signal": new_in_box_signal,
        "confidence": round(confidence, 3),
        "reasons": list(dict.fromkeys(reasons)),
        "evidence": assessment.get("evidence") if isinstance(assessment.get("evidence"), list) else [],
    }


def _is_nwt_or_full_set_label(value: object) -> bool:
    label = str(value or "").strip().casefold()
    if not label:
        return False
    phrases = (
        "nwt",
        "new with tags",
        "new-with-tags",
        "brand new with tags",
        "with tags",
        "tags/box",
        "nib",
        "new in box",
        "new-in-box",
        "full set",
        "full-set",
        "box and dust bag",
        "box/dust bag",
    )
    return any(phrase in label for phrase in phrases)


def _uses_nwt_or_full_set_language(value: object) -> bool:
    if isinstance(value, (dict, list)):
        text = json.dumps(value, ensure_ascii=True)
    else:
        text = str(value or "")
    return _is_nwt_or_full_set_label(text)


def _pricing_condition_label(value: object) -> str:
    """Resolve explicit condition labels, never substring-match New in Like New."""
    text = str(value or "").strip().casefold()
    text = text.replace("‑", "-").replace("–", "-")
    text = re.sub(r"\b(?:not|no|without)\s+(?:retail\s+)?(?:tags|nwt|new with tags)\b", "", text)
    text = re.sub(r"\b(?:no|does not include)\s+(?:full[- ]set/)?nwt(?:\s+(?:uplift|premium))?", "", text)
    if re.search(r"\bnot\b|\bno longer\b", text):
        return ""
    compact = re.sub(r"[\s_-]+", "", text)
    canonical = {**VALID_CONDITION_GRADES, "good": "Good", "fair": "Fair", "poor": "Poor"}
    if compact in canonical:
        return canonical[compact]
    grades = set()
    like_new = r"\blike[\s-]*new\b|\beuc\b|\bexcellent(?: used)? condition\b"
    if re.search(like_new, text):
        grades.add("LikeNew")
        text = re.sub(like_new, "", text)
    nwt = r"\bnew[\s-]+with[\s-]+tags\b|\bnwt\b|\bnew[\s-]+in[\s-]+box\b|\bnib\b"
    if re.search(nwt, text):
        grades.add("NewWithTags")
    elif re.search(r"\bnew\b|\bunused\b|\bunworn\b", text):
        grades.add("New")
    for grade in ("Good", "Fair", "Poor"):
        if re.search(rf"\b{grade.lower()}\b", text):
            grades.add(grade)
    return next(iter(grades)) if len(grades) == 1 else "Ambiguous" if grades else ""


def _pricing_row_condition(row: dict, *, primary: bool = False) -> str:
    explicit = row.get("condition_grade")
    declared = _pricing_condition_label(explicit) if explicit is not None else ""
    legacy = _pricing_condition_label(row.get("condition_assumption" if primary else "label"))
    if explicit is not None and declared not in {"NewWithTags", "New", "LikeNew", "Good", "Fair", "Poor"}:
        return ""
    if declared and legacy and declared != legacy:
        return ""
    return declared or legacy


def _select_breakdown_row(
    breakdown: object,
    *,
    condition_grade: str | None,
) -> tuple[float | None, float | None, float | None, str]:
    if not isinstance(breakdown, list):
        return None, None, None, "default"

    target = _pricing_condition_label(condition_grade)
    rows = [r for r in breakdown if isinstance(r, dict) and target
            and _pricing_row_condition(r) == target]
    if not rows:
        return None, None, None, "default"
    best = rows[0]
    label = str(best.get("label") or "default")
    est = _coerce_positive_float(best.get("estimated_price"))
    low = _coerce_positive_float(best.get("range_low"))
    high = _coerce_positive_float(best.get("range_high"))
    if est is None:
        values = _extract_prices_from_text(best.get("rationale"))
        if len(values) >= 2:
            low = low or min(values[0], values[1])
            high = high or max(values[0], values[1])
            est = round((low + high) / 2.0, 2) if low and high else None
        elif len(values) == 1:
            est = values[0]
    if est is None and low is not None and high is not None:
        est = round((low + high) / 2.0, 2)
    return est, low, high, label


async def retry_new_condition_pricing(item_profile, profiler, debug):
    """Retry only missing New pricing, retaining the original identification and bands."""
    if not isinstance(item_profile, dict):
        return
    if (item_profile.get("pricing_evidence_policy") or {}).get("status") == "needs_review":
        return
    primary = item_profile.get("resale_price_estimate")
    rows = item_profile.get("resale_price_breakdown") or []
    if isinstance(primary, dict) and _pricing_row_condition(primary, primary=True) == "New" and _coerce_positive_float(primary.get("estimated_price")):
        return
    if _select_breakdown_row(rows, condition_grade="New")[0] is not None:
        return
    reference = next((r for r in rows if isinstance(r, dict) and _pricing_row_condition(r) == "LikeNew"
                      and _select_breakdown_row([r], condition_grade="LikeNew")[0] is not None), None)
    if reference is None:
        return
    audit = {"provider": "openai", "reference_condition": "LikeNew", "requested_condition": "New", "status": "unavailable"}
    debug["condition_pricing_retry"] = audit
    try:
        result = await asyncio.to_thread(profiler.estimate_new_from_like_new, item_profile=item_profile, reference=reference)
        candidate = result.get("resale_price_estimate") if isinstance(result, dict) else None
        if not isinstance(candidate, dict) or _pricing_row_condition(candidate, primary=True) != "New" or not _coerce_positive_float(candidate.get("estimated_price")):
            audit["reason"] = "missing_or_mismatched_new_estimate"
            return
        if candidate.get("currency", "USD") != reference.get("currency", "USD"):
            audit["reason"] = "currency_mismatch"
            return
        candidate = dict(candidate)
        candidate["confidence"] = min(float(candidate.get("confidence") or 0.2), 0.2)
        item_profile["resale_price_estimate"] = candidate
        item_profile["condition_pricing_provenance"] = {**audit, "status": "estimated", "reference": reference}
        audit["status"] = "estimated"
    except Exception:
        audit["reason"] = "pricing_retry_failed"


def valuation_from_gpt_item_profile(
    item_profile: dict[str, object] | None,
    *,
    default_currency: str,
    condition_grade: str | None = None,
) -> dict[str, object] | None:
    if not isinstance(item_profile, dict):
        return None
    if (item_profile.get("pricing_evidence_policy") or {}).get("status") == "needs_review":
        return None

    resale = item_profile.get("resale_price_estimate")
    retail = item_profile.get("retail_price_estimate")
    resale_breakdown = item_profile.get("resale_price_breakdown")
    estimated_value = None
    range_low = None
    range_high = None
    pricing_row_label = "resale_price_estimate"
    target_condition = _pricing_condition_label(condition_grade)
    primary_condition = _pricing_row_condition(resale, primary=True) if isinstance(resale, dict) else ""
    if target_condition not in {"NewWithTags", "New", "LikeNew", "Good", "Fair", "Poor"}:
        return None
    if isinstance(resale, dict) and target_condition and primary_condition == target_condition:
        estimated_value = _coerce_positive_float(resale.get("estimated_price"))
    breakdown_estimated_value, breakdown_range_low, breakdown_range_high, breakdown_row_label = _select_breakdown_row(
        resale_breakdown,
        condition_grade=condition_grade,
    )
    if estimated_value is None:
        estimated_value = breakdown_estimated_value
        range_low = breakdown_range_low
        range_high = breakdown_range_high
        pricing_row_label = breakdown_row_label

    retail_reference = _coerce_positive_float(retail.get("estimated_price")) if isinstance(retail, dict) else None
    retail_derived = False
    visual_condition_adjustment: dict[str, object] = {"applied": False}
    if estimated_value is None and retail_reference is not None and not item_profile.get("pricing_evidence_policy"):
        factor = _retail_to_resale_factor_for_category(item_profile.get("category"))
        condition_multiplier = _condition_multiplier_for_retail_fallback(target_condition)
        if str(condition_grade or "").strip().casefold() == "new":
            visual_multiplier = 1.0
            visual_condition_adjustment = {
                "applied": False,
                "reason": "user_condition_new_excludes_new_with_tags_nib_full_set_premium",
            }
        else:
            visual_multiplier, visual_condition_adjustment = _visual_condition_pricing_multiplier(item_profile)
        estimated_value = retail_reference * factor * condition_multiplier * visual_multiplier
        range_low = estimated_value * 0.85
        range_high = estimated_value * 1.15
        pricing_row_label = "retail_price_estimate_resale_fallback"
        retail_derived = True
    if estimated_value is None:
        return None

    selected_pricing = resale if isinstance(resale, dict) else {}
    if pricing_row_label not in {"resale_price_estimate", "retail_price_estimate_resale_fallback"}:
        selected_pricing = next((row for row in resale_breakdown or []
                                 if isinstance(row, dict) and row.get("label") == pricing_row_label
                                 and _pricing_row_condition(row) == target_condition), {})
    confidence = selected_pricing.get("confidence")
    if retail_derived:
        retail_confidence = retail.get("confidence") if isinstance(retail, dict) else None
        try:
            confidence = min(float(retail_confidence), 0.35)
        except Exception:
            confidence = 0.35
    try:
        confidence_01 = max(0.0, min(float(confidence), 1.0))
    except Exception:
        confidence_01 = 0.5
    currency = (
        selected_pricing.get("currency")
        if isinstance(selected_pricing.get("currency"), str)
        else retail.get("currency")
        if isinstance(retail, dict) and isinstance(retail.get("currency"), str)
        else default_currency
    )

    return {
        "estimated_value": round(estimated_value, 2),
        "currency": currency,
        "range_low": round(range_low, 2) if isinstance(range_low, (int, float)) else None,
        "range_high": round(range_high, 2) if isinstance(range_high, (int, float)) else None,
        "confidence": round(confidence_01, 3),
        "basis": (
            "gpt_resale_estimate_primary"
            if pricing_row_label == "resale_price_estimate"
            else "gpt_retail_reference_resale_fallback"
            if pricing_row_label == "retail_price_estimate_resale_fallback"
            else "gpt_resale_breakdown_condition_selected"
        ),
        "comps_summary": {"count": 1, "source_breakdown": {"gpt_item_profile": 1}},
        "resale_market_value": round(estimated_value, 2),
        "retail_reference_value": round(retail_reference, 2) if retail_reference is not None else None,
        "selected_breakdown_label": pricing_row_label if pricing_row_label != "resale_price_estimate" else None,
        "visual_condition_adjustment": visual_condition_adjustment if retail_derived else {"applied": False},
        "condition_alignment": {"requested_condition": target_condition,
                                "primary_condition": primary_condition or None,
                                "primary_rejected": isinstance(resale, dict) and primary_condition != target_condition,
                                "selected_condition": target_condition},
        "condition_pricing_provenance": item_profile.get("condition_pricing_provenance"),
    }


def apply_gemini_grounded_retail_reference(
    item_profile: dict[str, object] | None,
    workflow_debug: object,
    item_profile_debug: dict[str, object],
) -> None:
    if not isinstance(item_profile, dict) or not isinstance(workflow_debug, dict):
        return
    retail = item_profile.get("retail_price_estimate")
    if isinstance(retail, dict) and _coerce_positive_float(retail.get("estimated_price")) is not None:
        return
    grounded_search = workflow_debug.get("grounded_search")
    prices = _extract_retail_prices_from_text(grounded_search)
    if not prices:
        return
    retail_reference = max(prices)
    item_profile["retail_price_estimate"] = {
        "estimated_price": retail_reference,
        "currency": "USD",
        "confidence": 0.35,
        "rationale": "Extracted from Gemini grounded retail evidence because structured retail pricing was missing.",
        "references": [],
    }
    item_profile_debug["retail_reference_extracted"] = {
        "applied": True,
        "estimated_price": round(retail_reference, 2),
        "source": "gemini_grounded_search",
    }


def normalize_category(value: str | None) -> str | None:
    if value is None:
        return None
    norm = value.strip().casefold()
    if norm == "handbags":
        norm = "handbag"
    if norm in {"accessory", "accessories"}:
        norm = "accessories"
    if norm not in VALID_CATEGORIES:
        raise HTTPException(status_code=400, detail="category must be clothes|shoes|handbag|accessories")
    return norm


def normalize_condition_grade(value: str | None) -> ConditionGrade | None:
    if value is None:
        return None
    norm = value.strip().replace("-", "").replace("_", "").replace(" ", "").casefold()
    if not norm:
        return None
    if norm not in VALID_CONDITION_GRADES:
        raise HTTPException(status_code=400, detail="user_condition must be NewWithTags|New|LikeNew")
    return VALID_CONDITION_GRADES[norm]  # type: ignore[return-value]


def normalize_item_size(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = " ".join(value.strip().split())
    if not cleaned:
        return None
    if len(cleaned) > 32:
        raise HTTPException(status_code=400, detail="item_size too long (max 32 chars)")
    return cleaned


def build_condition_warnings(user_condition: ConditionGrade | None, model_condition: ConditionGrade) -> list[str]:
    if user_condition is None:
        return []
    if user_condition in {"New", "LikeNew"} and model_condition not in {"New", "LikeNew"}:
        return [
            f"User marked item as {user_condition}, but model assessment suggests {model_condition}. Review wear/damage before listing."
        ]
    return []


def _has_receipt_like_upload(image_inputs: list[ImageInput]) -> bool:
    keywords = ("receipt", "invoice", "authentic", "certificate", "proof", "order")
    for img in image_inputs:
        name = (img.filename or "").casefold()
        hint = (img.role_hint or "").casefold()
        if any(k in name for k in keywords):
            return True
        if any(k in hint for k in keywords):
            return True
    return False


def build_auth_doc_warning(
    item_profile: dict[str, object] | None,
    image_inputs: list[ImageInput],
    *,
    brand_name: str,
) -> str | None:
    if not isinstance(item_profile, dict):
        return None
    expected = item_profile.get("expected_auth_docs")
    usually = ""
    docs_text = ""
    if isinstance(expected, dict):
        usually = str(expected.get("usually_provided") or "").strip().casefold()
        docs = expected.get("typical_documents")
        if isinstance(docs, list):
            cleaned = [d for d in docs if isinstance(d, str) and d.strip()]
            if cleaned:
                docs_text = f" (e.g., {', '.join(cleaned[:3])})"
    if not usually:
        usually = "unknown"

    if usually == "unknown":
        luxury_brands = {
            "louis vuitton", "chanel", "gucci", "prada", "hermes", "dior", "saint laurent",
            "celine", "fendi", "balenciaga", "bottega veneta", "jimmy choo", "valentino",
            "burberry", "loewe", "givenchy", "mcm",
        }
        if brand_name.strip().casefold() in luxury_brands:
            usually = "mixed"

    if usually not in {"yes", "mixed"}:
        return None
    receipt_present = str(item_profile.get("receipt_present") or "").strip().casefold()
    if _has_receipt_like_upload(image_inputs):
        return None
    if receipt_present == "yes":
        return None
    return (
        "For this brand/model, proof of purchase or authenticity documents are usually provided. "
        f"Upload an authenticity receipt image{docs_text} to improve valuation confidence."
    )


def build_valuation_service(settings: Settings, providers: list[str]) -> ValuationService:
    return ValuationService(
        ValuationConfig(
            enabled=settings.valuation_enabled,
            providers=providers or ["stub"],
            currency=settings.valuation_currency,
            min_comps=settings.valuation_min_comps,
            max_comps=settings.valuation_max_comps,
        )
    )


def enrich_analysis_with_firecrawl_agent(
    *,
    analysis_id: str,
    response_payload: dict,
    valuation_request: ValuationRequest,
    settings: Settings,
    db: Database,
) -> None:
    try:
        service = build_valuation_service(settings, ["firecrawl_agent"])
        result = service.evaluate(valuation_request, debug=True)
        serialized = service.serialize(result)
        serialized_debug = serialized.pop("_debug", {}) or {}

        response_payload = dict(response_payload)
        debug_payload = dict(response_payload.get("debug") or {})
        valuation_debug = dict(debug_payload.get("valuation") or {})

        valuation_debug["agent_enrichment"] = {
            "status": "completed" if result.estimated_value is not None else "empty",
            "valuation": serialized,
            "debug": serialized_debug,
        }
        debug_payload["valuation"] = valuation_debug
        response_payload["debug"] = debug_payload
        db.update_analysis_response(analysis_id, response_payload)
    except Exception as exc:
        response_payload = dict(response_payload)
        debug_payload = dict(response_payload.get("debug") or {})
        valuation_debug = dict(debug_payload.get("valuation") or {})
        valuation_debug["agent_enrichment"] = {
            "status": "error",
            "error": str(exc),
        }
        debug_payload["valuation"] = valuation_debug
        response_payload["debug"] = debug_payload
        db.update_analysis_response(analysis_id, response_payload)


@app.get("/v1/health", response_model=HealthResponse)
def health(db: Database = Depends(get_db)) -> HealthResponse:
    try:
        if db._pg is not None:
            ready = db.fetchone("SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'user_notifications' AND column_name = 'read_at'")
            if not ready:
                raise RuntimeError("notification_schema_not_ready")
        else:
            db.fetchall("SELECT read_at FROM user_notifications LIMIT 0")
    except Exception as exc:
        log_json("health_database_schema_failed", error_type=type(exc).__name__)
        raise HTTPException(status_code=503, detail="Database unavailable or schema not ready") from exc
    return HealthResponse(status="ok")


def _health_checked_at() -> str:
    return datetime.now(timezone.utc).isoformat()


def _dependency_health_check(
    name: str,
    status: str,
    *,
    started_at: float | None = None,
    message: str | None = None,
) -> DependencyHealthCheck:
    latency_ms = None
    if started_at is not None:
        latency_ms = round((time.perf_counter() - started_at) * 1000, 2)
    safe_message = str(message or "").strip() or None
    if safe_message and len(safe_message) > 240:
        safe_message = f"{safe_message[:237]}..."
    return DependencyHealthCheck(
        name=name,
        status=status,  # type: ignore[arg-type]
        latency_ms=latency_ms,
        message=safe_message,
        checked_at=_health_checked_at(),
    )


def _health_http_message(response: httpx.Response) -> str:
    return f"HTTP {response.status_code}: {response.text[:180]}"


def _check_database_health(db: Database) -> DependencyHealthCheck:
    started = time.perf_counter()
    try:
        db.execute("SELECT 1")
        return _dependency_health_check("database", "ok", started_at=started)
    except Exception as exc:
        return _dependency_health_check("database", "down", started_at=started, message=str(exc))


def _check_storage_health(settings: Settings, storage: Storage) -> DependencyHealthCheck:
    started = time.perf_counter()
    try:
        if settings.storage_backend == "s3":
            session = boto3.session.Session()
            client = session.client(
                "s3",
                region_name=settings.s3_region,
                endpoint_url=settings.s3_endpoint_url,
                aws_access_key_id=settings.s3_access_key_id,
                aws_secret_access_key=settings.s3_secret_access_key,
            )
            client.head_bucket(Bucket=settings.s3_bucket)
        else:
            Path(settings.local_storage_dir).mkdir(parents=True, exist_ok=True)
        return _dependency_health_check("storage", "ok", started_at=started)
    except Exception as exc:
        return _dependency_health_check("storage", "down", started_at=started, message=str(exc))


def _check_analysis_queue_health(settings: Settings, db: Database) -> DependencyHealthCheck:
    queue_url = str(settings.sqs_analysis_queue_url or "").strip()
    if not queue_url:
        return _dependency_health_check(
            "analysis_queue", "not_configured", message="SQS_ANALYSIS_QUEUE_URL missing"
        )

    started = time.perf_counter()
    try:
        attributes = boto3.client("sqs", region_name=settings.aws_region).get_queue_attributes(
            QueueUrl=queue_url,
            AttributeNames=[
                "ApproximateNumberOfMessages",
                "ApproximateNumberOfMessagesNotVisible",
                "ApproximateNumberOfMessagesDelayed",
            ],
        ).get("Attributes", {})
        visible = int(attributes.get("ApproximateNumberOfMessages") or 0)
        in_flight = int(attributes.get("ApproximateNumberOfMessagesNotVisible") or 0)
        delayed = int(attributes.get("ApproximateNumberOfMessagesDelayed") or 0)

        queued_jobs = db.list_listing_analysis_jobs(limit=200, status="queued")
        now = datetime.now(timezone.utc)
        queued_ages: list[int] = []
        for job in queued_jobs:
            raw_created_at = str(job.get("created_at") or "").strip()
            if not raw_created_at:
                continue
            try:
                created_at = datetime.fromisoformat(raw_created_at.replace("Z", "+00:00"))
                if created_at.tzinfo is None:
                    created_at = created_at.replace(tzinfo=timezone.utc)
                queued_ages.append(max(0, int((now - created_at).total_seconds())))
            except ValueError:
                continue
        oldest_queued_s = max(queued_ages, default=0)

        warning_age = settings.health_analysis_queue_age_warning_seconds
        timeout_age = settings.health_analysis_queue_timeout_seconds
        warning_depth = settings.health_analysis_queue_depth_warning
        if oldest_queued_s >= timeout_age:
            status = "down"
        elif oldest_queued_s >= warning_age or visible >= warning_depth:
            status = "degraded"
        else:
            status = "ok"
        return _dependency_health_check(
            "analysis_queue",
            status,
            started_at=started,
            message=(
                f"visible={visible} in_flight={in_flight} delayed={delayed} "
                f"queued_jobs={len(queued_jobs)} oldest_queued_s={oldest_queued_s} "
                f"warning_s={warning_age} timeout_s={timeout_age}"
            ),
        )
    except Exception as exc:
        return _dependency_health_check(
            "analysis_queue", "down", started_at=started, message=str(exc)
        )


def _check_openai_health(settings: Settings) -> DependencyHealthCheck:
    if not str(settings.openai_api_key or "").strip():
        return _dependency_health_check(
            "openai", "not_configured", message="OPENAI_API_KEY missing"
        )
    started = time.perf_counter()
    try:
        with httpx.Client(timeout=15.0) as client:
            response = client.post(
                "https://api.openai.com/v1/responses",
                headers={
                    "Authorization": f"Bearer {settings.openai_api_key}",
                    "Content-Type": "application/json",
                },
                json={"model": "gpt-5-nano", "input": "Return only OK."},
            )
        if response.status_code < 400:
            return _dependency_health_check("openai", "ok", started_at=started)
        status = "down" if response.status_code in {401, 403, 429} else "degraded"
        return _dependency_health_check(
            "openai", status, started_at=started, message=_health_http_message(response)
        )
    except Exception as exc:
        return _dependency_health_check("openai", "down", started_at=started, message=str(exc))


def _check_gemini_health(settings: Settings) -> DependencyHealthCheck:
    if not str(settings.gemini_api_key or "").strip():
        return _dependency_health_check(
            "gemini", "not_configured", message="GEMINI_API_KEY missing"
        )
    started = time.perf_counter()
    model = str(settings.gpt_item_profile_gemini_model or "gemini-3.8-flash").strip()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    try:
        with httpx.Client(timeout=15.0) as client:
            response = client.post(
                url,
                params={"key": settings.gemini_api_key},
                json={"contents": [{"parts": [{"text": "Return only OK."}]}]},
            )
        if response.status_code < 400:
            return _dependency_health_check("gemini", "ok", started_at=started)
        status = "down" if response.status_code in {400, 401, 403, 429} else "degraded"
        return _dependency_health_check(
            "gemini", status, started_at=started, message=_health_http_message(response)
        )
    except Exception as exc:
        return _dependency_health_check("gemini", "down", started_at=started, message=str(exc))


def _check_photoroom_health(settings: Settings) -> DependencyHealthCheck:
    if not settings.image_staging_photoroom_enabled:
        return _dependency_health_check(
            "photoroom", "not_configured", message="Photoroom staging disabled"
        )
    if not str(settings.photoroom_api_key or "").strip():
        return _dependency_health_check(
            "photoroom", "not_configured", message="PHOTOROOM_API_KEY missing"
        )
    if not settings.health_photoroom_live_probe_enabled:
        return _dependency_health_check(
            "photoroom", "ok", message="configured; live account probe disabled"
        )
    started = time.perf_counter()
    try:
        with httpx.Client(timeout=10.0) as client:
            response = client.get(
                settings.photoroom_account_url,
                headers={"x-api-key": settings.photoroom_api_key or ""},
            )
        if response.status_code < 400:
            payload = response.json()
            images = payload.get("images") if isinstance(payload, dict) else None
            available = images.get("available") if isinstance(images, dict) else None
            message = f"account reachable; images_available={available}" if available is not None else "account reachable"
            return _dependency_health_check("photoroom", "ok", started_at=started, message=message)
        status = "down" if response.status_code in {401, 403, 429} else "degraded"
        return _dependency_health_check(
            "photoroom",
            status,
            started_at=started,
            message=_health_http_message(response),
        )
    except Exception as exc:
        return _dependency_health_check("photoroom", "down", started_at=started, message=str(exc))


def _check_stripe_health(settings: Settings) -> DependencyHealthCheck:
    if not str(settings.stripe_secret_key or "").strip():
        return _dependency_health_check(
            "stripe", "not_configured", message="STRIPE_SECRET_KEY missing"
        )
    started = time.perf_counter()
    try:
        with httpx.Client(timeout=10.0) as client:
            response = client.get(
                "https://api.stripe.com/v1/balance",
                auth=(settings.stripe_secret_key or "", ""),
            )
        if response.status_code < 400:
            return _dependency_health_check("stripe", "ok", started_at=started)
        status = "down" if response.status_code in {401, 403} else "degraded"
        return _dependency_health_check(
            "stripe", status, started_at=started, message=_health_http_message(response)
        )
    except Exception as exc:
        return _dependency_health_check("stripe", "down", started_at=started, message=str(exc))


def _check_shippo_health(settings: Settings) -> DependencyHealthCheck:
    if not str(settings.shippo_api_key or "").strip():
        return _dependency_health_check(
            "shippo", "not_configured", message="SHIPPO_API_KEY missing"
        )
    started = time.perf_counter()
    try:
        with httpx.Client(timeout=10.0) as client:
            response = client.get(
                f"{settings.shippo_api_base_url.rstrip('/')}/carrier_accounts",
                headers={"Authorization": f"ShippoToken {settings.shippo_api_key}"},
                params={"page": 1, "results": 1},
            )
        if response.status_code < 400:
            return _dependency_health_check("shippo", "ok", started_at=started)
        status = "down" if response.status_code in {401, 403} else "degraded"
        return _dependency_health_check(
            "shippo", status, started_at=started, message=_health_http_message(response)
        )
    except Exception as exc:
        return _dependency_health_check("shippo", "down", started_at=started, message=str(exc))


def _google_places_headers(settings: Settings, field_mask: str) -> dict[str, str]:
    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": settings.google_places_api_key or "",
        "X-Goog-FieldMask": field_mask,
    }
    bundle_identifier = str(settings.google_places_ios_bundle_identifier or "").strip()
    if bundle_identifier:
        headers["X-Ios-Bundle-Identifier"] = bundle_identifier
    return headers


def _check_google_places_health(settings: Settings) -> DependencyHealthCheck:
    if not str(settings.google_places_api_key or "").strip():
        return _dependency_health_check(
            "google_places", "not_configured", message="GOOGLE_PLACES_API_KEY missing"
        )
    started = time.perf_counter()
    try:
        with httpx.Client(timeout=10.0) as client:
            response = client.post(
                settings.google_places_autocomplete_url,
                headers=_google_places_headers(settings, "suggestions.placePrediction.placeId"),
                json={"input": "2652 wildberry", "includedRegionCodes": ["us"]},
            )
        if response.status_code < 400:
            return _dependency_health_check("google_places", "ok", started_at=started)
        status = "down" if response.status_code in {400, 401, 403, 429} else "degraded"
        return _dependency_health_check(
            "google_places", status, started_at=started, message=_health_http_message(response)
        )
    except Exception as exc:
        return _dependency_health_check(
            "google_places", "down", started_at=started, message=str(exc)
        )


def _check_clerk_health(settings: Settings) -> DependencyHealthCheck:
    if not settings.clerk_enabled:
        return _dependency_health_check("clerk", "not_configured", message="Clerk disabled")
    if not str(settings.clerk_jwks_url or "").strip():
        return _dependency_health_check("clerk", "not_configured", message="CLERK_JWKS_URL missing")
    started = time.perf_counter()
    try:
        with httpx.Client(timeout=10.0) as client:
            response = client.get(settings.clerk_jwks_url or "")
        if response.status_code < 400:
            return _dependency_health_check("clerk", "ok", started_at=started)
        status = "down" if response.status_code in {401, 403, 404} else "degraded"
        return _dependency_health_check(
            "clerk", status, started_at=started, message=_health_http_message(response)
        )
    except Exception as exc:
        return _dependency_health_check("clerk", "down", started_at=started, message=str(exc))


def _check_email_health(settings: Settings) -> DependencyHealthCheck:
    provider = str(settings.email_provider or "auto").strip().lower()
    ses_configured = bool((settings.ses_from_email or "").strip())
    smtp_configured = bool(
        (settings.smtp_host or "").strip()
        and (settings.smtp_from_email or settings.ses_from_email or "").strip()
    )
    if provider == "ses" and not ses_configured:
        return _dependency_health_check("email", "not_configured", message="SES sender missing")
    if provider == "smtp" and not smtp_configured:
        return _dependency_health_check("email", "not_configured", message="SMTP host/from missing")
    if provider == "auto" and not (ses_configured or smtp_configured):
        return _dependency_health_check(
            "email", "not_configured", message="No email provider configured"
        )
    provider_to_probe = "ses" if provider == "ses" or (provider == "auto" and ses_configured) else "smtp"
    started = time.perf_counter()
    if provider_to_probe == "ses":
        try:
            region = str(settings.ses_region or settings.aws_region or "us-east-1").strip()
            session = boto3.session.Session(
                aws_access_key_id=(settings.ses_access_key_id or None),
                aws_secret_access_key=(settings.ses_secret_access_key or None),
                aws_session_token=(settings.ses_session_token or None),
                region_name=region,
            )
            client = ses_client(session, settings.ses_endpoint_url or None)
            quota = client.get_send_quota()
            max_24h = quota.get("Max24HourSend")
            sent_24h = quota.get("SentLast24Hours")
            return _dependency_health_check(
                "email",
                "ok",
                started_at=started,
                message=f"provider=ses sent_24h={sent_24h} max_24h={max_24h}",
            )
        except Exception as exc:
            return _dependency_health_check("email", "down", started_at=started, message=str(exc))
    try:
        host = str(settings.smtp_host or "").strip()
        with smtplib.SMTP(host, int(settings.smtp_port), timeout=15) as smtp:
            if settings.smtp_use_tls:
                smtp.starttls()
            if settings.smtp_username:
                smtp.login(settings.smtp_username, settings.smtp_password or "")
            smtp.noop()
        return _dependency_health_check("email", "ok", started_at=started, message="provider=smtp")
    except Exception as exc:
        return _dependency_health_check("email", "down", started_at=started, message=str(exc))


def _check_push_notification_health(settings: Settings) -> DependencyHealthCheck:
    if is_staging(settings):
        return _dependency_health_check("push_notifications", "not_configured", message="Live push health probes are disabled in staging")
    if not settings.expo_push_enabled:
        return _dependency_health_check("push_notifications", "not_configured", message="Expo push disabled")
    api_url = str(settings.expo_push_api_url or "").strip()
    if not api_url:
        return _dependency_health_check("push_notifications", "not_configured", message="EXPO_PUSH_API_URL missing")
    token = str(settings.expo_push_health_token or "").strip()
    if not token:
        return _dependency_health_check(
            "push_notifications",
            "not_configured",
            message="EXPO_PUSH_HEALTH_TOKEN missing; live delivery probe skipped",
        )
    if not _is_expo_push_token(token):
        return _dependency_health_check("push_notifications", "down", message="EXPO_PUSH_HEALTH_TOKEN is invalid")
    started = time.perf_counter()
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    access_token = str(settings.expo_push_access_token or "").strip()
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"
    try:
        with httpx.Client(timeout=settings.expo_push_timeout_s) as client:
            response = client.post(
                api_url,
                headers=headers,
                json={
                    "to": token,
                    "title": "JOUFT health check",
                    "body": "Push notification delivery probe.",
                    "data": {"type": "health-check"},
                },
            )
        if response.status_code >= 400:
            status = "down" if response.status_code in {401, 403, 429} else "degraded"
            return _dependency_health_check(
                "push_notifications",
                status,
                started_at=started,
                message=_health_http_message(response),
            )
        payload = response.json()
        ticket = payload.get("data") if isinstance(payload, dict) else None
        if isinstance(ticket, dict) and ticket.get("status") == "error":
            details = ticket.get("details") if isinstance(ticket.get("details"), dict) else {}
            return _dependency_health_check(
                "push_notifications",
                "down",
                started_at=started,
                message=str(details.get("error") or ticket.get("message") or "Expo ticket error"),
            )
        return _dependency_health_check("push_notifications", "ok", started_at=started)
    except Exception as exc:
        return _dependency_health_check("push_notifications", "down", started_at=started, message=str(exc))


@app.get("/v1/health/dependencies", response_model=DependencyHealthResponse)
def dependency_health(
    _: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
    storage: Storage = Depends(get_storage),
) -> DependencyHealthResponse:
    checks = [
        _check_database_health(db),
        _check_storage_health(settings, storage),
        _check_analysis_queue_health(settings, db),
        _check_openai_health(settings),
        _check_gemini_health(settings),
        _check_photoroom_health(settings),
        _check_stripe_health(settings),
        _check_shippo_health(settings),
        _check_google_places_health(settings),
        _check_clerk_health(settings),
        _check_email_health(settings),
    ]
    blocking_statuses = {check.status for check in checks if check.status != "not_configured"}
    if "down" in blocking_statuses:
        overall = "down"
    elif "degraded" in blocking_statuses:
        overall = "degraded"
    else:
        overall = "ok"
    return DependencyHealthResponse(status=overall, checks=checks)


@app.get("/")
def ui_index():
    return _spa_index_response()


@app.get("/request-access")
@app.get("/request-access/")
@app.get("/support")
@app.get("/support/")
def support_page():
    # Public help must remain reachable when someone cannot sign in.
    return _spa_index_response()


@app.get("/privacy")
def privacy_page():
    return _spa_index_response()


@app.get("/data-deletion")
@app.get("/data-deletion/")
def data_deletion_page():
    return _spa_index_response()


@app.get("/docs/listing-analysis")
@app.get("/docs/home")
@app.get("/docs/system-architecture")
def analysis_guide_page():
    # Only the authentication shell is public; document bytes require admin auth.
    return _spa_index_response()


@app.get("/v1/admin/docs/listing-analysis", response_class=HTMLResponse)
@app.get("/v1/admin/docs/home", response_class=HTMLResponse)
@app.get("/v1/admin/docs/system-architecture", response_class=HTMLResponse)
def admin_analysis_guide(request: Request, principal: AuthPrincipal = Depends(require_admin_user)):
    filename = {"home": "index.html", "system-architecture": "system-architecture-guide.html",
                "listing-analysis": "listing-analysis-guide.html"}[request.url.path.rsplit("/", 1)[-1]]
    guide = Path(__file__).resolve().parents[3] / "docs" / filename
    if not guide.is_file():
        raise HTTPException(status_code=404, detail="Analysis guide unavailable")
    content = guide.read_text(encoding="utf-8")
    if filename == "listing-analysis-guide.html":
        content = content.replace('<div class="top-actions">', '<div class="top-actions"><a href="/docs/home" target="_parent">Docs home</a>', 1)
    for local, hosted in {"index.html": "home", "system-architecture-guide.html": "system-architecture",
                          "listing-analysis-guide.html": "listing-analysis"}.items():
        content = content.replace(f'href="{local}"', f'href="/docs/{hosted}" target="_parent"')
    return HTMLResponse(content, headers={
        "Cache-Control": "private, no-store",
        "Vary": "Authorization",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow, noarchive",
        "Content-Security-Policy": "frame-ancestors 'self'",
    })


@app.get("/terms")
def terms_page():
    return _spa_index_response()


def _spa_index_response():
    index_path = STATIC_DIR / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=404, detail="UI not available")
    return FileResponse(index_path)


@app.get("/v1/version", response_model=VersionResponse)
def version(settings: Settings = Depends(get_settings)) -> VersionResponse:
    return VersionResponse(version=settings.version)


@app.get("/v1/me/profile-quiz", response_model=UserProfileQuizResponse)
def get_profile_quiz(
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    row = db.get_user_profile_quiz(principal.subject)
    if row is None:
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        blank_profile = UserProfileQuizResponse(
            owner_subject=principal.subject,
            first_name=None,
            last_name=None,
            email=None,
            gender=None,
            birthday=None,
            tops_size=None,
            dresses_size=None,
            bottoms_size=None,
            shoes_size=None,
            category_preferences=[],
            style_descriptors=[],
            jouft_goals=[],
            shipping_full_name=None,
            shipping_address_line1=None,
            shipping_address_line2=None,
            shipping_city=None,
            shipping_state=None,
            shipping_postal_code=None,
            shipping_country=None,
            shipping_email=None,
            shipping_phone=None,
            shipping_addresses=[],
            subscription_plan=None,
            subscription_billing_cycle=None,
            subscription_status=None,
            subscription_renewal_date=None,
            payment_methods=[],
            created_at=now,
            updated_at=now,
        )
        return UserProfileQuizResponse(**effective_profile(db, principal.subject, blank_profile.model_dump()))
    return UserProfileQuizResponse(**effective_profile(db, principal.subject, row))


@app.put("/v1/me/profile-quiz", response_model=UserProfileQuizResponse)
def put_profile_quiz(
    payload: UserProfileQuizUpdateRequest,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    existing = db.get_user_profile_quiz(principal.subject) or {}
    birthday = payload.birthday if "birthday" in payload.model_fields_set else existing.get("birthday")
    if not birthday:
        raise HTTPException(status_code=400, detail="Birthday is required. You must be at least 18 years old to use Jouft.")
    if birthday:
        try:
            born = date.fromisoformat(birthday)
        except ValueError:
            raise HTTPException(status_code=400, detail="Enter a valid birthday.")
        today = datetime.now(timezone.utc).date()
        age = today.year - born.year - ((today.month, today.day) < (born.month, born.day))
        if age < 18:
            raise HTTPException(status_code=400, detail="You must be at least 18 years old to use Jouft.")
    first_name = str(payload.first_name or "").strip()
    last_name = str(payload.last_name or "").strip()
    email = str(payload.email or "").strip().lower()
    if not first_name:
        raise HTTPException(status_code=400, detail="First name is required.")
    if not last_name:
        raise HTTPException(status_code=400, detail="Last name is required.")
    if not email:
        raise HTTPException(status_code=400, detail="Email address is required.")
    shipping_addresses_payload = [
        a.model_dump() if hasattr(a, "model_dump") else dict(a)
        for a in (payload.shipping_addresses or [])
    ]
    if not shipping_addresses_payload:
        legacy_has_shipping = any(
            bool((v or "").strip()) if isinstance(v, str) else bool(v)
            for v in (
                payload.shipping_full_name,
                payload.shipping_address_line1,
                payload.shipping_address_line2,
                payload.shipping_city,
                payload.shipping_state,
                payload.shipping_postal_code,
                payload.shipping_country,
            )
        )
        if legacy_has_shipping:
            shipping_addresses_payload = [{
                "label": "Primary",
                "full_name": payload.shipping_full_name,
                "address_line1": payload.shipping_address_line1,
                "address_line2": payload.shipping_address_line2,
                "city": payload.shipping_city,
                "state": payload.shipping_state,
                "postal_code": payload.shipping_postal_code,
                "country": payload.shipping_country,
                "is_default": True,
            }]
    for address in shipping_addresses_payload:
        # Blank optional address slots are allowed, but a real address needs an eligible state.
        meaningful = any(str(address.get(k) or '').strip() for k in ('address_line1', 'address_line2', 'city', 'state', 'postal_code'))
        country = str(address.get('country') or 'US').strip().upper()
        if meaningful or country != 'US':
            _require_standard_shipping_region(address)
            address['state'] = str(address.get('state') or '').strip().upper()
            address['country'] = 'US'
    primary_shipping = shipping_addresses_payload[0] if shipping_addresses_payload else {}
    saved = db.upsert_user_profile_quiz(
        owner_subject=principal.subject,
        username=payload.username,
        first_name=first_name,
        last_name=last_name,
        email=email,
        gender=payload.gender,
        birthday=birthday,
        tops_size=payload.tops_size,
        dresses_size=payload.dresses_size,
        bottoms_size=payload.bottoms_size,
        shoes_size=payload.shoes_size,
        category_preferences=payload.category_preferences,
        style_descriptors=payload.style_descriptors,
        jouft_goals=payload.jouft_goals,
        shipping_full_name=(
            primary_shipping.get("full_name")
            if isinstance(primary_shipping.get("full_name"), str)
            else payload.shipping_full_name
        ),
        shipping_address_line1=(
            primary_shipping.get("address_line1")
            if isinstance(primary_shipping.get("address_line1"), str)
            else payload.shipping_address_line1
        ),
        shipping_address_line2=(
            primary_shipping.get("address_line2")
            if isinstance(primary_shipping.get("address_line2"), str)
            else payload.shipping_address_line2
        ),
        shipping_city=(
            primary_shipping.get("city")
            if isinstance(primary_shipping.get("city"), str)
            else payload.shipping_city
        ),
        shipping_state=(
            primary_shipping.get("state")
            if isinstance(primary_shipping.get("state"), str)
            else payload.shipping_state
        ),
        shipping_postal_code=(
            primary_shipping.get("postal_code")
            if isinstance(primary_shipping.get("postal_code"), str)
            else payload.shipping_postal_code
        ),
        shipping_country=(
            primary_shipping.get("country")
            if isinstance(primary_shipping.get("country"), str)
            else payload.shipping_country
        ),
        shipping_email=(
            (payload.shipping_email or existing.get("shipping_email") or "").strip() or None
        ),
        shipping_phone=(
            ((payload.shipping_phone if "shipping_phone" in payload.model_fields_set else existing.get("shipping_phone")) or "").strip() or None
        ),
        shipping_addresses=shipping_addresses_payload,
        subscription_plan=existing.get("subscription_plan"),
        subscription_billing_cycle=existing.get("subscription_billing_cycle"),
        subscription_status=existing.get("subscription_status"),
        subscription_renewal_date=existing.get("subscription_renewal_date"),
        payment_methods=payload.payment_methods,
    )
    return UserProfileQuizResponse(**effective_profile(db, principal.subject, saved))


def _default_client_state(owner_subject: str) -> ClientStateResponse:
    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    return ClientStateResponse(
        owner_subject=owner_subject,
        alert_preferences={},
        liked_listing_ids=[],
        created_at=now,
        updated_at=now,
    )


@app.get("/v1/me/client-state", response_model=ClientStateResponse)
def get_client_state(
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    row = db.get_user_client_state(principal.subject)
    if row is None:
        return _default_client_state(principal.subject)
    return ClientStateResponse(**row)


@app.put("/v1/me/client-state", response_model=ClientStateResponse)
def put_client_state(
    payload: ClientStateUpdateRequest,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    existing = db.get_user_client_state(principal.subject) or {}
    saved = db.upsert_user_client_state(
        owner_subject=principal.subject,
        alert_preferences=(
            payload.alert_preferences
            if payload.alert_preferences is not None
            else dict(existing.get("alert_preferences") or {})
        ),
        liked_listing_ids=(
            payload.liked_listing_ids
            if payload.liked_listing_ids is not None
            else list(existing.get("liked_listing_ids") or [])
        ),
    )
    return ClientStateResponse(**saved)


@app.get("/v1/me/notifications")
def list_notifications(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    include_read: bool = False,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    items = db.list_user_notifications(principal.subject, limit=limit, offset=offset, include_read=include_read)
    return {
        "count": len(items),
        "has_more": len(items) == limit,
        "items": [UserNotificationResponse(**item).model_dump() for item in items],
    }


@app.patch("/v1/me/notifications/{notification_id}/read")
def mark_notification_read(notification_id: str, principal: AuthPrincipal = Depends(get_request_principal), db: Database = Depends(get_db)):
    if not db.mark_user_notification_read(principal.subject, notification_id):
        raise HTTPException(status_code=404, detail="Notification not found")
    return {"read": True}


@app.delete("/v1/me/notifications")
def clear_notifications(
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    # Legacy clients use DELETE as delivery acknowledgement. Retain history.
    unread = db.fetchall(f"SELECT notification_id FROM user_notifications WHERE owner_subject = {db.param} AND read_at IS NULL", (principal.subject,))
    for row in unread:
        db.mark_user_notification_read(principal.subject, str(row[0]))
    return {"deleted": len(unread)}


@app.delete("/v1/me/notifications/{notification_id}")
def delete_notification(
    notification_id: str,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    # Preserve notifications acknowledged by older mobile/web clients.
    db.mark_user_notification_read(principal.subject, notification_id)
    return {"deleted": True}


def _notification_category(notification_type: str) -> str:
    value = str(notification_type or "").lower()
    if value == "listing-liked":
        return "likes"
    if "shipping" in value:
        return "shipping"
    return "trades"


def _owner_allows_push_category(db: Database, owner_subject: str, category: str) -> bool:
    try:
        state = db.get_user_client_state(owner_subject) or {}
    except Exception:
        return True
    prefs = state.get("alert_preferences") if isinstance(state, dict) else None
    if not isinstance(prefs, dict):
        return True
    return bool(prefs.get(category, True))


def _is_expo_push_token(token: str) -> bool:
    s = str(token or "").strip()
    return (
        s.startswith("ExponentPushToken[")
        or s.startswith("ExpoPushToken[")
    ) and s.endswith("]")


def _send_expo_push_notification(*, db: Database, settings: Settings, notification: dict) -> str:
    from .item_value_privacy import item_value_text
    if not str(notification.get('type') or '').startswith(('subscription','payment')):
        notification={**notification,**{key:item_value_text(notification.get(key) or '') for key in ('title','body')}}
    if not settings.expo_push_enabled:
        return "skipped_push"
    owner_subject = str(notification.get("owner_subject") or "").strip()
    if not push_allowed(settings, owner_subject):
        return "skipped_staging_push"
    if not owner_subject:
        return "skipped_push"
    category = _notification_category(str(notification.get("type") or ""))
    if not _owner_allows_push_category(db, owner_subject, category):
        return "skipped_push"
    tokens = [token for token in db.list_user_push_tokens(owner_subject) if _is_expo_push_token(token)]
    if not tokens:
        return "skipped_push"
    messages = [
        {
            "to": token,
            "title": ("[STAGING] " if is_staging(settings) else "") + str(notification.get("title") or "Jouft notification"),
            "body": str(notification.get("body") or ""),
            "sound": "default",
            "data": {
                "notification_id": str(notification.get("notification_id") or ""),
                "type": str(notification.get("type") or ""),
                "entity_id": str(notification.get("entity_id") or ""),
                "action_tab": str(notification.get("action_tab") or ""),
            },
        }
        for token in tokens
    ]
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    access_token = str(settings.expo_push_access_token or "").strip()
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"
    try:
        with httpx.Client(timeout=settings.expo_push_timeout_s) as client:
            response = client.post(str(settings.expo_push_api_url), headers=headers, json=messages)
        if response.status_code >= 400:
            log_json(
                "expo_push_failed",
                owner_subject=owner_subject,
                status_code=response.status_code,
                response=response.text[:500],
            )
            return "rejected_push_rate_limit" if response.status_code == 429 else "unknown_push_http"
        payload = response.json()
        tickets = payload.get("data") if isinstance(payload, dict) else None
        if isinstance(tickets, dict):
            tickets = [tickets]
        if not isinstance(tickets, list) or len(tickets) != len(tokens):
            return "unknown_push_response"
        had_error = False
        for token, ticket in zip(tokens, tickets):
            if not isinstance(ticket, dict) or ticket.get("status") not in {"ok", "error"}:
                had_error = True
                continue
            if ticket.get("status") == "error":
                had_error = True
                details = ticket.get("details") if isinstance(ticket.get("details"), dict) else {}
                error = str(details.get("error") or ticket.get("message") or "")
                log_json("expo_push_ticket_error", owner_subject=owner_subject, error=error[:300])
                if error == "DeviceNotRegistered":
                    db.disable_user_push_token(token)
        if had_error:
            return "unknown_push_partial"
    except Exception as exc:
        log_json("expo_push_exception", owner_subject=owner_subject, error_type=type(exc).__name__)
        return "unknown_push"
    return "sent_push"


def _create_user_notification_and_push(
    *,
    db: Database,
    settings: Settings,
    notification_id: str,
    owner_subject: str,
    actor_subject: str | None,
    type: str,
    title: str,
    body: str,
    entity_id: str | None = None,
    action_tab: str | None = None,
    event_key: str | None = None,
) -> dict:
    from .notification_delivery import record_notification, drain
    key, notification = record_notification(db, dict(notification_id=notification_id,
        owner_subject=owner_subject, actor_subject=actor_subject, type=type, title=title,
        body=body, entity_id=entity_id, action_tab=action_tab), source_key=event_key)
    drain(db, settings, only_event=key)
    return notification


@app.get('/v1/admin/notification-deliveries')
def admin_notification_deliveries(state: str = Query('unknown', pattern='^(unknown|failed|expired|pending|sent|skipped|suppressed|sending|batched)$'), principal: AuthPrincipal = Depends(require_admin_user), db: Database = Depends(get_db)):
    counts = db.fetchall("SELECT state,channel,COUNT(*) FROM notification_deliveries GROUP BY state,channel")
    attempts = db.fetchall(f"SELECT event_id,owner_subject,channel,attempts,last_result,updated_at FROM notification_deliveries WHERE state={db.param} ORDER BY updated_at DESC LIMIT 100",(state,))
    db.commit()
    return {'counts': [{'state':r[0],'channel':r[1],'count':r[2]} for r in counts],
            'deliveries': [dict(zip(['event_id','owner_subject','channel','attempts','last_result','updated_at'],r)) for r in attempts]}


@app.post("/v1/me/push-token")
def register_push_token(
    payload: PushTokenRegisterRequest,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    token = str(payload.token or "").strip()
    if not _is_expo_push_token(token):
        raise HTTPException(status_code=400, detail="Invalid Expo push token")
    record = db.upsert_user_push_token(
        owner_subject=principal.subject,
        token=token,
        device_id=(payload.device_id.strip() if isinstance(payload.device_id, str) and payload.device_id.strip() else None),
        platform=(payload.platform.strip() if isinstance(payload.platform, str) and payload.platform.strip() else None),
    )
    return {"registered": True, "token": record["token"], "platform": record.get("platform")}


@app.delete("/v1/me/push-token")
def unregister_push_token(
    payload: PushTokenRegisterRequest,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    token = str(payload.token or "").strip()
    deleted = db.delete_user_push_token(principal.subject, token) if token else False
    return {"deleted": deleted}


@app.post("/v1/listings/{listing_id}/like")
def like_listing(
    listing_id: str,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    listing = db.get_listing_by_id(listing_id)
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    owner_subject = str(listing.get("owner_subject") or "").strip()
    if not owner_subject:
        raise HTTPException(status_code=409, detail="Listing owner is unavailable")
    if owner_subject == principal.subject:
        return {"created": False, "reason": "own_listing"}
    title = str(listing.get("title") or "your listing").strip() or "your listing"
    notification = _create_user_notification_and_push(
        db=db,
        settings=settings,
        notification_id=str(uuid.uuid4()),
        owner_subject=owner_subject,
        actor_subject=principal.subject,
        type="listing-liked",
        title="Listing liked",
        body=f"Someone liked {title}.",
        entity_id=listing_id,
        action_tab="marketplace",
    )
    return {"created": True, "notification": UserNotificationResponse(**notification).model_dump()}


@app.get("/v1/me/transactions")
def list_my_transactions(
    starting_after: str | None = None,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    from .payment_history import card_transactions
    return card_transactions(db, settings, principal.subject, starting_after)


@app.get("/v1/me/payment-methods", response_model=PaymentMethodListResponse)
def list_payment_methods(
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    return PaymentMethodListResponse(items=[PaymentMethodResponse(**m) for m in db.list_payment_methods(principal.subject)])


@app.post("/v1/me/payment-methods", response_model=PaymentMethodResponse)
def create_payment_method(
    payload: PaymentMethodCreateRequest,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    raise HTTPException(
        status_code=400,
        detail="Manual payment method creation is disabled. Use Stripe setup checkout and Stripe sync endpoints.",
    )


@app.post("/v1/me/payment-methods/stripe/attach", response_model=PaymentMethodResponse)
def attach_stripe_payment_method(
    payload: StripeAttachPaymentMethodRequest,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    secret_key = (settings.stripe_secret_key or "").strip()
    if not secret_key:
        raise HTTPException(status_code=400, detail="Stripe not configured on server")
    stripe_pm_id = (payload.payment_method_id or "").strip()
    if not stripe_pm_id:
        raise HTTPException(status_code=400, detail="payment_method_id is required")

    customer_id = db.get_stripe_customer_id(principal.subject)
    if not customer_id:
        raise HTTPException(status_code=400, detail="Stripe customer not initialized. Create setup intent first.")
    try:
        with httpx.Client(timeout=10.0) as client:
            attach_resp = client.post(
                f"https://api.stripe.com/v1/payment_methods/{stripe_pm_id}/attach",
                data={"customer": customer_id},
                auth=(secret_key, ""),
            )
            if attach_resp.status_code >= 400 and "already attached" not in (attach_resp.text or "").lower():
                raise HTTPException(status_code=502, detail="Stripe payment method attach failed")
            pm_resp = client.get(
                f"https://api.stripe.com/v1/payment_methods/{stripe_pm_id}",
                auth=(secret_key, ""),
            )
            if pm_resp.status_code >= 400:
                raise HTTPException(status_code=502, detail="Stripe payment method lookup failed")
            pm = pm_resp.json()
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=502, detail="Stripe unavailable")

    pm_type = str(pm.get("type") or "card")
    card = pm.get("card") if isinstance(pm.get("card"), dict) else {}
    wallet = card.get("wallet") if isinstance(card, dict) and isinstance(card.get("wallet"), dict) else {}
    method_type = "apple_pay" if (wallet.get("type") == "apple_pay") else "card"
    brand = str(card.get("brand") or "").strip() or None
    last4 = str(card.get("last4") or "").strip() or None
    exp_month = int(card.get("exp_month")) if isinstance(card.get("exp_month"), int) else None
    exp_year = int(card.get("exp_year")) if isinstance(card.get("exp_year"), int) else None
    label = ("Apple Pay" if method_type == "apple_pay" else (brand.title() if brand else "Card"))
    if last4:
        label = f"{label} •••• {last4}"
    billing = pm.get("billing_details") if isinstance(pm.get("billing_details"), dict) else {}
    email = str(billing.get("email") or "").strip() or None

    method = db.create_payment_method(
        payment_method_id=f"pm-local-{uuid.uuid4()}",
        owner_subject=principal.subject,
        provider="stripe",
        method_type=method_type if pm_type == "card" else "card",
        label=label,
        last4=last4,
        brand=brand,
        exp_month=exp_month,
        exp_year=exp_year,
        email=email,
        provider_token=stripe_pm_id,
        is_default=payload.is_default,
    )
    return PaymentMethodResponse(**method)


@app.delete("/v1/me/payment-methods/{payment_method_id}")
def delete_payment_method(
    payment_method_id: str,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    existing = db.get_payment_method(principal.subject, payment_method_id)
    if existing is None:
        raise HTTPException(status_code=404, detail="Payment method not found")

    provider = str(existing.get("provider") or "").strip().lower()
    provider_token = str(existing.get("provider_token") or "").strip()
    secret_key = (settings.stripe_secret_key or "").strip()
    if provider == "stripe" and provider_token and secret_key:
        try:
            with httpx.Client(timeout=10.0) as client:
                detach_resp = client.post(
                    f"https://api.stripe.com/v1/payment_methods/{provider_token}/detach",
                    auth=(secret_key, ""),
                )
            if detach_resp.status_code >= 400:
                payload = detach_resp.json() if detach_resp.content else {}
                code = (
                    payload.get("error", {}).get("code")
                    if isinstance(payload, dict) and isinstance(payload.get("error"), dict)
                    else None
                )
                # If already detached/missing in Stripe, continue local delete.
                if code not in {"resource_missing", "payment_method_unexpected_state"}:
                    raise HTTPException(status_code=502, detail="Failed to detach payment method in Stripe")
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(status_code=502, detail="Stripe unavailable while deleting payment method")

    deleted = db.delete_payment_method(principal.subject, payment_method_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Payment method not found")
    return {"status": "deleted"}


@app.post("/v1/me/payment-methods/{payment_method_id}/default", response_model=PaymentMethodResponse)
def set_default_payment_method(
    payment_method_id: str,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    method = db.set_default_payment_method(principal.subject, payment_method_id)
    if method is None:
        raise HTTPException(status_code=404, detail="Payment method not found")
    return PaymentMethodResponse(**method)


def _stripe_error_detail(response: httpx.Response, fallback: str) -> str:
    try:
        payload = response.json()
        message = str(payload.get("error", {}).get("message") or "").strip()
        if message:
            return f"{fallback}: {message}"
    except Exception:
        pass
    return fallback


def _date_from_stripe_epoch(value: object) -> str | None:
    if not isinstance(value, int) or value <= 0:
        return None
    try:
        return datetime.fromtimestamp(value, tz=timezone.utc).date().isoformat()
    except Exception:
        return None


def _is_expired_payment_method(method: dict | None) -> bool:
    if not method:
        return False
    try:
        exp_month = int(method.get("exp_month") or 0)
        exp_year = int(method.get("exp_year") or 0)
    except Exception:
        return False
    if exp_month < 1 or exp_month > 12 or exp_year < 1:
        return False
    now = datetime.now(timezone.utc)
    return exp_year < now.year or (exp_year == now.year and exp_month < now.month)


def _subscription_status_has_entitlement(status: str | None) -> bool:
    return str(status or "").strip().lower() in {"active", "trialing", "free", "canceling"}


def _subject_has_subscription_entitlement(db: Database, subject: str) -> bool:
    if active_grant(db, subject):
        return True
    billing = db.get_billing_profile(subject) or {}
    profile = db.get_user_profile_quiz(subject) or {}
    plan = str(billing.get("subscription_plan") or profile.get("subscription_plan") or "").strip()
    status = str(billing.get("subscription_status") or profile.get("subscription_status") or "").strip()
    if plan == "free":
        return True
    return bool(plan and _subscription_status_has_entitlement(status))


def _require_subscription_entitlement(db: Database, principal: AuthPrincipal) -> None:
    if principal.auth_type != "clerk":
        return
    if not _subject_has_subscription_entitlement(db, principal.subject):
        raise HTTPException(
            status_code=402,
            detail="An active subscription is required. Update payment details or choose a plan in Profile.",
        )


def _stripe_signature_is_valid(*, payload: bytes, signature_header: str, secret: str, tolerance_seconds: int = 300) -> bool:
    parts: dict[str, list[str]] = {}
    for item in signature_header.split(","):
        if "=" not in item:
            continue
        key, value = item.split("=", 1)
        parts.setdefault(key, []).append(value)
    timestamp_raw = next(iter(parts.get("t") or []), "")
    signatures = parts.get("v1") or []
    if not timestamp_raw or not signatures:
        return False
    try:
        timestamp = int(timestamp_raw)
    except ValueError:
        return False
    if abs(int(time.time()) - timestamp) > tolerance_seconds:
        return False
    signed_payload = f"{timestamp}.{payload.decode('utf-8')}".encode("utf-8")
    expected = hmac.new(secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()
    return any(hmac.compare_digest(expected, sig) for sig in signatures)


def _subscription_plan_cycle_from_metadata(subscription: dict, existing: dict | None = None) -> tuple[str | None, str | None]:
    metadata = subscription.get("metadata") if isinstance(subscription.get("metadata"), dict) else {}
    plan = str(metadata.get("plan") or "").strip() or None
    cycle = str(metadata.get("billing_cycle") or "").strip() or None
    if existing:
        plan = plan or (str(existing.get("subscription_plan") or "").strip() or None)
        cycle = cycle or (str(existing.get("subscription_billing_cycle") or "").strip() or None)
    return plan, cycle


def _reconcile_subscription_state(
    db: Database,
    *,
    owner_subject: str,
    stripe_subscription_id: str | None,
    subscription_plan: str | None,
    subscription_billing_cycle: str | None,
    subscription_status: str,
    subscription_renewal_date: str | None,
) -> None:
    db.set_billing_subscription(
        owner_subject,
        stripe_subscription_id=stripe_subscription_id,
        subscription_plan=subscription_plan,
        subscription_billing_cycle=subscription_billing_cycle,
        subscription_status=subscription_status,
        subscription_renewal_date=subscription_renewal_date,
    )
    db.update_profile_subscription(
        owner_subject,
        subscription_plan=subscription_plan,
        subscription_billing_cycle=subscription_billing_cycle,
        subscription_status=subscription_status,
        subscription_renewal_date=subscription_renewal_date,
    )


def _billing_profile_for_stripe_object(db: Database, obj: dict) -> dict | None:
    subscription_id = str(obj.get("subscription") or obj.get("id") or "").strip()
    if subscription_id.startswith("sub_"):
        by_subscription = db.get_billing_profile_by_stripe_subscription_id(subscription_id)
        if by_subscription:
            return by_subscription
    customer_id = str(obj.get("customer") or "").strip()
    if customer_id:
        return db.get_billing_profile_by_stripe_customer_id(customer_id)
    return None


def _send_subscription_billing_email_if_configured(
    *,
    settings: Settings,
    db: Database,
    owner_subject: str,
    kind: str,
    plan: str | None = None,
    invoice_url: str | None = None,
) -> str:
    profile = db.get_user_profile_quiz(owner_subject) or {}
    recipient = email_recipient(settings, profile.get("email") or profile.get("shipping_email"))
    if not recipient:
        return "skipped_no_recipient"
    customer_name = str(profile.get("first_name") or "there").strip() or "there"
    plan_label = str(SUBSCRIPTION_PLANS.get(str(plan or ""), {}).get("label") or "your JOUFT plan")
    profile_url = _absolute_public_url(settings.public_app_url, "/?tab=profile")
    notification_from_email = str(settings.notification_from_email or "").strip()

    if kind == "payment_failed":
        subject = "Payment failed for your JOUFT subscription"
        heading = "Payment could not be processed"
        summary = (
            f"We could not process the renewal payment for {plan_label}. "
            "This can happen when a card expires, is replaced, or requires bank verification."
        )
        action = "Please update your payment method in Profile to keep your JOUFT access active."
        cta_label = "Update Payment Method"
    elif kind == "payment_recovered":
        subject = "Your JOUFT payment was processed"
        heading = "Subscription payment processed"
        summary = f"Your payment for {plan_label} was processed successfully."
        action = "Your JOUFT subscription access is active again."
        cta_label = "View Subscription"
    elif kind == "renewal_upcoming":
        subject = "Upcoming JOUFT subscription renewal"
        heading = "Your subscription will renew soon"
        summary = f"Your {plan_label} subscription is scheduled to renew using your saved payment method."
        action = "Review your plan or cancel online from Profile before the renewal is processed."
        cta_label = "Manage Subscription"
    elif kind == "authorization_confirmation":
        subject = "Your JOUFT subscription authorization"
        heading = "Subscription confirmed"
        summary = f"You authorized recurring billing for {plan_label}."
        action = "Your authorization and the applicable Terms version are retained in Profile. You can cancel online at any time."
        cta_label = "View Authorization"
    else:
        return "skipped_unknown_kind"

    text_body = (
        f"Hi {customer_name},\n\n"
        f"{summary}\n\n"
        f"{action}\n\n"
        + (f"Profile: {profile_url}\n" if profile_url else "")
        + (f"Stripe invoice: {invoice_url}\n" if invoice_url else "")
    )
    invoice_html = (
        f'<p style="font-size:14px;line-height:1.5;margin:16px 0 0;"><a href="{html_escape(invoice_url)}" style="color:#64141f;">View Stripe invoice</a></p>'
        if invoice_url
        else ""
    )
    cta_html = (
        f'<a href="{html_escape(profile_url)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;text-transform:uppercase;letter-spacing:2px;font-size:13px;font-weight:700;padding:14px 18px;">{html_escape(cta_label)}</a>'
        if profile_url
        else ""
    )
    html_body = f"""<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f8f4ee;color:#111827;font-family:Arial,Helvetica,sans-serif;">
    <div style="max-width:640px;margin:0 auto;padding:28px 20px;">
      <div style="font-family:Georgia,'Times New Roman',serif;font-size:42px;letter-spacing:4px;color:#64141f;">JOUFT</div>
      <div style="font-size:13px;letter-spacing:5px;text-transform:uppercase;color:#7c7269;margin:4px 0 24px;">AI Luxury Exchange</div>
      <div style="background:#fff;border:1px solid #ded6cc;padding:24px;">
        <p style="margin:0 0 18px;font-size:16px;line-height:1.5;">Hi {html_escape(customer_name)},</p>
        <h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:30px;font-weight:400;color:#111827;">{html_escape(heading)}</h1>
        <p style="font-size:16px;line-height:1.55;color:#4b5563;margin:0 0 16px;">{html_escape(summary)}</p>
        <p style="font-size:16px;line-height:1.55;color:#4b5563;margin:0 0 22px;">{html_escape(action)}</p>
        {cta_html}
        {invoice_html}
      </div>
    </div>
  </body>
</html>"""

    def _send_via_ses(recipient_email: str) -> str:
        from_email = str(notification_from_email or settings.ses_from_email or settings.smtp_from_email or "").strip()
        region = str(settings.ses_region or settings.aws_region or "us-east-1").strip()
        if not from_email:
            return "skipped_ses_not_configured"
        try:
            session = boto3.session.Session(
                aws_access_key_id=(settings.ses_access_key_id or None),
                aws_secret_access_key=(settings.ses_secret_access_key or None),
                aws_session_token=(settings.ses_session_token or None),
                region_name=region,
            )
            client = ses_client(session, settings.ses_endpoint_url or None)
            client.send_email(
                Source=from_email,
                Destination={"ToAddresses": [recipient_email]},
                Message={
                    "Subject": {"Data": subject, "Charset": "UTF-8"},
                    "Body": {
                        "Text": {"Data": text_body, "Charset": "UTF-8"},
                        "Html": {"Data": html_body, "Charset": "UTF-8"},
                    },
                },
            )
            return "sent_ses"
        except Exception as exc:
            log_json(
                "subscription_billing_email_ses_failed",
                owner_subject=owner_subject,
                kind=kind,
                recipient=recipient_email,
                error=str(exc)[:300],
            )
            return "failed_ses"

    def _send_via_smtp(recipient_email: str) -> str:
        host = str(settings.smtp_host or "").strip()
        from_email = str(notification_from_email or settings.smtp_from_email or settings.ses_from_email or "").strip()
        if not host or not from_email:
            return "skipped_smtp_not_configured"
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = from_email
        msg["To"] = recipient_email
        msg.set_content(text_body)
        msg.add_alternative(html_body, subtype="html")
        try:
            with smtplib.SMTP(host, int(settings.smtp_port), timeout=20) as smtp:
                if settings.smtp_use_tls:
                    smtp.starttls()
                if settings.smtp_username:
                    smtp.login(settings.smtp_username, settings.smtp_password or "")
                smtp.send_message(msg)
            return "sent_smtp"
        except Exception as exc:
            log_json(
                "subscription_billing_email_smtp_failed",
                owner_subject=owner_subject,
                kind=kind,
                recipient=recipient_email,
                error=type(exc).__name__,
            )
            return "failed_smtp"

    provider = str(settings.email_provider or "auto").strip().lower()
    if provider == "ses":
        result = _send_via_ses(recipient)
    elif provider == "smtp":
        result = _send_via_smtp(recipient)
    else:
        result = _send_via_ses(recipient)
        if result != "sent_ses":
            smtp_result = _send_via_smtp(recipient)
            result = smtp_result if smtp_result == "sent_smtp" else result
    log_json(
        "subscription_billing_email_attempt",
        owner_subject=owner_subject,
        kind=kind,
        email_status=result,
    )
    return result


def _handle_stripe_subscription_webhook(db: Database, subscription: dict, *, deleted: bool = False) -> dict:
    existing = _billing_profile_for_stripe_object(db, subscription)
    metadata = subscription.get("metadata") if isinstance(subscription.get("metadata"), dict) else {}
    owner_subject = str(metadata.get("owner_subject") or (existing or {}).get("owner_subject") or "").strip()
    if not owner_subject:
        return {"reconciled": False, "reason": "owner_not_found"}
    plan, cycle = _subscription_plan_cycle_from_metadata(subscription, existing)
    status = "canceled" if deleted else str(subscription.get("status") or "").strip().lower()
    if not status:
        status = "canceled" if deleted else "unknown"
    if bool(subscription.get("cancel_at_period_end")) and status in {"active", "trialing"}:
        status = "canceling"
    _reconcile_subscription_state(
        db,
        owner_subject=owner_subject,
        stripe_subscription_id=str(subscription.get("id") or (existing or {}).get("stripe_subscription_id") or "").strip() or None,
        subscription_plan=plan,
        subscription_billing_cycle=cycle,
        subscription_status=status,
        subscription_renewal_date=_date_from_stripe_epoch(subscription.get("current_period_end")),
    )
    return {"reconciled": True, "owner_subject": owner_subject, "status": status}


def _handle_stripe_billing_status_webhook(db: Database, settings: Settings, obj: dict, *, status: str) -> dict:
    existing = _billing_profile_for_stripe_object(db, obj)
    if not existing:
        return {"reconciled": False, "reason": "billing_profile_not_found"}
    owner_subject = str(existing.get("owner_subject") or "")
    previous_status = str(existing.get("subscription_status") or "").strip().lower()
    plan = str(existing.get("subscription_plan") or "").strip() or None
    _reconcile_subscription_state(
        db,
        owner_subject=owner_subject,
        stripe_subscription_id=str(existing.get("stripe_subscription_id") or "").strip() or None,
        subscription_plan=plan,
        subscription_billing_cycle=str(existing.get("subscription_billing_cycle") or "").strip() or None,
        subscription_status=status,
        subscription_renewal_date=existing.get("subscription_renewal_date"),
    )
    email_status = "skipped"
    notification_id = None
    if status == "past_due":
        invoice_url = str(obj.get("hosted_invoice_url") or "").strip() or None
        email_status = _send_subscription_billing_email_if_configured(
            settings=settings,
            db=db,
            owner_subject=owner_subject,
            kind="payment_failed",
            plan=plan,
            invoice_url=invoice_url,
        )
        notification = _create_user_notification_and_push(
            db=db,
            settings=settings,
            notification_id=str(uuid.uuid4()),
            owner_subject=owner_subject,
            actor_subject=None,
            event_key=str(obj.get("id") or "") + ":" + status,
            type="subscription-payment-failed",
            title="Payment failed",
            body="Your subscription payment could not be processed. Update your payment method in Profile.",
            entity_id=str(existing.get("stripe_subscription_id") or ""),
            action_tab="profile",
        )
        notification_id = notification.get("notification_id")
    elif status == "active" and previous_status == "past_due":
        email_status = _send_subscription_billing_email_if_configured(
            settings=settings,
            db=db,
            owner_subject=owner_subject,
            kind="payment_recovered",
            plan=plan,
        )
        notification = _create_user_notification_and_push(
            db=db,
            settings=settings,
            notification_id=str(uuid.uuid4()),
            owner_subject=owner_subject,
            actor_subject=None,
            event_key=str(obj.get("id") or "") + ":" + status,
            type="subscription-payment-recovered",
            title="Payment processed",
            body="Your subscription payment was processed successfully.",
            entity_id=str(existing.get("stripe_subscription_id") or ""),
            action_tab="profile",
        )
        notification_id = notification.get("notification_id")
    return {
        "reconciled": True,
        "owner_subject": owner_subject,
        "status": status,
        "previous_status": previous_status,
        "email_status": email_status,
        "notification_id": notification_id,
    }


@app.post("/v1/stripe/webhook")
async def stripe_webhook(
    request: Request,
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    secret = str(settings.stripe_webhook_secret or "").strip()
    if not secret:
        raise HTTPException(status_code=400, detail="Stripe webhook secret is not configured")
    payload = await request.body()
    signature_header = request.headers.get("stripe-signature", "")
    if not _stripe_signature_is_valid(payload=payload, signature_header=signature_header, secret=secret):
        raise HTTPException(status_code=400, detail="Invalid Stripe webhook signature")
    try:
        event = json.loads(payload.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid Stripe webhook payload")
    event_type = str(event.get("type") or "").strip()
    event_id = str(event.get("id") or "").strip()
    trial_object = (event.get("data") or {}).get("object") or {}
    from .payment_method_maintenance import EVENTS as CARD_EVENTS, handle_event as handle_card_event
    if event_type in CARD_EVENTS:
        # Mark processed only after a successful refresh so Stripe retries failures.
        updated = handle_card_event(db, settings, event)
        if event_id:
            db.record_stripe_webhook_event(event_id, event_type, event)
        return {"received": True, "type": event_type, "payment_methods_updated": updated}
    if event_type in {"checkout.session.completed", "checkout.session.expired"} and (trial_object.get("metadata") or {}).get("trial_redemption_id"):
        # Fulfillment is idempotent. Mark delivery only after successful processing,
        # so a transient provider failure can be retried by Stripe.
        result = complete_checkout(db, settings, trial_object)
        if event_id:
            db.record_stripe_webhook_event(event_id, event_type, event)
        return {"received": True, "type": event_type, **result}
    # Queue before marking the webhook: replay after a crash safely finds the same
    # charge-keyed receipt, including when succeeded and captured both arrive.
    if event_type in {"charge.succeeded", "charge.captured"}:
        from .payment_receipts import queue_receipt
        from .notification_delivery import drain
        charge = (event.get('data') or {}).get('object') or {}
        receipt_event = queue_receipt(db, charge)
        if receipt_event:
            drain(db, settings, only_event=receipt_event)
        if event_id:
            db.record_stripe_webhook_event(event_id, event_type, event)
        return {"received": True, "type": event_type, "receipt_queued": bool(receipt_event)}
    if event_id and not db.record_stripe_webhook_event(event_id, event_type, event):
        return {"received": True, "type": event_type, "duplicate": True}
    data = event.get("data") if isinstance(event.get("data"), dict) else {}
    obj = data.get("object") if isinstance(data.get("object"), dict) else {}
    if event_type in {"invoice.payment_failed", "invoice.payment_succeeded", "invoice.upcoming"}:
        existing_billing = _billing_profile_for_stripe_object(db, obj)
        invoice_id = str(obj.get("id") or "").strip()
        payment_intent_id = str(obj.get("payment_intent") or "").strip()
        charge_id = str(obj.get("charge") or "").strip()
        existing_transaction = db.get_payment_transaction_by_stripe_reference(invoice_id, payment_intent_id, charge_id)
        subscription_id = str(obj.get("subscription") or (existing_billing or {}).get("stripe_subscription_id") or "").strip()
        subscription_authorization = db.get_payment_transaction_by_stripe_reference(subscription_id)
        if existing_billing and invoice_id:
            db.upsert_payment_transaction(
                transaction_id=str((existing_transaction or {}).get("transaction_id") or f"stripe:{invoice_id}"),
                owner_subject=str(existing_billing.get("owner_subject") or ""),
                purpose="subscription",
                amount=int(obj.get("amount_paid") or obj.get("amount_due") or 0),
                currency=str(obj.get("currency") or "usd"),
                status=("succeeded" if event_type == "invoice.payment_succeeded" else "upcoming" if event_type == "invoice.upcoming" else "failed"),
                authorization_id=(existing_transaction or {}).get("authorization_id") or (subscription_authorization or {}).get("authorization_id"),
                stripe_customer_id=str(obj.get("customer") or "") or None,
                stripe_subscription_id=subscription_id or None,
                stripe_invoice_id=invoice_id,
                stripe_payment_intent_id=payment_intent_id or None,
                stripe_charge_id=charge_id or None,
                receipt_url=str(obj.get("hosted_invoice_url") or obj.get("invoice_pdf") or "") or None,
                description=str(obj.get("description") or "JOUFT subscription"),
                metadata={"billing_reason": obj.get("billing_reason"), "event_id": event_id},
            )
    result: dict
    if event_type in {"customer.subscription.created", "customer.subscription.updated"}:
        result = _handle_stripe_subscription_webhook(db, obj)
    elif event_type == "customer.subscription.deleted":
        result = _handle_stripe_subscription_webhook(db, obj, deleted=True)
    elif event_type == "invoice.payment_failed":
        result = _handle_stripe_billing_status_webhook(db, settings, obj, status="past_due")
    elif event_type == "invoice.payment_succeeded":
        result = _handle_stripe_billing_status_webhook(db, settings, obj, status="active")
    elif event_type == "invoice.upcoming":
        existing = _billing_profile_for_stripe_object(db, obj)
        if existing:
            owner_subject = str(existing.get("owner_subject") or "")
            email_status = _send_subscription_billing_email_if_configured(
                settings=settings,
                db=db,
                owner_subject=owner_subject,
                kind="renewal_upcoming",
                plan=str(existing.get("subscription_plan") or ""),
                invoice_url=str(obj.get("hosted_invoice_url") or "") or None,
            )
            notification = _create_user_notification_and_push(
                db=db, settings=settings, notification_id=str(uuid.uuid4()), owner_subject=owner_subject,
                actor_subject=None, type="subscription-renewal", title="Subscription renewal upcoming", event_key=event_id,
                body="Your subscription will renew soon. Review or cancel it in Profile.",
                entity_id=str(existing.get("stripe_subscription_id") or ""), action_tab="profile",
            )
            result = {"reconciled": True, "owner_subject": owner_subject, "email_status": email_status, "notification_id": notification.get("notification_id")}
        else:
            result = {"reconciled": False, "reason": "billing_profile_not_found"}
    elif event_type in {"charge.dispute.created", "charge.dispute.updated", "charge.dispute.closed"}:
        charge_id = str(obj.get("charge") or "").strip()
        payment_intent_id = str(obj.get("payment_intent") or "").strip()
        transaction = db.get_payment_transaction_by_stripe_reference(charge_id, payment_intent_id)
        evidence_details = obj.get("evidence_details") if isinstance(obj.get("evidence_details"), dict) else {}
        evidence_packet = {
            "customer_authorization": transaction.get("authorization_id") if transaction else None,
            "transaction_description": transaction.get("description") if transaction else None,
            "receipt_url": transaction.get("receipt_url") if transaction else None,
            "stripe_charge_id": charge_id or None,
            "stripe_payment_intent_id": payment_intent_id or None,
        }
        db.upsert_payment_dispute(
            dispute_id=str(obj.get("id") or ""),
            transaction_id=transaction.get("transaction_id") if transaction else None,
            owner_subject=transaction.get("owner_subject") if transaction else None,
            stripe_charge_id=charge_id or None,
            stripe_payment_intent_id=payment_intent_id or None,
            amount=obj.get("amount"),
            currency=obj.get("currency"),
            reason=obj.get("reason"),
            status=obj.get("status"),
            evidence_due_by=_date_from_stripe_epoch(evidence_details.get("due_by")),
            evidence=evidence_packet,
            raw=obj,
        )
        result = _handle_stripe_billing_status_webhook(db, settings, obj, status="disputed")
        result["dispute_recorded"] = True
    elif event_type == "charge.refunded":
        result = _handle_stripe_billing_status_webhook(db, settings, obj, status="refunded")
    else:
        result = {"reconciled": False, "reason": "ignored_event"}
    return {"received": True, "type": event_type, **result}


@app.get("/v1/admin/payment-disputes/{dispute_id}/evidence")
def payment_dispute_evidence(
    dispute_id: str,
    _: AuthPrincipal = Depends(require_admin_or_api_key),
    db: Database = Depends(get_db),
):
    dispute = db.get_payment_dispute(dispute_id)
    if not dispute:
        raise HTTPException(status_code=404, detail="Payment dispute not found")
    transaction = db.get_payment_transaction(str(dispute.get("transaction_id") or "")) if dispute.get("transaction_id") else None
    authorization = db.get_payment_authorization(str((transaction or {}).get("authorization_id") or "")) if transaction else None
    profile = db.get_user_profile_quiz(str(dispute.get("owner_subject") or "")) if dispute.get("owner_subject") else None
    return {
        "dispute": dispute,
        "transaction": transaction,
        "authorization": authorization,
        "customer": {
            "owner_subject": dispute.get("owner_subject"),
            "name": " ".join(filter(None, [(profile or {}).get("first_name"), (profile or {}).get("last_name")])),
            "email": (profile or {}).get("email"),
        },
        "summary": (
            f"The authenticated customer expressly authorized {(transaction or {}).get('description') or 'the transaction'} "
            f"for {((transaction or {}).get('amount') or 0) / 100:.2f} {str((transaction or {}).get('currency') or 'usd').upper()} "
            f"under terms version {(authorization or {}).get('terms_version') or 'unknown'}."
        ),
    }


@app.get("/v1/terms/current")
def current_terms():
    return {
        "version": PAYMENT_TERMS_VERSION,
        "url": "/terms",
        "effective_date": "2026-09-22",
    }


@app.post("/v1/me/terms-acceptances")
def accept_terms(
    payload: TermsAcceptanceRequest,
    request: Request,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    if payload.terms_version != PAYMENT_TERMS_VERSION:
        raise HTTPException(status_code=409, detail="The Terms changed. Review the current version before continuing.")
    return db.create_terms_acceptance(
        acceptance_id=str(uuid.uuid4()),
        owner_subject=principal.subject,
        terms_version=payload.terms_version,
        context=payload.context,
        acceptance_text=payload.acceptance_text.strip(),
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
        platform=payload.platform,
    )


@app.get("/v1/me/terms-acceptances")
def my_terms_acceptances(
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    return {"items": db.list_terms_acceptances(principal.subject)}


@app.get("/v1/me/subscription/acknowledgments")
def subscription_acknowledgments(
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    acceptances = [item for item in db.list_terms_acceptances(principal.subject) if item.get("context") == "subscription"]
    return {"terms_version": PAYMENT_TERMS_VERSION, "items": acceptances}


@app.post("/v1/me/subscription/cancel", response_model=SubscriptionActivateResponse)
def cancel_subscription(
    payload: SubscriptionCancelRequest,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    billing = db.get_billing_profile(principal.subject) or {}
    subscription_id = str(billing.get("stripe_subscription_id") or "").strip()
    if not subscription_id:
        raise HTTPException(status_code=409, detail="There is no paid subscription to cancel")
    secret_key = str(settings.stripe_secret_key or "").strip()
    if not secret_key:
        raise HTTPException(status_code=503, detail="Subscription cancellation is temporarily unavailable")
    try:
        with httpx.Client(timeout=15.0) as client:
            if payload.cancel_at_period_end:
                response = client.post(
                    f"https://api.stripe.com/v1/subscriptions/{subscription_id}",
                    data={"cancel_at_period_end": "true"},
                    auth=(secret_key, ""),
                )
            else:
                response = client.delete(
                    f"https://api.stripe.com/v1/subscriptions/{subscription_id}",
                    auth=(secret_key, ""),
                )
        if response.status_code >= 400:
            raise HTTPException(status_code=502, detail=_stripe_error_detail(response, "Stripe cancellation failed"))
        subscription = response.json()
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=502, detail="Stripe cancellation is unavailable")
    status = "canceling" if payload.cancel_at_period_end else "canceled"
    renewal_date = _date_from_stripe_epoch(subscription.get("current_period_end")) if payload.cancel_at_period_end else None
    plan = str(billing.get("subscription_plan") or "free")
    cycle = str(billing.get("subscription_billing_cycle") or "monthly")
    _reconcile_subscription_state(
        db,
        owner_subject=principal.subject,
        stripe_subscription_id=subscription_id if payload.cancel_at_period_end else None,
        subscription_plan=plan if payload.cancel_at_period_end else "free",
        subscription_billing_cycle=cycle,
        subscription_status=status,
        subscription_renewal_date=renewal_date,
    )
    return SubscriptionActivateResponse(
        owner_subject=principal.subject,
        plan=plan if payload.cancel_at_period_end else "free",
        billing_cycle=cycle,
        status=status,
        renewal_date=renewal_date,
        stripe_subscription_id=subscription_id if payload.cancel_at_period_end else None,
        message=(f"Subscription canceled. Access continues through {renewal_date}." if renewal_date else "Subscription canceled."),
    )


@app.post("/v1/me/compliance-requests")
def create_compliance_request(
    payload: ComplianceRequestCreate,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    return db.create_compliance_request(
        request_id=str(uuid.uuid4()), owner_subject=principal.subject,
        request_type=payload.request_type, status="submitted",
        details=payload.details.strip(), resolution="",
    )


@app.get("/v1/me/compliance-requests")
def list_compliance_requests(
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    return {"items": db.list_compliance_requests(principal.subject)}


@app.post("/v1/offers/{offer_id}/cases")
def create_trade_case(
    offer_id: str,
    payload: TradeCaseCreate,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    offer = db.get_trade_offer_by_id(offer_id)
    if not offer or principal.subject not in {str(offer.get("from_subject") or ""), str(offer.get("to_subject") or "")}:
        raise HTTPException(status_code=404, detail="Trade not found")
    return db.create_trade_case(
        case_id=str(uuid.uuid4()), offer_id=offer_id, owner_subject=principal.subject,
        case_type=payload.case_type, status="submitted", description=payload.description.strip(),
        evidence=payload.evidence, resolution="",
    )


@app.get("/v1/offers/{offer_id}/cases")
def list_trade_cases(
    offer_id: str,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    offer = db.get_trade_offer_by_id(offer_id)
    if not offer or principal.subject not in {str(offer.get("from_subject") or ""), str(offer.get("to_subject") or "")}:
        raise HTTPException(status_code=404, detail="Trade not found")
    return {"items": db.list_trade_cases(principal.subject, offer_id=offer_id)}


@app.post("/v1/me/subscription/activate", response_model=SubscriptionActivateResponse)
def activate_subscription(
    payload: SubscriptionActivateRequest,
    request: Request,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    plan_key = str(payload.plan or "").strip()
    cycle = str(payload.billing_cycle or "monthly").strip()
    plan = SUBSCRIPTION_PLANS.get(plan_key)
    if not plan:
        raise HTTPException(status_code=400, detail="Unknown subscription plan")
    if cycle not in {"monthly", "annual"}:
        raise HTTPException(status_code=400, detail="Unknown billing cycle")

    existing_billing = db.get_billing_profile(principal.subject) or {}
    existing_subscription_id = str(existing_billing.get("stripe_subscription_id") or "").strip()

    if plan_key == "free":
        status = "free"
        renewal_date = None
        message = "Free plan active."
        persisted_subscription_id = None
        secret_key = (settings.stripe_secret_key or "").strip()
        if secret_key and existing_subscription_id:
            try:
                with httpx.Client(timeout=10.0) as client:
                    cancel_resp = client.post(
                        f"https://api.stripe.com/v1/subscriptions/{existing_subscription_id}",
                        data={"cancel_at_period_end": "true"},
                        auth=(secret_key, ""),
                    )
                if cancel_resp.status_code < 400:
                    cancel_data = cancel_resp.json()
                    status = "canceling"
                    renewal_date = _date_from_stripe_epoch(cancel_data.get("current_period_end"))
                    persisted_subscription_id = existing_subscription_id
                    message = "Paid subscription will end at the current billing period. Free plan selected."
            except Exception:
                status = "free"
                message = "Free plan active. Existing Stripe subscription could not be canceled automatically."
        db.set_billing_subscription(
            principal.subject,
            stripe_subscription_id=persisted_subscription_id,
            subscription_plan=plan_key,
            subscription_billing_cycle=cycle,
            subscription_status=status,
            subscription_renewal_date=renewal_date,
        )
        db.update_profile_subscription(
            principal.subject,
            subscription_plan=plan_key,
            subscription_billing_cycle=cycle,
            subscription_status=status,
            subscription_renewal_date=renewal_date,
        )
        return SubscriptionActivateResponse(
            owner_subject=principal.subject,
            plan=plan_key,
            billing_cycle=cycle,
            status=status,
            renewal_date=renewal_date,
            stripe_subscription_id=persisted_subscription_id,
            message=message,
        )

    secret_key = (settings.stripe_secret_key or "").strip()
    if not secret_key:
        raise HTTPException(status_code=400, detail="Stripe not configured on server")

    methods = [m for m in db.list_payment_methods(principal.subject) if m.get("is_valid", True)]
    selected_method_id = str(payload.payment_method_id or "").strip()
    selected_method = None
    if selected_method_id:
        selected_method = db.get_payment_method(principal.subject, selected_method_id)
    if selected_method is None:
        default_id = next((m.get("payment_method_id") for m in methods if m.get("is_default")), None)
        if default_id:
            selected_method = db.get_payment_method(principal.subject, str(default_id))
    if selected_method is None and methods:
        selected_method = db.get_payment_method(principal.subject, str(methods[0].get("payment_method_id") or ""))
    if selected_method is None:
        raise HTTPException(status_code=402, detail="Add a payment method before activating a paid plan")
    if _is_expired_payment_method(selected_method):
        from .payment_method_maintenance import refresh as refresh_card
        try:
            selected_method = refresh_card(db, settings, principal.subject, selected_method["payment_method_id"])
        except Exception:
            raise HTTPException(503, "Unable to verify updated card details. Try again shortly or add another card.")
    if not selected_method or selected_method.get("is_valid") is False:
        raise HTTPException(status_code=402, detail="This payment card is unavailable. Add another card.")
    provider = str(selected_method.get("provider") or "").strip().lower()
    provider_token = str(selected_method.get("provider_token") or "").strip()
    if provider != "stripe" or not provider_token:
        raise HTTPException(status_code=400, detail="A Stripe payment method is required for paid plans")
    if _is_expired_payment_method(selected_method):
        raise HTTPException(status_code=402, detail="Selected payment card is expired. Add a valid payment method.")

    customer_id = db.get_stripe_customer_id(principal.subject)
    if not customer_id:
        raise HTTPException(status_code=400, detail="Stripe customer not initialized. Add a payment method first.")

    interval = "year" if cycle == "annual" else "month"
    amount_cents = int(plan["annual_cents"] if cycle == "annual" else plan["monthly_cents"])
    if not payload.consent_confirmed:
        raise HTTPException(status_code=400, detail="Confirm the subscription charge and terms before payment")
    terms_version = str(payload.terms_version or "").strip()
    if terms_version != PAYMENT_TERMS_VERSION:
        raise HTTPException(status_code=400, detail="Review and accept the current payment terms")
    authorization_id = str(uuid.uuid4())
    transaction_id = str(uuid.uuid4())
    authorization_text = str(payload.authorization_text or "").strip() or (
        f"I authorize JOUFT to charge ${amount_cents / 100:.2f} USD "
        f"{'annually' if cycle == 'annual' else 'monthly'} for the {plan['label']} subscription until canceled."
    )
    db.create_payment_authorization(
        authorization_id=authorization_id,
        owner_subject=principal.subject,
        purpose="subscription",
        amount=amount_cents,
        currency="usd",
        description=f"{plan['label']} subscription ({cycle})",
        terms_version=terms_version,
        authorization_text=authorization_text,
        consent_confirmed=1,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
        platform=payload.platform,
        payment_method_id=selected_method_id or None,
    )
    db.create_terms_acceptance(
        acceptance_id=str(uuid.uuid4()),
        owner_subject=principal.subject,
        terms_version=terms_version,
        context="subscription",
        acceptance_text=authorization_text,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
        platform=payload.platform,
    )
    subscription_data: dict = {}
    try:
        with httpx.Client(timeout=15.0) as client:
            customer_resp = client.post(
                f"https://api.stripe.com/v1/customers/{customer_id}",
                data={"invoice_settings[default_payment_method]": provider_token},
                auth=(secret_key, ""),
            )
            if customer_resp.status_code >= 400:
                raise HTTPException(status_code=502, detail=_stripe_error_detail(customer_resp, "Stripe customer update failed"))

            if existing_subscription_id:
                existing_resp = client.get(
                    f"https://api.stripe.com/v1/subscriptions/{existing_subscription_id}",
                    auth=(secret_key, ""),
                )
                if existing_resp.status_code < 400:
                    existing_data = existing_resp.json()
                    existing_status = str(existing_data.get("status") or "").lower()
                    metadata = existing_data.get("metadata") if isinstance(existing_data.get("metadata"), dict) else {}
                    if (
                        existing_status in {"active", "trialing", "past_due", "incomplete"}
                        and str(metadata.get("plan") or "") == plan_key
                        and str(metadata.get("billing_cycle") or "") == cycle
                    ):
                        if bool(existing_data.get("cancel_at_period_end")):
                            resume_resp = client.post(
                                f"https://api.stripe.com/v1/subscriptions/{existing_subscription_id}",
                                data={"cancel_at_period_end": "false"},
                                auth=(secret_key, ""),
                            )
                            if resume_resp.status_code >= 400:
                                raise HTTPException(status_code=502, detail=_stripe_error_detail(resume_resp, "Stripe subscription update failed"))
                            existing_data = resume_resp.json()
                            existing_status = str(existing_data.get("status") or existing_status).lower()
                        renewal_date = _date_from_stripe_epoch(existing_data.get("current_period_end"))
                        db.set_billing_subscription(
                            principal.subject,
                            stripe_subscription_id=existing_subscription_id,
                            subscription_plan=plan_key,
                            subscription_billing_cycle=cycle,
                            subscription_status=existing_status,
                            subscription_renewal_date=renewal_date,
                        )
                        db.update_profile_subscription(
                            principal.subject,
                            subscription_plan=plan_key,
                            subscription_billing_cycle=cycle,
                            subscription_status=existing_status,
                            subscription_renewal_date=renewal_date,
                        )
                        return SubscriptionActivateResponse(
                            owner_subject=principal.subject,
                            plan=plan_key,
                            billing_cycle=cycle,
                            status=existing_status,
                            renewal_date=renewal_date,
                            stripe_subscription_id=existing_subscription_id,
                            message="Subscription already active.",
                        )
                    if existing_status not in {"canceled", "incomplete_expired"}:
                        cancel_resp = client.request(
                            "DELETE",
                            f"https://api.stripe.com/v1/subscriptions/{existing_subscription_id}",
                            data={"invoice_now": "false", "prorate": "false"},
                            auth=(secret_key, ""),
                        )
                        if cancel_resp.status_code >= 400:
                            raise HTTPException(status_code=502, detail=_stripe_error_detail(cancel_resp, "Stripe subscription replacement failed"))

            product_resp = client.post(
                "https://api.stripe.com/v1/products",
                data={
                    "name": str(plan["label"]),
                    "metadata[plan]": plan_key,
                },
                auth=(secret_key, ""),
            )
            if product_resp.status_code >= 400:
                raise HTTPException(status_code=502, detail=_stripe_error_detail(product_resp, "Stripe product creation failed"))
            product_id = str(product_resp.json().get("id") or "").strip()
            if not product_id:
                raise HTTPException(status_code=502, detail="Stripe product creation failed")

            subscription_resp = client.post(
                "https://api.stripe.com/v1/subscriptions",
                data={
                    "customer": customer_id,
                    "default_payment_method": provider_token,
                    "items[0][price_data][currency]": "usd",
                    "items[0][price_data][unit_amount]": str(amount_cents),
                    "items[0][price_data][recurring][interval]": interval,
                    "items[0][price_data][product]": product_id,
                    "metadata[owner_subject]": principal.subject,
                    "metadata[plan]": plan_key,
                    "metadata[billing_cycle]": cycle,
                    "metadata[transaction_id]": transaction_id,
                    "metadata[authorization_id]": authorization_id,
                    "metadata[terms_version]": terms_version,
                    "payment_behavior": "error_if_incomplete",
                    "expand[]": "latest_invoice.payment_intent",
                },
                auth=(secret_key, ""),
            )
            if subscription_resp.status_code >= 400:
                raise HTTPException(status_code=502, detail=_stripe_error_detail(subscription_resp, "Stripe subscription creation failed"))
            subscription_data = subscription_resp.json()
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=502, detail="Stripe unavailable")

    subscription_id = str(subscription_data.get("id") or "").strip() or None
    status = str(subscription_data.get("status") or "active").strip() or "active"
    renewal_date = _date_from_stripe_epoch(subscription_data.get("current_period_end"))
    latest_invoice = subscription_data.get("latest_invoice") if isinstance(subscription_data.get("latest_invoice"), dict) else {}
    payment_intent = latest_invoice.get("payment_intent") if isinstance(latest_invoice.get("payment_intent"), dict) else {}
    charge = payment_intent.get("latest_charge") if isinstance(payment_intent.get("latest_charge"), dict) else {}
    db.upsert_payment_transaction(
        transaction_id=transaction_id,
        owner_subject=principal.subject,
        purpose="subscription",
        amount=amount_cents,
        currency="usd",
        status=status,
        authorization_id=authorization_id,
        stripe_customer_id=customer_id,
        stripe_subscription_id=subscription_id,
        stripe_invoice_id=str(latest_invoice.get("id") or "") or None,
        stripe_payment_intent_id=str(payment_intent.get("id") or "") or None,
        stripe_charge_id=str(charge.get("id") or payment_intent.get("latest_charge") or "") or None,
        receipt_url=str(charge.get("receipt_url") or latest_invoice.get("hosted_invoice_url") or "") or None,
        description=f"{plan['label']} subscription ({cycle})",
        metadata={"plan": plan_key, "billing_cycle": cycle, "terms_version": terms_version},
    )
    db.set_billing_subscription(
        principal.subject,
        stripe_subscription_id=subscription_id,
        subscription_plan=plan_key,
        subscription_billing_cycle=cycle,
        subscription_status=status,
        subscription_renewal_date=renewal_date,
    )
    db.update_profile_subscription(
        principal.subject,
        subscription_plan=plan_key,
        subscription_billing_cycle=cycle,
        subscription_status=status,
        subscription_renewal_date=renewal_date,
    )
    _send_subscription_billing_email_if_configured(
        settings=settings,
        db=db,
        owner_subject=principal.subject,
        kind="authorization_confirmation",
        plan=plan_key,
        invoice_url=str(latest_invoice.get("hosted_invoice_url") or "") or None,
    )
    return SubscriptionActivateResponse(
        owner_subject=principal.subject,
        plan=plan_key,
        billing_cycle=cycle,
        status=status,
        renewal_date=renewal_date,
        stripe_subscription_id=subscription_id,
        message="Subscription active.",
    )


@app.post("/v1/me/payment-methods/stripe/setup-intent", response_model=StripeSetupIntentResponse)
def create_stripe_setup_intent(
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    secret_key = (settings.stripe_secret_key or "").strip()
    if not secret_key:
        return StripeSetupIntentResponse(
            client_secret=None,
            customer_id=None,
            publishable_key=settings.stripe_publishable_key,
            status="disabled",
            message="Stripe not configured on server",
        )
    publishable_key = (settings.stripe_publishable_key or "").strip()
    secret_mode = next((mode for mode in ("test", "live") if secret_key.startswith((f"sk_{mode}_", f"rk_{mode}_"))), None)
    publishable_mode = next((mode for mode in ("test", "live") if publishable_key.startswith(f"pk_{mode}_")), None)
    if not secret_mode or not publishable_mode or secret_mode != publishable_mode:
        log_json(
            "stripe_setup_key_configuration_invalid",
            actor=principal.subject,
            secret_mode=secret_mode,
            publishable_mode=publishable_mode,
        )
        raise HTTPException(
            status_code=503,
            detail="Payment setup is temporarily unavailable due to a configuration issue. Please try again later.",
        )
    email = (
        str(principal.claims.get("email") or "").strip()
        if isinstance(principal.claims, dict)
        else ""
    ) or None
    customer_id = db.get_stripe_customer_id(principal.subject)

    def stripe_error_details(response: httpx.Response) -> dict[str, str | None]:
        try:
            payload = response.json()
        except Exception:
            payload = {}
        error = payload.get("error") if isinstance(payload, dict) else None
        error = error if isinstance(error, dict) else {}
        return {
            "type": str(error.get("type") or "").strip() or None,
            "code": str(error.get("code") or "").strip() or None,
            "param": str(error.get("param") or "").strip() or None,
            "request_id": str(response.headers.get("request-id") or "").strip() or None,
        }

    def create_customer(client: httpx.Client) -> str:
        response = client.post(
            "https://api.stripe.com/v1/customers",
            data={"metadata[owner_subject]": principal.subject, **({"email": email} if email else {})},
            auth=(secret_key, ""),
        )
        if response.status_code >= 400:
            details = stripe_error_details(response)
            log_json("stripe_customer_creation_failed", actor=principal.subject, status_code=response.status_code, **details)
            raise HTTPException(status_code=502, detail="Stripe customer creation failed")
        created_customer_id = str(response.json().get("id") or "").strip()
        if not created_customer_id:
            raise HTTPException(status_code=502, detail="Stripe customer creation returned no customer ID")
        db.set_stripe_customer_id(principal.subject, created_customer_id)
        return created_customer_id

    try:
        with httpx.Client(timeout=10.0) as client:
            if not customer_id:
                customer_id = create_customer(client)
            si_resp = client.post(
                "https://api.stripe.com/v1/setup_intents",
                data={"customer": customer_id, "usage": "off_session", "automatic_payment_methods[enabled]": "true"},
                auth=(secret_key, ""),
            )
            if si_resp.status_code >= 400:
                details = stripe_error_details(si_resp)
                stale_customer = details["code"] == "resource_missing" and details["param"] == "customer"
                if stale_customer:
                    log_json(
                        "stripe_setup_intent_stale_customer_recovery",
                        actor=principal.subject,
                        status_code=si_resp.status_code,
                        **details,
                    )
                    customer_id = create_customer(client)
                    si_resp = client.post(
                        "https://api.stripe.com/v1/setup_intents",
                        data={"customer": customer_id, "usage": "off_session", "automatic_payment_methods[enabled]": "true"},
                        auth=(secret_key, ""),
                    )
                if si_resp.status_code >= 400:
                    details = stripe_error_details(si_resp)
                    log_json(
                        "stripe_setup_intent_creation_failed",
                        actor=principal.subject,
                        status_code=si_resp.status_code,
                        **details,
                    )
                    raise HTTPException(
                        status_code=502,
                        detail="Stripe could not initialize the payment form. Please try again shortly.",
                    )
            client_secret = str(si_resp.json().get("client_secret") or "")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=502, detail="Stripe unavailable")
    return StripeSetupIntentResponse(
        client_secret=client_secret or None,
        customer_id=customer_id or None,
        publishable_key=settings.stripe_publishable_key,
        status="ok",
        message=None,
    )


@app.post("/v1/me/payment-methods/stripe/setup-checkout-session", response_model=StripeSetupCheckoutResponse)
def create_stripe_setup_checkout_session(
    payload: StripeSetupCheckoutRequest,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    secret_key = (settings.stripe_secret_key or "").strip()
    if not secret_key:
        return StripeSetupCheckoutResponse(status="disabled", message="Stripe not configured on server")
    customer_id = db.get_stripe_customer_id(principal.subject)
    email = (
        str(principal.claims.get("email") or "").strip()
        if isinstance(principal.claims, dict)
        else ""
    ) or None
    try:
        with httpx.Client(timeout=10.0) as client:
            if not customer_id:
                customer_resp = client.post(
                    "https://api.stripe.com/v1/customers",
                    data={"metadata[owner_subject]": principal.subject, **({"email": email} if email else {})},
                    auth=(secret_key, ""),
                )
                if customer_resp.status_code >= 400:
                    raise HTTPException(status_code=502, detail="Stripe customer creation failed")
                customer_id = str(customer_resp.json().get("id") or "")
                if customer_id:
                    db.set_stripe_customer_id(principal.subject, customer_id)
            session_resp = client.post(
                "https://api.stripe.com/v1/checkout/sessions",
                data={
                    "mode": "setup",
                    "customer": customer_id or "",
                    "payment_method_types[]": "card",
                    "success_url": payload.success_url,
                    "cancel_url": payload.cancel_url,
                },
                auth=(secret_key, ""),
            )
            if session_resp.status_code >= 400:
                stripe_detail = "Stripe checkout session creation failed"
                try:
                    stripe_message = str(session_resp.json().get("error", {}).get("message") or "").strip()
                    if stripe_message:
                        stripe_detail = f"{stripe_detail}: {stripe_message}"
                except Exception:
                    pass
                raise HTTPException(status_code=502, detail=stripe_detail)
            session_data = session_resp.json()
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=502, detail="Stripe unavailable")
    return StripeSetupCheckoutResponse(
        checkout_url=str(session_data.get("url") or "") or None,
        session_id=str(session_data.get("id") or "") or None,
        status="ok",
    )


@app.post("/v1/me/payment-methods/stripe/sync", response_model=PaymentMethodListResponse)
def sync_stripe_payment_methods(
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    secret_key = (settings.stripe_secret_key or "").strip()
    customer_id = db.get_stripe_customer_id(principal.subject)
    if not secret_key or not customer_id:
        return PaymentMethodListResponse(items=[PaymentMethodResponse(**m) for m in db.list_payment_methods(principal.subject)])
    try:
        with httpx.Client(timeout=10.0) as client:
            items: list[dict] = []
            for stripe_type in ("card", "link"):
                list_resp = client.get(
                    "https://api.stripe.com/v1/payment_methods",
                    params={"customer": customer_id, "type": stripe_type},
                    auth=(secret_key, ""),
                )
                if list_resp.status_code >= 400:
                    raise HTTPException(status_code=502, detail="Stripe payment methods list failed")
                payload_items = list_resp.json().get("data") or []
                if isinstance(payload_items, list):
                    items.extend(payload_items)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=502, detail="Stripe unavailable")

    for pm in items:
        pm_id = str(pm.get("id") or "").strip()
        if not pm_id:
            continue
        stripe_pm_type = str(pm.get("type") or "").strip()
        card = pm.get("card") if isinstance(pm.get("card"), dict) else {}
        wallet = card.get("wallet") if isinstance(card, dict) and isinstance(card.get("wallet"), dict) else {}
        if stripe_pm_type == "link":
            method_type = "link"
        else:
            method_type = "apple_pay" if wallet.get("type") == "apple_pay" else "card"
        brand = str(card.get("brand") or "").strip() or None
        last4 = str(card.get("last4") or "").strip() or None
        exp_month = int(card.get("exp_month")) if isinstance(card.get("exp_month"), int) else None
        exp_year = int(card.get("exp_year")) if isinstance(card.get("exp_year"), int) else None
        label = ("Link" if method_type == "link" else ("Apple Pay" if method_type == "apple_pay" else (brand.title() if brand else "Card")))
        if last4 and method_type != "link":
            label = f"{label} •••• {last4}"
        billing = pm.get("billing_details") if isinstance(pm.get("billing_details"), dict) else {}
        email = str(billing.get("email") or "").strip() or None
        if method_type == "link" and email:
            label = f"Link ({email})"
        db.delete_payment_method_by_provider_token(principal.subject, "stripe", pm_id)
        db.create_payment_method(
            payment_method_id=f"pm-stripe-{pm_id}",
            owner_subject=principal.subject,
            provider="stripe",
            method_type=method_type,
            label=label,
            last4=last4,
            brand=brand,
            exp_month=exp_month,
            exp_year=exp_year,
            email=email,
            provider_token=pm_id,
            is_default=False,
        )
    methods = db.list_payment_methods(principal.subject)
    available_methods = [m for m in methods if m.get("is_valid", True)]
    if available_methods and not any(m.get("is_default") for m in available_methods):
        db.set_default_payment_method(principal.subject, available_methods[0]["payment_method_id"])
        methods = db.list_payment_methods(principal.subject)
    return PaymentMethodListResponse(items=[PaymentMethodResponse(**m) for m in methods])


def _shippo_address_suggest(
    *,
    q: str,
    city: str | None,
    state: str | None,
    postal_code: str | None,
    settings: Settings,
) -> dict:
    key = (settings.shippo_api_key or "").strip()
    if not key:
        return {"suggestions": []}
    street = (q or "").strip()
    requested_city = (city or "").strip()
    requested_postal = (postal_code or "").strip()
    if len(street) < 3:
        return {"suggestions": []}
    normalized_state = (state or "").strip().upper()
    payload: dict[str, object] = {
        "street1": street,
        "country": "US",
        "validate": True,
    }
    if requested_city:
        payload["city"] = requested_city
    if len(normalized_state) == 2:
        payload["state"] = normalized_state
    if requested_postal:
        payload["zip"] = requested_postal[:10]
    headers = {
        "Authorization": f"ShippoToken {key}",
        "Content-Type": "application/json",
    }
    base = settings.shippo_api_base_url.rstrip("/")
    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(f"{base}/addresses/", json=payload, headers=headers)
        if resp.status_code >= 400:
            return {"suggestions": []}
        body = resp.json() if resp.content else {}
    except Exception:
        return {"suggestions": []}
    if not isinstance(body, dict):
        return {"suggestions": []}
    street_line = str(body.get("street1") or body.get("street_no") or "").strip()
    city_name = str(body.get("city") or requested_city).strip()
    state_code = str(body.get("state") or normalized_state).strip().upper()
    postal = str(body.get("zip") or requested_postal).strip()
    if not street_line:
        return {"suggestions": []}
    formatted = ", ".join([x for x in [street_line, city_name, state_code, postal] if x])
    return {
        "suggestions": [{
            "street_address": street_line,
            "city": city_name,
            "state": state_code,
            "postal_code": postal,
            "formatted": formatted,
        }]
    }


def _usps_address_suggest(
    *,
    q: str,
    city: str | None,
    state: str | None,
    postal_code: str | None,
    settings: Settings,
) -> dict:
    token = (settings.usps_bearer_token or "").strip()
    if not token:
        return {"suggestions": []}
    street = (q or "").strip()
    if len(street) < 3:
        return {"suggestions": []}
    normalized_state = (state or "").strip().upper()
    params: dict[str, str] = {"streetAddress": street}
    if len(normalized_state) == 2:
        params["state"] = normalized_state
    if city and city.strip():
        params["city"] = city.strip()
    elif postal_code and postal_code.strip():
        params["ZIPCode"] = postal_code.strip()[:5]
    try:
        with httpx.Client(timeout=settings.usps_timeout_s) as client:
            resp = client.get(
                settings.usps_addresses_api_url,
                params=params,
                headers={
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/json",
                },
            )
        if resp.status_code >= 400:
            return {"suggestions": []}
        body = resp.json() if resp.content else {}
    except Exception:
        return {"suggestions": []}
    address = body.get("address") if isinstance(body, dict) else None
    if not isinstance(address, dict):
        return {"suggestions": []}
    street_line = str(address.get("streetAddressAbbreviation") or address.get("streetAddress") or "").strip()
    city_name = str(address.get("cityAbbreviation") or address.get("city") or city or "").strip()
    state_code = str(address.get("state") or normalized_state).strip().upper()
    zip_code = str(address.get("ZIPCode") or "").strip()
    plus4 = str(address.get("ZIPPlus4") or "").strip()
    postal = zip_code if not plus4 else f"{zip_code}-{plus4}"
    if not street_line:
        return {"suggestions": []}
    formatted = ", ".join([x for x in [street_line, city_name, state_code, postal] if x])
    return {
        "suggestions": [{
            "street_address": street_line,
            "city": city_name,
            "state": state_code,
            "postal_code": postal,
            "formatted": formatted,
        }]
    }


def _google_places_address_suggest(
    *,
    q: str,
    city: str | None,
    state: str | None,
    postal_code: str | None,
    latitude: float | None = None,
    longitude: float | None = None,
    settings: Settings,
    cities_only: bool = False,
) -> dict:
    key = (settings.google_places_api_key or "").strip()
    query = " ".join(
        part
        for part in [
            (q or "").strip(),
            (city or "").strip(),
            (state or "").strip().upper(),
            (postal_code or "").strip(),
        ]
        if part
    )
    if not key or len((q or "").strip()) < 3:
        return {"suggestions": []}
    headers = _google_places_headers(
        settings,
        "suggestions.placePrediction.placeId,suggestions.placePrediction.text",
    )
    payload = {
        "input": query,
        "includedRegionCodes": ["us"],
        "languageCode": "en-US",
    }
    if cities_only:
        payload["includedPrimaryTypes"] = ["(cities)"]
    if latitude is not None and longitude is not None:
        payload["locationBias"] = {
            "circle": {
                "center": {"latitude": latitude, "longitude": longitude},
                "radius": 80000.0,
            }
        }
    try:
        with httpx.Client(timeout=settings.google_places_timeout_s) as client:
            resp = client.post(settings.google_places_autocomplete_url, json=payload, headers=headers)
        if resp.status_code >= 400:
            return {"suggestions": []}
        body = resp.json() if resp.content else {}
    except Exception:
        return {"suggestions": []}
    raw_suggestions = body.get("suggestions") if isinstance(body, dict) else None
    if not isinstance(raw_suggestions, list):
        return {"suggestions": []}

    suggestions: list[dict[str, str | None]] = []
    with httpx.Client(timeout=settings.google_places_timeout_s) as client:
        for raw in raw_suggestions[:5]:
            prediction = raw.get("placePrediction") if isinstance(raw, dict) else None
            if not isinstance(prediction, dict):
                continue
            place_id = str(prediction.get("placeId") or "").strip()
            text_obj = prediction.get("text") if isinstance(prediction.get("text"), dict) else {}
            formatted = str(text_obj.get("text") or "").strip()
            if not place_id:
                continue
            detail_headers = _google_places_headers(settings, "formattedAddress,addressComponents")
            try:
                detail_resp = client.get(
                    settings.google_places_details_url.format(place_id=place_id),
                    headers=detail_headers,
                )
                if detail_resp.status_code >= 400:
                    continue
                detail = detail_resp.json() if detail_resp.content else {}
            except Exception:
                continue
            components = detail.get("addressComponents") if isinstance(detail, dict) else None
            if not isinstance(components, list):
                continue
            by_type: dict[str, dict] = {}
            for component in components:
                if not isinstance(component, dict):
                    continue
                for ctype in component.get("types") or []:
                    by_type[str(ctype)] = component

            def comp_long(name: str) -> str:
                component = by_type.get(name) or {}
                return str(component.get("longText") or component.get("long_name") or "").strip()

            def comp_short(name: str) -> str:
                component = by_type.get(name) or {}
                return str(component.get("shortText") or component.get("short_name") or comp_long(name)).strip()

            street_number = comp_long("street_number")
            route = comp_long("route")
            street_line = " ".join(part for part in [street_number, route] if part).strip()
            city_name = (
                comp_long("locality")
                or comp_long("postal_town")
                or comp_long("sublocality")
                or comp_long("administrative_area_level_3")
            )
            state_code = comp_short("administrative_area_level_1").upper()
            zip_code = comp_long("postal_code")
            zip_suffix = comp_long("postal_code_suffix")
            postal = zip_code if not zip_suffix else f"{zip_code}-{zip_suffix}"
            country = comp_short("country").upper() or "US"
            formatted_address = str(detail.get("formattedAddress") or formatted).strip()
            if cities_only:
                if not city_name or not state_code or country != "US":
                    continue
            elif not street_line:
                continue
            suggestions.append(
                {
                    "street_address": street_line,
                    "city": city_name,
                    "state": state_code,
                    "postal_code": postal,
                    "country": country,
                    "formatted": formatted_address or ", ".join([x for x in [street_line, city_name, state_code, postal] if x]),
                    "place_id": place_id,
                    "provider": "google_places",
                }
            )
    return {"suggestions": suggestions}


@app.get("/v1/shippo/address-suggest")
def shippo_address_suggest(
    q: str = Query(default="", min_length=0, max_length=120),
    city: str | None = Query(default=None, max_length=80),
    state: str | None = Query(default=None, max_length=2),
    postal_code: str | None = Query(default=None, max_length=10),
    settings: Settings = Depends(get_settings),
):
    return _shippo_address_suggest(
        q=q,
        city=city,
        state=state,
        postal_code=postal_code,
        settings=settings,
    )


@app.get("/v1/google/places/city-suggest")
def google_places_city_suggest(
    q: str = Query(default="", min_length=0, max_length=120),
    settings: Settings = Depends(get_settings),
):
    if not str(settings.google_places_api_key or '').strip():
        raise HTTPException(503, 'City search is temporarily unavailable. Please try again later.')
    result = _google_places_address_suggest(q=q, city=None, state=None, postal_code=None, settings=settings, cities_only=True)
    seen = set()
    suggestions = []
    for entry in result['suggestions']:
        key = (entry['city'], entry['state'])
        if key not in seen:
            seen.add(key)
            suggestions.append({'city': entry['city'], 'state': entry['state'], 'label': f"{entry['city']}, {entry['state']}"})
    return {'suggestions': suggestions}


@app.get("/v1/google/places/address-suggest")
def google_places_address_suggest(
    q: str = Query(default="", min_length=0, max_length=120),
    city: str | None = Query(default=None, max_length=80),
    state: str | None = Query(default=None, max_length=2),
    postal_code: str | None = Query(default=None, max_length=10),
    latitude: float | None = Query(default=None, ge=-90, le=90),
    longitude: float | None = Query(default=None, ge=-180, le=180),
    settings: Settings = Depends(get_settings),
):
    return _google_places_address_suggest(
        q=q,
        city=city,
        state=state,
        postal_code=postal_code,
        latitude=latitude,
        longitude=longitude,
        settings=settings,
    )


@app.get("/v1/usps/address-suggest")
def usps_address_suggest_alias(
    q: str = Query(default="", min_length=0, max_length=120),
    city: str | None = Query(default=None, max_length=80),
    state: str | None = Query(default=None, max_length=2),
    postal_code: str | None = Query(default=None, max_length=10),
    settings: Settings = Depends(get_settings),
):
    return _usps_address_suggest(
        q=q,
        city=city,
        state=state,
        postal_code=postal_code,
        settings=settings,
    )


@app.get("/v1/images/{image_id}")
def get_uploaded_image(
    image_id: str,
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    storage_uri = db.get_image_storage_uri(image_id)
    if not storage_uri:
        raise HTTPException(status_code=404, detail="image not found")

    if storage_uri.startswith("http://") or storage_uri.startswith("https://"):
        return RedirectResponse(storage_uri, status_code=307)

    streamed = _stream_s3_uri(storage_uri, settings)
    if streamed:
        return streamed

    path = Path(storage_uri)
    candidate_paths = [path]
    if not path.is_absolute():
        # Support legacy relative storage paths regardless of process cwd.
        base = Path(settings.local_storage_dir).resolve().parent
        candidate_paths.append((base / path).resolve())
        candidate_paths.append((Path(settings.local_storage_dir).resolve() / path).resolve())
    for candidate in candidate_paths:
        if candidate.exists():
            return FileResponse(candidate)
    raise HTTPException(status_code=404, detail="image not found")


@app.get("/v1/share/listings/{listing_id}", response_class=HTMLResponse)
def public_listing_share_page(
    listing_id: str,
    request: Request,
    db: Database = Depends(get_db),
):
    listing = db.get_listing_by_id(listing_id)
    if not listing:
        raise HTTPException(status_code=404, detail="listing not found")

    title = str(listing.get("title") or "Jouft Listing").strip() or "Jouft Listing"
    brand = str(listing.get("brand") or "Unknown brand").strip() or "Unknown brand"
    condition = str(listing.get("condition") or "Unknown condition").strip() or "Unknown condition"
    description = str(listing.get("description") or listing.get("wants") or "").strip()
    from .item_value_privacy import item_value_text
    title=item_value_text(title)
    brand=item_value_text(brand)
    description=item_value_text(description or f"{brand} • {condition}")

    gallery = listing.get("images") if isinstance(listing.get("images"), list) else []
    primary_image = None
    if gallery:
        primary_image = gallery[0]
    if not primary_image:
        primary_image = listing.get("image")
    image_url = str(primary_image).strip() if isinstance(primary_image, str) else ""
    if image_url.startswith("/"):
        image_url = str(request.base_url).rstrip("/") + image_url
    if not image_url.startswith("http://") and not image_url.startswith("https://"):
        image_url = ""

    page_url = str(request.url)
    escaped_title = html_escape(title)
    escaped_description = html_escape(description)
    escaped_brand = html_escape(brand)
    escaped_condition = html_escape(condition)
    escaped_image = html_escape(image_url) if image_url else ""
    escaped_page_url = html_escape(page_url)

    image_meta = f"""
    <meta property="og:image" content="{escaped_image}" />
    <meta property="twitter:image" content="{escaped_image}" />
    """ if escaped_image else ""

    image_html = ""
    if escaped_image:
        image_html = f'<img src="{escaped_image}" alt="{escaped_title}" style="max-width: 100%; height: auto; border: 1px solid #ddd;" />'

    html = f"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{escaped_title} | Jouft</title>
    <meta name="description" content="{escaped_description}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Jouft" />
    <meta property="og:title" content="{escaped_title}" />
    <meta property="og:description" content="{escaped_description}" />
    <meta property="og:url" content="{escaped_page_url}" />
    {image_meta}
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="{escaped_title}" />
    <meta name="twitter:description" content="{escaped_description}" />
  </head>
  <body style="font-family: -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif; margin: 24px; color:#1a1a1a;">
    <h1 style="margin-bottom: 8px;">{escaped_title}</h1>
    <p style="margin: 0 0 8px 0; color:#555;">{escaped_brand} • {escaped_condition}</p>
    <p style="max-width: 720px;">{escaped_description}</p>
    {image_html}
  </body>
</html>"""
    return HTMLResponse(content=html, status_code=200)


@app.get("/v1/admin/analyses")
def admin_recent_analyses(
    limit: int = 25,
    principal: AuthPrincipal = Depends(require_admin_user),
    db: Database = Depends(get_db),
):
    safe_limit = max(1, min(limit, 100))
    records = db.list_recent_analyses(limit=safe_limit)
    enriched_records = []
    for record in records:
        response = dict(record.get("response") or {})
        generated_assets = [
            asset for asset in response.get("generated_assets") or []
            if isinstance(asset, dict)
        ]
        seen_assets = {
            str(asset.get("image_id") or asset.get("image_url") or "").strip()
            for asset in generated_assets
        }
        listing = db.get_listing_by_source_item_id(str(record.get("item_id") or ""))
        owner_name = (_profile_owner_display_name(db, listing.get("owner_subject"), listing.get("owner_name"))
                      if listing else None)
        listing_analysis = listing.get("analysis") if isinstance(listing, dict) else None
        for asset in (listing_analysis or {}).get("generated_assets") or []:
            if not isinstance(asset, dict) or "mannequin" not in str(asset.get("kind") or "").lower():
                continue
            asset_key = str(asset.get("image_id") or asset.get("image_url") or "").strip()
            if not asset_key or asset_key in seen_assets:
                continue
            generated_assets.append(asset)
            seen_assets.add(asset_key)
        response["generated_assets"] = generated_assets
        enriched_records.append({
            **record,
            "listing_id": listing.get("listing_id") if listing else None,
            "listing_title": listing.get("title") if listing else None,
            "owner_name": owner_name,
            "owner_subject": listing.get("owner_subject") if listing else None,
            "response": response,
            "correction": db.get_latest_structured_correction(str(record["analysis_id"])),
        })
    return {
        "count": len(enriched_records),
        "items": enriched_records,
        "actor": {"auth_type": principal.auth_type, "subject": principal.subject},
    }


@app.get("/v1/admin/users")
def admin_users(
    limit: int = Query(default=200, ge=1, le=500),
    principal: AuthPrincipal = Depends(require_admin_user),
    db: Database = Depends(get_db),
):
    users = db.list_user_profile_summaries(limit=limit)
    return {
        "count": len(users),
        "items": users,
        "actor": {"auth_type": principal.auth_type, "subject": principal.subject},
    }


@app.post("/v1/admin/impersonation-sessions")
def create_admin_impersonation_session(
    payload: AdminImpersonationRequest,
    principal: AuthPrincipal = Depends(require_admin_user),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    user_subject = payload.user_subject.strip()
    profile = db.get_user_profile_quiz(user_subject)
    if profile is None:
        raise HTTPException(status_code=404, detail="User not found")
    if user_subject == principal.subject:
        raise HTTPException(status_code=400, detail="Cannot impersonate your own account")
    expires_in = 1800
    token = create_impersonation_token(
        admin_subject=principal.subject,
        user_subject=user_subject,
        settings=settings,
        ttl_seconds=expires_in,
    )
    db.create_admin_support_note(
        note_id=f"support-note-{uuid.uuid4()}",
        entity_type="user",
        entity_id=user_subject,
        category="general",
        status="resolved",
        note=f"Impersonation session started by {principal.subject}",
        actor_subject=principal.subject,
    )
    return {"token": token, "expires_in": expires_in, "user": profile}


def _admin_listing_auth_risk_details(listing: dict) -> list[dict]:
    details: list[dict] = []
    analysis = listing.get("analysis") if isinstance(listing.get("analysis"), dict) else {}
    brand = str(listing.get("brand") or "").strip().lower()
    title = str(listing.get("title") or "").strip().lower()
    confidence = None
    if isinstance(analysis.get("brand"), dict):
        try:
            confidence = float(analysis["brand"].get("confidence"))
        except Exception:
            confidence = None
    if brand in {"unknown", "unclear", ""} or title in {"unknown", "unidentified", "unclear"}:
        details.append({
            "code": "identity_unclear",
            "severity": "medium",
            "title": "Item identity is unclear",
            "description": "The listing has an unclear brand or title. This can lead to incorrect valuation and poor trade matching, so admin should verify the item identity from images, OCR, and user-entered details.",
            "evidence": f"brand={listing.get('brand') or 'blank'}; title={listing.get('title') or 'blank'}",
        })
    if confidence is not None and confidence < 0.55:
        details.append({
            "code": "low_brand_confidence",
            "severity": "medium",
            "title": "Low brand confidence",
            "description": "The brand detector confidence is below the admin threshold. Admin should confirm the brand manually, especially if the item is being used in a high-value trade.",
            "evidence": f"brand_confidence={confidence:.2f}; threshold=0.55",
        })
    from .admin_listing_review import gemini_review_flags
    details.extend(gemini_review_flags(listing))
    return details


def _admin_listing_auth_risk_flags(listing: dict) -> list[str]:
    return [str(item.get("code") or "") for item in _admin_listing_auth_risk_details(listing) if item.get("code")]


def _admin_listing_with_review_context(listing: dict | None) -> dict | None:
    if not listing:
        return None
    risk_details = _admin_listing_auth_risk_details(listing)
    from .admin_listing_review import gemini_review
    return {
        **listing,
        "admin_ai_review": gemini_review(listing),
        "admin_auth_risk": risk_details,
        "admin_auth_flags": [str(item.get("code") or "") for item in risk_details if item.get("code")],
    }


def _admin_listing_valuation_flags(listing: dict) -> list[str]:
    flags: list[str] = []
    analysis = listing.get("analysis") if isinstance(listing.get("analysis"), dict) else {}
    valuation = analysis.get("valuation") if isinstance(analysis.get("valuation"), dict) else {}
    try:
        value = float(listing.get("estimated_value") or valuation.get("estimated_value") or 0)
    except Exception:
        value = 0.0
    if value <= 0:
        flags.append("missing_value")
    confidence = valuation.get("confidence")
    try:
        if confidence is not None and float(confidence) < 0.45:
            flags.append("low_valuation_confidence")
    except Exception:
        pass
    basis = str(valuation.get("basis") or "").lower()
    if "fallback" in basis:
        flags.append("fallback_valuation")
    if analysis.get("warnings"):
        flags.append("analysis_warnings")
    return flags


def _admin_enrich_offer(db: Database, offer: dict) -> dict:
    listing_ids = [str(offer.get("target_listing_id") or ""), str(offer.get("offered_listing_id") or "")]
    listing_ids.extend([str(x) for x in (offer.get("offered_listing_ids") or []) if isinstance(x, str)])
    listings = {
        listing_id: _admin_listing_with_review_context(listing)
        for listing_id, listing in db.get_listings_by_ids(listing_ids).items()
    }
    shipments = db.list_shipments_for_offer(str(offer.get("offer_id") or ""))
    return {
        **offer,
        "target_listing": listings.get(str(offer.get("target_listing_id") or "")),
        "offered_listing": listings.get(str(offer.get("offered_listing_id") or "")),
        "offered_listings": [listings[x] for x in offer.get("offered_listing_ids", []) if x in listings],
        "shipments": shipments,
    }


@app.post("/v1/experience/events", status_code=202)
def create_experience_event(
    payload: ExperienceEventCreateRequest,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    properties = dict(list(payload.properties.items())[:20])
    result = db.create_experience_event(
        event_id=f"uxe-{uuid.uuid4()}",
        owner_subject=principal.subject,
        session_id=payload.session_id.strip(),
        event_name=payload.event_name,
        platform=payload.platform,
        screen=payload.screen.strip() if payload.screen else None,
        entity_type=payload.entity_type,
        entity_id=payload.entity_id.strip() if payload.entity_id else None,
        properties=properties,
    )
    return {"accepted": True, **result}


@app.get("/v1/admin/experience-report")
def admin_experience_report(
    days: int = Query(default=30, ge=1, le=180),
    minimum_sample: int = Query(default=5, ge=3, le=100),
    principal: AuthPrincipal = Depends(require_admin_user),
    db: Database = Depends(get_db),
):
    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    events = db.list_experience_events(since=since, limit=50000)
    report = build_experience_report(events, days=days, minimum_sample=minimum_sample)
    return {"actor": {"auth_type": principal.auth_type, "subject": principal.subject}, **report}


@app.get("/v1/admin/marketplace-intelligence")
def admin_marketplace_intelligence(
    days: int = Query(default=30, ge=1, le=365),
    principal: AuthPrincipal = Depends(require_admin_user),
    db: Database = Depends(get_db),
):
    listings = db.list_recent_listings(limit=50000, include_analysis=False, include_media=False)
    offers = db.list_all_trade_offers(limit=50000)
    report = build_marketplace_intelligence_report(listings, offers, days=days)
    return {"actor": {"auth_type": principal.auth_type, "subject": principal.subject}, **report}


@app.get("/v1/admin/dashboard")
def admin_dashboard(
    limit: int = 50,
    principal: AuthPrincipal = Depends(require_admin_user),
    db: Database = Depends(get_db),
):
    safe_limit = max(1, min(limit, 100))
    failed_jobs = db.list_listing_analysis_jobs(limit=safe_limit, status="failed")
    failed_jobs = [
        {**job, "listing": db.get_listing_by_id(str(job.get("listing_id") or ""))}
        for job in failed_jobs
    ]
    trades = [_admin_enrich_offer(db, offer) for offer in db.list_all_trade_offers(limit=safe_limit)]
    recent_listings = db.list_recent_listings(limit=max(safe_limit, 100), include_analysis=True, include_media=True)
    suspicious_listings = []
    valuation_disputes = []
    for listing in recent_listings:
        risk_details = _admin_listing_auth_risk_details(listing)
        risk_flags = [str(item.get("code") or "") for item in risk_details if item.get("code")]
        value_flags = _admin_listing_valuation_flags(listing)
        if risk_flags:
            suspicious_listings.append({**_admin_listing_with_review_context(listing), "admin_flags": risk_flags})
        if value_flags:
            valuation_disputes.append({**listing, "admin_flags": value_flags})
        if len(suspicious_listings) >= safe_limit and len(valuation_disputes) >= safe_limit:
            break
    refund_statuses = {"past_due", "refunded", "disputed", "canceled", "cancelled", "unpaid", "incomplete_expired"}
    refund_reviews = [
        profile
        for profile in db.list_billing_profiles(limit=200)
        if str(profile.get("subscription_status") or "").strip().lower() in refund_statuses
    ][:safe_limit]
    support_notes = db.list_admin_support_notes(limit=safe_limit)
    incidents = [
        incident for incident in db.list_production_incidents(limit=200)
        if str(incident.get("status") or "").lower() != "resolved"
    ][:safe_limit]
    for incident in incidents:
        correction = db.get_structured_correction_for_incident(str(incident["incident_id"]))
        incident["correction"] = correction
        incident["evaluation_case"] = (
            db.get_evaluation_case_for_correction(str(correction["correction_id"])) if correction else None
        )
    return {
        "actor": {"auth_type": principal.auth_type, "subject": principal.subject},
        "failed_analyses": failed_jobs,
        "trades": trades,
        "refund_reviews": refund_reviews,
        "valuation_disputes": valuation_disputes[:safe_limit],
        "suspicious_listings": suspicious_listings[:safe_limit],
        "support_notes": support_notes,
        "production_incidents": incidents,
        "counts": {
            "failed_analyses": len(failed_jobs),
            "trades": len(trades),
            "refund_reviews": len(refund_reviews),
            "valuation_disputes": len(valuation_disputes[:safe_limit]),
            "suspicious_listings": len(suspicious_listings[:safe_limit]),
            "support_notes": len(support_notes),
            "production_incidents": len(incidents),
        },
    }


@app.patch("/v1/admin/incidents/{incident_id}")
def admin_update_incident(
    incident_id: str,
    payload: AdminIncidentUpdateRequest,
    principal: AuthPrincipal = Depends(require_admin_user),
    db: Database = Depends(get_db),
):
    incident = db.get_production_incident(incident_id)
    if not incident:
        raise HTTPException(status_code=404, detail="incident not found")
    details = dict(incident.get("details") or {})
    for key, value in {
        "owner_subject": payload.owner_subject,
        "root_cause": payload.root_cause,
        "fix_reference": payload.fix_reference,
        "notes": payload.notes,
    }.items():
        if value is not None:
            details[key] = value.strip()
    if payload.expected:
        details["expected"] = payload.expected
        correction = db.get_structured_correction_for_incident(incident_id)
        evaluation = db.get_evaluation_case_for_correction(str(correction.get("correction_id") or "")) if correction else None
        if evaluation:
            db.update_evaluation_case_expected(str(evaluation["case_id"]), payload.expected)
    details["last_updated_by"] = principal.subject
    if payload.status in {"deployed", "resolved"} and not str(details.get("fix_reference") or "").strip():
        raise HTTPException(status_code=400, detail="fix_reference is required before deployment or resolution")
    if payload.status in {"deployed", "resolved"}:
        correction = db.get_structured_correction_for_incident(incident_id)
        evaluation = db.get_evaluation_case_for_correction(str(correction.get("correction_id") or "")) if correction else None
        latest_run = (details.get("evaluation_runs") or [])[-1:] if evaluation else []
        if evaluation and (not latest_run or latest_run[0].get("outcome") != "passed"):
            raise HTTPException(status_code=409, detail="a passing evaluation is required before deployment or resolution")
    updated = db.update_production_incident(incident_id, status=payload.status, details=details)
    return {"incident": updated}


@app.post("/v1/admin/incidents/{incident_id}/evaluation-runs")
def admin_run_incident_evaluation(
    incident_id: str,
    payload: AdminEvaluationRunRequest,
    principal: AuthPrincipal = Depends(require_admin_user),
    db: Database = Depends(get_db),
):
    incident = db.get_production_incident(incident_id)
    if not incident:
        raise HTTPException(status_code=404, detail="incident not found")
    correction = db.get_structured_correction_for_incident(incident_id)
    evaluation = db.get_evaluation_case_for_correction(str(correction.get("correction_id") or "")) if correction else None
    if not evaluation:
        raise HTTPException(status_code=409, detail="incident does not have an evaluation case")
    outcome = payload.outcome
    evidence: dict = {}
    if outcome == "auto":
        if evaluation.get("task") == "mannequin_generation":
            outcome = "manual_review_required"
            evidence["reason"] = "Visual mannequin output requires human review"
        else:
            analysis_id = str((evaluation.get("input") or {}).get("analysis_id") or "")
            analysis = db.get_analysis(analysis_id) if analysis_id else None
            response = analysis.get("response") if isinstance(analysis, dict) else {}
            expected = evaluation.get("expected") or {}
            actual_product_type = ((response.get("item_profile") or {}).get("product_type") if isinstance(response.get("item_profile"), dict) else None) or response.get("category")
            expected_product_type = expected.get("product_type")
            evidence = {"expected_product_type": expected_product_type, "actual_product_type": actual_product_type}
            outcome = "passed" if expected_product_type and str(expected_product_type).casefold() == str(actual_product_type).casefold() else "failed"
    run = {
        "run_id": f"eval-run-{uuid.uuid4()}",
        "outcome": outcome,
        "notes": payload.notes.strip(),
        "evidence": evidence,
        "actor_subject": principal.subject,
        "created_at": utc_now_iso(),
    }
    details = dict(incident.get("details") or {})
    details["evaluation_runs"] = [*(details.get("evaluation_runs") or []), run][-20:]
    details["last_updated_by"] = principal.subject
    db.update_production_incident(incident_id, status=str(incident.get("status") or "open"), details=details)
    if outcome in {"passed", "failed"}:
        db.update_evaluation_case_status(str(evaluation["case_id"]), outcome)
    return {"run": run, "evaluation_case": db.get_evaluation_case_for_correction(str(correction["correction_id"]))}


@app.post("/v1/admin/analyses/{analysis_id}/corrections")
def admin_create_analysis_correction(
    analysis_id: str,
    payload: AdminAnalysisCorrectionRequest,
    principal: AuthPrincipal = Depends(require_admin_user),
    db: Database = Depends(get_db),
):
    analysis = db.get_analysis(analysis_id)
    if not analysis:
        raise HTTPException(status_code=404, detail="analysis not found")
    if db.get_latest_structured_correction(analysis_id):
        raise HTTPException(status_code=409, detail="analysis has already been reviewed")
    if payload.verdict == "rejected" and not payload.error_category:
        raise HTTPException(status_code=400, detail="error_category is required when rejecting an analysis")

    item_id = str(analysis.get("item_id") or "")
    response = analysis.get("response") if isinstance(analysis.get("response"), dict) else {}
    listing = db.get_listing_by_source_item_id(item_id)
    listing_id = str(listing.get("listing_id") or "") if listing else None
    expected = dict(payload.expected)
    if payload.expected_product_type:
        expected["product_type"] = payload.expected_product_type.strip()
    observed = dict(payload.observed)
    observed.setdefault("category", response.get("category"))
    observed.setdefault("brand", (response.get("brand") or {}).get("name") if isinstance(response.get("brand"), dict) else None)

    incident = None
    if payload.verdict == "rejected":
        incident = db.create_production_incident(
            incident_id=f"incident-{uuid.uuid4()}",
            incident_type=str(payload.error_category),
            source="admin_review",
            severity="medium",
            summary=f"Analysis rejected: {payload.error_category}",
            listing_id=listing_id,
            item_id=item_id,
            details={"analysis_id": analysis_id, "notes": payload.notes},
        )

    correction = db.create_structured_correction(
        correction_id=f"correction-{uuid.uuid4()}",
        incident_id=str(incident.get("incident_id")) if incident else None,
        analysis_id=analysis_id,
        listing_id=listing_id,
        item_id=item_id,
        verdict=payload.verdict,
        error_category=payload.error_category,
        expected=expected,
        observed=observed,
        notes=payload.notes.strip(),
        reviewer_subject=principal.subject,
    )
    evaluation_case = None
    if payload.verdict == "rejected":
        generated_assets = response.get("generated_assets") if isinstance(response.get("generated_assets"), list) else []
        evaluation_case = db.create_evaluation_case(
            case_id=f"eval-case-{uuid.uuid4()}",
            correction_id=str(correction["correction_id"]),
            task="mannequin_generation" if generated_assets else "listing_analysis",
            input_snapshot={
                "analysis_id": analysis_id,
                "item_id": item_id,
                "listing_id": listing_id,
                "title": listing.get("title") if listing else None,
                "description": listing.get("description") if listing else None,
                "source_image_ids": [image.get("image_id") for image in response.get("uploaded_images", []) if isinstance(image, dict)],
            },
            expected=expected,
            prohibited=[value.strip() for value in payload.prohibited_outcomes if value.strip()],
        )
    return {"correction": correction, "incident": incident, "evaluation_case": evaluation_case}


@app.post("/v1/admin/support-notes")
def admin_create_support_note(
    payload: AdminSupportNoteCreateRequest,
    principal: AuthPrincipal = Depends(require_admin_user),
    db: Database = Depends(get_db),
):
    entity_id = str(payload.entity_id or "").strip()
    if not entity_id:
        raise HTTPException(status_code=400, detail="entity_id is required")
    note = db.create_admin_support_note(
        note_id=f"support-note-{uuid.uuid4()}",
        entity_type=payload.entity_type,
        entity_id=entity_id,
        category=payload.category,
        status=payload.status,
        note=str(payload.note or "").strip(),
        actor_subject=principal.subject,
    )
    return {"note": note}


@app.post("/v1/admin/listings/{listing_id}/rerun-analysis")
def admin_rerun_listing_analysis(
    listing_id: str,
    background_tasks: BackgroundTasks,
    refresh_pricing: bool = False,
    principal: AuthPrincipal = Depends(require_admin_user),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
    valuation_service: ValuationService = Depends(get_valuation_service),
    gpt_item_profiler=Depends(get_gpt_item_profiler),
):
    listing = db.get_listing_by_id(listing_id)
    if not listing:
        raise HTTPException(status_code=404, detail="listing not found")
    owner_subject = str(listing.get("owner_subject") or "").strip()
    if not owner_subject:
        raise HTTPException(status_code=409, detail="listing owner missing")
    analysis_job = _create_listing_analysis_job(db, listing_id=listing_id, owner_subject=owner_subject)
    _enqueue_existing_listing_analysis(
        background_tasks=background_tasks,
        settings=settings,
        valuation_service=valuation_service,
        gpt_item_profiler=gpt_item_profiler,
        listing_id=listing_id,
        owner_subject=owner_subject,
        category=str(listing.get("category") or "clothes"),
        item_size=(str(listing.get("size")) if listing.get("size") is not None else None),
        user_condition=str(listing.get("condition") or "LikeNew"),
        item_description=str(listing.get("description") or ""),
        debug=True,
        stage_images_after_analysis=False,
        job_id=str(analysis_job.get("job_id") or ""),
        force_fresh_analysis=refresh_pricing,
    )
    db.create_admin_support_note(
        note_id=f"support-note-{uuid.uuid4()}",
        entity_type="listing",
        entity_id=listing_id,
        category="analysis_support",
        status="investigating",
        note=f"Analysis rerun queued by {principal.subject}",
        actor_subject=principal.subject,
    )
    return {"status": "queued", "job_id": str(analysis_job.get("job_id") or ""), "listing_id": listing_id}


@app.post("/v1/listings", response_model=ListingResponse)
def create_listing(
    payload: ListingCreateRequest,
    background_tasks: BackgroundTasks,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
    valuation_service: ValuationService = Depends(get_valuation_service),
    gpt_item_profiler=Depends(get_gpt_item_profiler),
):
    return _create_listing_for_owner(payload, background_tasks, principal, db, settings,
                                     valuation_service, gpt_item_profiler)


def _create_listing_for_owner(payload, background_tasks, principal, db, settings,
                              valuation_service, gpt_item_profiler, *, listing_id=None):
    """Shared validated creation boundary; internal deterministic IDs enable retries."""
    if listing_id:
        existing = db.get_listing_by_id(listing_id)
        if existing:
            if existing.get('owner_subject') != principal.subject:
                raise HTTPException(status_code=404, detail='Listing not found')
            return ListingResponse.model_validate(existing)
    from .item_value_privacy import private_listing_input
    private_listing_input(payload, principal, db)
    if payload.status == 'Active' and payload.estimated_value <= 0:
        raise HTTPException(409, 'This listing needs manual review before publishing.')
    _require_subscription_entitlement(db, principal)
    normalized_image, normalized_images = _normalize_listing_media_for_storage(
        db=db,
        image=payload.image,
        images=_listing_storage_images(payload.images, payload.analysis, payload.listed_images),
        source_item_id=payload.source_item_id,
    )
    listing_id = listing_id or str(uuid.uuid4())
    owner_name = None
    if principal.auth_type == "clerk":
        owner_name = (
            principal.claims.get("name")
            or " ".join(
                p for p in [
                    principal.claims.get("first_name") or principal.claims.get("given_name"),
                    principal.claims.get("last_name") or principal.claims.get("family_name"),
                ] if isinstance(p, str) and p.strip()
            )
            or principal.claims.get("username")
            or principal.claims.get("email")
        )
        if isinstance(owner_name, str):
            owner_name = owner_name.strip()
    if not owner_name or owner_name == principal.subject or owner_name.lower().startswith("user_"):
        profile = db.get_user_profile_quiz(principal.subject) or {}
        profile_name = " ".join(
            p for p in [
                profile.get("first_name"),
                profile.get("last_name"),
            ] if isinstance(p, str) and p.strip()
        ).strip()
        owner_name = profile_name or (profile.get("shipping_full_name") if isinstance(profile.get("shipping_full_name"), str) else "")
        if isinstance(owner_name, str):
            owner_name = owner_name.strip()
    if not owner_name:
        owner_name = "Member"
    owner_name = _profile_owner_display_name(db, principal.subject, owner_name)
    created_at = db.insert_listing(
        listing_id=listing_id,
        owner_subject=principal.subject,
        owner_name=owner_name,
        title=payload.title,
        mode="trade",
        category=payload.category,
        subcategory=payload.subcategory,
        size_details=payload.size_details.model_dump() if payload.size_details else None,
        brand=payload.brand,
        condition=payload.condition,
        size=payload.size,
        estimated_value=payload.estimated_value,
        city=payload.city,
        image=normalized_image,
        images=normalized_images,
        description=payload.description,
        wants=payload.wants,
        tags=payload.tags,
        source_item_id=payload.source_item_id,
        analysis=payload.analysis,
        status=payload.status,
    )
    response_payload = payload.model_dump()
    saved_listing = db.get_listing_by_id(listing_id) or {}
    response_payload['subcategory'] = saved_listing.get('subcategory')
    response_payload['size_details'] = saved_listing.get('size_details')
    response_payload['size'] = saved_listing.get('size', payload.size)
    response_payload["image"] = normalized_image
    response_payload["images"] = _display_image_urls_from_storage_images(normalized_images)
    response_payload["listed_images"] = [
        entry if isinstance(entry, dict) else {"p_img": entry, "d_img": entry, "is_hero": entry == normalized_image}
        for entry in normalized_images
    ]
    if str(payload.status or "").lower() == "analyzing":
        analysis_job = _create_listing_analysis_job(db, listing_id=listing_id, owner_subject=principal.subject)
        _enqueue_existing_listing_analysis(
            background_tasks=background_tasks,
            settings=settings,
            valuation_service=valuation_service,
            gpt_item_profiler=gpt_item_profiler,
            listing_id=listing_id,
            owner_subject=principal.subject,
            category=payload.category,
            item_size=payload.size,
            user_condition=payload.condition,
            item_description=payload.description,
            debug=True,
            stage_images_after_analysis=True,
            job_id=str(analysis_job.get("job_id") or ""),
        )
        log_json("listing_analysis_auto_queued", listing_id=listing_id, actor=principal.subject, job_id=analysis_job.get("job_id"))
        response_payload["analysis"] = {
            "debug": {
                "analysis_job": analysis_job,
            },
        }
    return ListingResponse(
        listing_id=listing_id,
        owner_subject=principal.subject,
        owner_name=owner_name,
        created_at=created_at,
        **response_payload,
    )


@app.get("/v1/marketplace/guidance")
def get_marketplace_guidance(
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    from .marketplace_guidance import marketplace_guidance
    own = db.list_owner_listings(principal.subject, limit=5001, include_archived=False)
    targets = db.list_recent_listings(limit=5001, include_analysis=False, include_media=False, active_only=True)
    return marketplace_guidance(own[:5000], targets[:5000], db.get_user_profile_quiz(principal.subject),
        _sent_offer_match_pairs(db, principal.subject), _listing_matches_viewer_preferences,
        _trade_match_tolerance, complete=len(own) <= 5000 and len(targets) <= 5000)


@app.get("/v1/listings")
def list_recent_listings(
    limit: int = 50,
    offset: int = 0,
    mine: bool = False,
    include_matches: bool = False,
    q: str = "",
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    def _to_http_image_url(value: object) -> str | None:
        normalized_public_url = _normalize_public_image_url(value)
        if normalized_public_url:
            return normalized_public_url
        s = value.strip() if isinstance(value, str) else ""
        if s.startswith("s3://"):
            try:
                signed = _presign_s3_uri(s, settings)
            except Exception:
                signed = None
            return signed
        return None

    def _is_resolvable_listing_image(value: object) -> bool:
        return _to_http_image_url(value) is not None

    def _normalize_listing_media(record: dict) -> dict:
        record = _hydrate_listing_owner_name(db, record)
        image = record.get("image")
        images = record.get("images") or []
        normalized_image = _to_http_image_url(image)
        normalized_gallery: list[str] = []
        seen_image_keys: set[str] = set()
        if isinstance(images, list):
            for img in images:
                resolved = _to_http_image_url(img)
                key = _image_url_dedupe_key(resolved)
                if resolved and key not in seen_image_keys:
                    normalized_gallery.append(resolved)
                    seen_image_keys.add(key)
        if normalized_image:
            record["image"] = normalized_image
        if normalized_gallery:
            record["images"] = normalized_gallery
        has_valid_image = _is_resolvable_listing_image(record.get("image"))
        has_valid_gallery = (
            isinstance(record.get("images"), list)
            and any(_is_resolvable_listing_image(img) for img in (record.get("images") or []))
        )
        if not (has_valid_image or has_valid_gallery):
            record["image"] = None
            record["images"] = []
        return record

    if len(q) > 120:
        raise HTTPException(status_code=422, detail="Search must be 120 characters or fewer")
    safe_limit = max(1, min(limit, 100))
    safe_offset = max(0, offset)
    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=15)).isoformat()
    try:
        stale_count = db.mark_stale_analyzing_listings_failed(cutoff)
        stale_job_count = db.mark_stale_listing_analysis_jobs_failed(cutoff)
        if stale_count or stale_job_count:
            log_json("stale_analyzing_marked_failed", listings=stale_count, jobs=stale_job_count, cutoff=cutoff)
    except Exception as exc:
        log_json("stale_analyzing_cleanup_error", error=str(exc))
    records = (
        db.list_owner_listings(principal.subject, limit=safe_limit + 1, offset=safe_offset, search=q, include_archived=False)
        if mine
        else db.list_recent_listings(limit=safe_limit + 1, offset=safe_offset, include_analysis=False, include_media=True, active_only=True, search=q)
    )
    has_more = len(records) > safe_limit
    records = records[:safe_limit]
    records = [_normalize_listing_media(record) for record in records]

    if mine:
        states = db.listing_pipeline_states([record['listing_id'] for record in records], principal.subject)
        for record in records:
            if record['listing_id'] in states:
                record['analysis'] = record.get('analysis') or {}
                record['analysis']['debug'] = record['analysis'].get('debug') or {}
                record['analysis']['debug']['pipeline_components'] = states[record['listing_id']]

    if include_matches and mine:
        viewer_profile = db.get_user_profile_quiz(principal.subject)
        sent_offer_pairs = _sent_offer_match_pairs(db, principal.subject)
        marketplace = db.list_recent_listings(
            limit=5000,
            include_analysis=False,
            include_media=False,
            active_only=True,
        )
        for candidate in records:
            if str(candidate.get("status") or "").lower() != "active":
                candidate["match_count"] = 0
                continue
            candidate_id = str(candidate.get("listing_id") or "")
            candidate_value = float(candidate.get("estimated_value") or 0)
            match_count = 0
            if candidate_value > 0:
                for target in marketplace:
                    target_id = str(target.get("listing_id") or "")
                    if not target_id or target_id == candidate_id:
                        continue
                    if str(target.get("owner_subject") or "") == principal.subject:
                        continue
                    if (target_id, candidate_id) in sent_offer_pairs:
                        continue
                    if not _listing_matches_viewer_preferences(target, viewer_profile):
                        continue
                    target_value = float(target.get("estimated_value") or 0)
                    if target_value <= 0:
                        continue
                    tolerance, _ = _trade_match_tolerance(target_value)
                    if abs(candidate_value - target_value) <= tolerance:
                        match_count += 1
            candidate["match_count"] = match_count

    if include_matches and not mine:
        viewer_profile = db.get_user_profile_quiz(principal.subject)
        sent_offer_pairs = _sent_offer_match_pairs(db, principal.subject)
        my_active = [
            _normalize_listing_media(x)
            for x in db.list_owner_listings(principal.subject, limit=5000)
            if str(x.get("status", "")).lower() == "active"
        ]
        for record in records:
            if not _listing_matches_viewer_preferences(record, viewer_profile):
                record["matches"] = []
                record["match_count"] = 0
                continue
            base_value = float(record.get("estimated_value") or 0)
            if base_value <= 0:
                record["matches"] = []
                record["match_count"] = 0
                continue
            # Keep marketplace "matches" aligned with offer-candidate rules so
            # clicking Start Trade does not lead to zero eligible listings.
            tolerance, _ = _trade_match_tolerance(base_value)
            owner_subject = str(record.get("owner_subject") or "")
            owner_name = str(record.get("owner_name") or "").strip().lower()
            matches: list[dict] = []
            match_count = 0
            for candidate in my_active:
                if str(candidate.get("listing_id") or "") == str(record.get("listing_id") or ""):
                    continue
                if (str(record.get("listing_id") or ""), str(candidate.get("listing_id") or "")) in sent_offer_pairs:
                    continue
                candidate_owner_subject = str(candidate.get("owner_subject") or "")
                candidate_owner_name = str(candidate.get("owner_name") or "").strip().lower()
                if owner_subject and candidate_owner_subject and owner_subject == candidate_owner_subject:
                    # Never return same-owner listings as matches.
                    continue
                if (
                    (not owner_subject or not candidate_owner_subject)
                    and owner_name
                    and candidate_owner_name
                    and owner_name == candidate_owner_name
                ):
                    # Older records may be missing a stable subject; still avoid same-owner matches.
                    continue
                candidate_value = float(candidate.get("estimated_value") or 0)
                if candidate_value <= 0:
                    continue
                if abs(candidate_value - base_value) > tolerance:
                    continue
                match_count += 1
                if len(matches) < 12:
                    matches.append(candidate)
            record["matches"] = matches
            record["match_count"] = match_count
    return {
        "count": len(records),
        "limit": safe_limit,
        "offset": safe_offset,
        "next_offset": safe_offset + len(records) if has_more else None,
        "has_more": has_more,
        "items": records,
        "actor": {"auth_type": principal.auth_type, "subject": principal.subject},
    }


@app.get("/v1/listings/{listing_id}/marketplace-matches")
def list_closet_listing_marketplace_matches(
    listing_id: str,
    limit: int = 50,
    offset: int = 0,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    from .assistant_reads import marketplace_matches
    def hydrate(target):
        hydrated = _hydrate_listing_owner_name(db, target)
        image = hydrated.get('image')
        if isinstance(image, str) and image.startswith('s3://'):
            hydrated['image'] = _presign_s3_uri(image, settings)
        hydrated['images'] = [
            _presign_s3_uri(value, settings) if isinstance(value, str) and value.startswith('s3://') else value
            for value in (hydrated.get('images') or [])]
        return hydrated
    return marketplace_matches(listing_id, subject=principal.subject, db=db, limit=limit, offset=offset,
        matches_preferences=_listing_matches_viewer_preferences, tolerance_for=_trade_match_tolerance,
        sent_pairs=_sent_offer_match_pairs, hydrate=hydrate)


@app.get("/v1/listings/{listing_id}/offer-candidates")
def list_offer_candidates(
    listing_id: str,
    limit: int = 100,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    def _to_http_image_url(value: object) -> str | None:
        normalized_public_url = _normalize_public_image_url(value)
        if normalized_public_url:
            return normalized_public_url
        s = value.strip() if isinstance(value, str) else ""
        if s.startswith("s3://"):
            try:
                signed = _presign_s3_uri(s, settings)
            except Exception:
                signed = None
            return signed
        return None

    def _normalize_listing_media(record: dict) -> dict:
        record = _hydrate_listing_owner_name(db, record)
        image = record.get("image")
        images = record.get("images") or []
        normalized_image = _to_http_image_url(image)
        normalized_gallery: list[str] = []
        seen_image_keys: set[str] = set()
        if isinstance(images, list):
            for img in images:
                resolved = _to_http_image_url(img)
                key = _image_url_dedupe_key(resolved)
                if resolved and key not in seen_image_keys:
                    normalized_gallery.append(resolved)
                    seen_image_keys.add(key)
        if normalized_image:
            record["image"] = normalized_image
        if normalized_gallery:
            record["images"] = normalized_gallery
        if not normalized_image and not normalized_gallery:
            record["image"] = None
            record["images"] = []
        return record

    target = db.get_listing_by_id(listing_id)
    if not target:
        raise HTTPException(status_code=404, detail="Target listing not found")
    if str(target.get("owner_subject") or "") == principal.subject:
        raise HTTPException(status_code=400, detail="Cannot create a trade offer on your own listing")

    target_value = float(target.get("estimated_value") or 0)
    if target_value <= 0:
        return {"count": 0, "items": []}
    viewer_profile = db.get_user_profile_quiz(principal.subject)
    if not _listing_matches_viewer_preferences(target, viewer_profile):
        return {"count": 0, "items": []}

    tolerance, _ = _trade_match_tolerance(target_value)
    safe_limit = max(1, min(limit, 200))
    mine = db.list_owner_listings(principal.subject, limit=safe_limit)
    sent_offer_pairs = _sent_offer_match_pairs(db, principal.subject)
    candidates: list[dict] = []
    for record in mine:
        if str(record.get("status") or "").lower() != "active":
            continue
        if str(record.get("listing_id") or "") == str(target.get("listing_id") or ""):
            continue
        if (str(target.get("listing_id") or ""), str(record.get("listing_id") or "")) in sent_offer_pairs:
            continue
        cand_value = float(record.get("estimated_value") or 0)
        if cand_value <= 0:
            continue
        if abs(cand_value - target_value) > tolerance:
            continue
        candidates.append(_normalize_listing_media(record))

    return {"count": len(candidates), "items": candidates}


def _hydrate_trade_matches(db: Database, matches: list[dict]) -> list[TradeMatchResponse]:
    listing_ids: list[str] = []
    for match in matches:
        listing_ids.extend([
            str(match.get("target_listing_id") or ""),
            str(match.get("candidate_listing_id") or ""),
        ])
    listing_map = db.get_listings_by_ids(listing_ids)
    hydrated: list[TradeMatchResponse] = []
    for match in matches:
        target = listing_map.get(str(match.get("target_listing_id") or ""))
        candidate = listing_map.get(str(match.get("candidate_listing_id") or ""))
        if target:
            target = _hydrate_listing_owner_name(db, target)
        if candidate:
            candidate = _hydrate_listing_owner_name(db, candidate)
        hydrated.append(
            TradeMatchResponse(
                **match,
                target_listing=ListingResponse(**target) if target else None,
                candidate_listing=ListingResponse(**candidate) if candidate else None,
            )
        )
    return hydrated


@app.post("/v1/trade-match-agent/run", response_model=TradeMatchRunResponse)
def run_trade_match_agent(
    limit: int = 50,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    if not settings.trade_match_agent_enabled:
        return TradeMatchRunResponse(status="disabled", generated_count=0, items=[])
    safe_limit = max(1, min(limit, 200))
    max_targets = min(settings.trade_match_agent_max_targets, max(safe_limit * 4, safe_limit))
    marketplace = db.list_recent_listings(limit=max_targets, include_analysis=False, include_media=True, active_only=True)
    mine = [
        item
        for item in db.list_owner_listings(principal.subject, limit=settings.trade_match_agent_max_user_items)
        if str(item.get("status") or "").casefold() == "active"
    ]
    suggestions = build_trade_match_suggestions(
        viewer_subject=principal.subject,
        marketplace_listings=marketplace,
        viewer_active_listings=mine,
        viewer_profile=db.get_user_profile_quiz(principal.subject),
        max_matches_per_target=settings.trade_match_agent_max_matches_per_listing,
        max_total=safe_limit,
    )
    expired_count = db.expire_suggested_trade_matches(principal.subject)
    records = [
        {
            "match_id": str(uuid.uuid4()),
            "viewer_subject": principal.subject,
            "target_listing_id": suggestion.target_listing_id,
            "candidate_listing_id": suggestion.candidate_listing_id,
            "score": suggestion.score,
            "confidence": suggestion.confidence,
            "rationale": suggestion.rationale,
            "risk_flags": suggestion.risk_flags,
            "status": "suggested",
            "agent_version": suggestion.agent_version,
        }
        for suggestion in suggestions
    ]
    saved = db.upsert_trade_matches(records)
    return TradeMatchRunResponse(
        generated_count=len(saved),
        expired_count=expired_count,
        items=_hydrate_trade_matches(db, saved),
    )


@app.get("/v1/trade-match-agent/matches", response_model=TradeMatchListResponse)
def list_trade_match_agent_matches(
    limit: int = 50,
    status: str | None = "suggested",
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    if not settings.trade_match_agent_enabled:
        return TradeMatchListResponse(count=0, items=[])
    safe_limit = max(1, min(limit, 200))
    status_filter = status if status in {"suggested", "dismissed", "offered", "expired"} else "suggested"
    records = db.list_trade_matches(principal.subject, limit=safe_limit, status=status_filter)
    items = _hydrate_trade_matches(db, records)
    return TradeMatchListResponse(count=len(items), items=items)


@app.patch("/v1/trade-match-agent/matches/{match_id}", response_model=TradeMatchResponse)
def update_trade_match_agent_match(
    match_id: str,
    payload: TradeMatchStatusUpdateRequest,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    if not settings.trade_match_agent_enabled:
        raise HTTPException(status_code=404, detail="Trade match agent is disabled")
    updated = db.set_trade_match_status(
        match_id=match_id,
        viewer_subject=principal.subject,
        status=payload.status,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Trade match not found")
    return _hydrate_trade_matches(db, [updated])[0]


@app.put("/v1/listings/{listing_id}", response_model=ListingResponse)
def update_listing(
    listing_id: str,
    payload: ListingCreateRequest,
    background_tasks: BackgroundTasks,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
    valuation_service: ValuationService = Depends(get_valuation_service),
    gpt_item_profiler=Depends(get_gpt_item_profiler),
    expected_updated_at: str | None = None,
    expected_analysis_job_id: str | None = None,
):
    previous_record = next((r for r in db.list_owner_listings(principal.subject, limit=500) if r["listing_id"] == listing_id), None)
    if expected_updated_at is not None and (previous_record or {}).get('updated_at') != expected_updated_at:
        raise HTTPException(status_code=409, detail='The listing changed. Review its latest version before saving.')
    previous_brand = str(previous_record.get("brand") or "").strip().casefold() if isinstance(previous_record, dict) else ""
    next_brand = str(payload.brand or "").strip().casefold()
    brand_changed = previous_record is not None and previous_brand != next_brand
    effective_status = "Analyzing" if brand_changed else payload.status
    previous_analysis = (previous_record or {}).get("analysis") or {}
    from .item_value_privacy import private_listing_input
    private_listing_input(payload, principal, db, previous_record)
    if payload.status == 'Active' and payload.estimated_value <= 0:
        raise HTTPException(409, 'This listing needs manual review before publishing.')

    if (str(payload.status or "").casefold() == "active"
            and (previous_analysis.get("pricing_review") or {}).get("status") == "pending"):
        raise HTTPException(status_code=409, detail="This item needs manual pricing review before publishing. You do not need to set a value.")
    if (previous_analysis.get("pricing_review") or {}).get("status") == "pending":
        # Owner edits cannot clear the admin review requirement or supply a price.
        payload.analysis = {**(payload.analysis or {}), "pricing_review": previous_analysis["pricing_review"]}
        payload.estimated_value = 0
    assets = [dict(asset) for asset in previous_analysis.get("generated_assets", [])
              if isinstance(asset, dict) and asset.get("synthetic")]
    if assets:
        payload.analysis = {**(payload.analysis or {}), "generated_assets": assets}
        undecided = any(asset.get("review_decision") not in {"include", "exclude"} for asset in assets)
        if (effective_status == "Active" and str((previous_record or {}).get("status")).lower() != "active"
                and undecided and payload.mannequin_choice is None):
            raise HTTPException(status_code=409, detail="Choose whether to include the mannequin image in Review and Publish")
        if payload.mannequin_choice:
            for asset in assets:
                asset["review_decision"] = payload.mannequin_choice
                asset["reviewed_by"] = principal.subject
                asset["reviewed_at"] = utc_now_iso()
    if str(effective_status or "").strip().lower() in {"active", "analyzing"}:
        _require_subscription_entitlement(db, principal)
    normalized_image, normalized_images = _normalize_listing_media_for_storage(
        db=db,
        image=payload.image,
        images=_listing_storage_images(payload.images, payload.analysis, payload.listed_images),
        source_item_id=payload.source_item_id,
    )
    hidden_urls = {
        _normalize_public_image_url(asset.get("image_url")) for asset in assets
        if asset.get("review_decision") == "exclude"
        or (effective_status == "Active" and asset.get("review_decision") == "pending")
    }
    if payload.mannequin_choice == "include":
        existing_urls = set(_display_image_urls_from_storage_images(normalized_images))
        for asset in assets:
            url = _normalize_public_image_url(asset.get("image_url"))
            if url and url not in existing_urls:
                normalized_images.append({"p_img": url, "d_img": url, "is_hero": False})
                existing_urls.add(url)
    if hidden_urls:
        normalized_images = [entry for entry in normalized_images
                             if not any(_normalize_public_image_url(value) in hidden_urls
                                        for value in ([entry.get("p_img"), entry.get("d_img")] if isinstance(entry, dict) else [entry]))]
        if normalized_image in hidden_urls:
            normalized_image = None
        if not normalized_images:
            normalized_images = _listing_storage_images(_uploaded_image_urls_from_analysis(previous_analysis), previous_analysis)
        if not normalized_image and normalized_images:
            first = normalized_images[0]
            normalized_image = first.get("d_img") if isinstance(first, dict) else first
    updated = db.update_listing(
        listing_id=listing_id,
        owner_subject=principal.subject,
        title=payload.title,
        mode="trade",
        category=payload.category,
        **({'subcategory': payload.subcategory} if 'subcategory' in payload.model_fields_set else {}),
        **({'size_details': payload.size_details.model_dump() if payload.size_details else None} if 'size_details' in payload.model_fields_set else {}),
        brand=payload.brand,
        condition=payload.condition,
        size=payload.size,
        estimated_value=payload.estimated_value,
        city=payload.city,
        image=normalized_image,
        images=normalized_images,
        description=payload.description,
        wants=payload.wants,
        tags=payload.tags,
        source_item_id=payload.source_item_id,
        analysis=payload.analysis,
        status=effective_status,
        **({'expected_updated_at': expected_updated_at} if expected_updated_at is not None else {}),
        **({'expected_analysis_job_id': expected_analysis_job_id} if expected_analysis_job_id is not None else {}),
    )
    if not updated:
        if expected_updated_at is not None:
            raise HTTPException(status_code=409, detail='The listing changed. Review its latest version before saving.')
        raise HTTPException(status_code=404, detail="listing not found")
    if assets and payload.mannequin_choice == "exclude":
        _record_mannequin_rejection(db, listing=previous_record, assets=assets,
                                   reviewer_subject=principal.subject, notes=payload.mannequin_feedback)
    record = next((r for r in db.list_owner_listings(principal.subject, limit=500) if r["listing_id"] == listing_id), None)
    if record is None:
        raise HTTPException(status_code=404, detail="listing not found")
    previous_status = str(previous_record.get("status") or "").strip().lower() if isinstance(previous_record, dict) else ""
    next_status = str(record.get("status") or effective_status or "").strip().lower()
    if previous_status != "active" and next_status == "active":
        background_tasks.add_task(
            _send_listing_published_email_if_configured,
            settings=settings,
            owner_subject=principal.subject,
            listing_id=listing_id,
            title=str(record.get("title") or payload.title or ""),
        )
    if str(effective_status or "").lower() == "analyzing":
        previous_images = previous_record.get("images") if isinstance(previous_record, dict) and isinstance(previous_record.get("images"), list) else []
        if not previous_images and isinstance(previous_record, dict) and isinstance(previous_record.get("image"), str) and previous_record.get("image"):
            previous_images = [str(previous_record["image"])]
        stage_images_after_analysis = not _same_listing_image_urls(previous_images, _display_image_urls_from_storage_images(normalized_images))
        analysis_job = _create_listing_analysis_job(db, listing_id=listing_id, owner_subject=principal.subject)
        _enqueue_existing_listing_analysis(
            background_tasks=background_tasks,
            settings=settings,
            valuation_service=valuation_service,
            gpt_item_profiler=gpt_item_profiler,
            listing_id=listing_id,
            owner_subject=principal.subject,
            category=payload.category,
            item_size=payload.size,
            user_condition=payload.condition,
            item_description=payload.description,
            brand_override=(str(payload.brand).strip() if brand_changed else None),
            debug=True,
            stage_images_after_analysis=stage_images_after_analysis,
            force_fresh_analysis=stage_images_after_analysis,
            job_id=str(analysis_job.get("job_id") or ""),
        )
        record = _with_latest_analysis_job(db, record, principal.subject)
        log_json(
            "listing_analysis_auto_queued",
            listing_id=listing_id,
            actor=principal.subject,
            job_id=analysis_job.get("job_id"),
            source="update_listing",
            brand_changed=brand_changed,
            stage_images_after_analysis=stage_images_after_analysis,
        )
    return ListingResponse(**_hydrate_listing_owner_name(db, record))


def _record_mannequin_rejection(db: Database, *, listing: dict, assets: list[dict],
                                reviewer_subject: str, notes: str) -> None:
    image_ids = sorted(str(asset.get("image_id") or asset.get("image_url")) for asset in assets)
    fingerprint = hashlib.sha256(json.dumps([listing["listing_id"], image_ids]).encode()).hexdigest()[:32]
    incident_id = f"incident-mannequin-{fingerprint}"
    if db.get_production_incident(incident_id):
        return
    analysis = listing.get("analysis") or {}
    db.create_production_incident(
        incident_id=incident_id, incident_type="mannequin_rejected", source="listing_owner_review",
        severity="medium", summary="Owner chose to publish without the AI mannequin image",
        listing_id=listing["listing_id"], item_id=listing.get("source_item_id"),
        details={"reviewer_subject": reviewer_subject, "notes": notes.strip(),
                 "title": listing.get("title"), "description": listing.get("description"),
                 "source_images": analysis.get("uploaded_images", []), "generated_assets": assets},
    )


@app.delete("/v1/listings/{listing_id}")
def delete_listing(
    listing_id: str,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    record = db.get_listing_by_id(listing_id)
    if not record or str(record.get("owner_subject") or "") != principal.subject:
        raise HTTPException(status_code=404, detail="listing not found")
    if db.listing_has_active_trade(listing_id):
        raise HTTPException(status_code=409, detail="Listing is part of an active trade and cannot be removed.")
    deleted = db.delete_listing(listing_id=listing_id, owner_subject=principal.subject)
    if not deleted:
        raise HTTPException(status_code=404, detail="listing not found")
    return {"status": "deleted", "listing_id": listing_id}


def _plain_graphql(settings: Settings, query: str, variables: dict) -> dict:
    if not settings.plain_api_key:
        raise HTTPException(status_code=503, detail="Customer support is not configured yet")
    try:
        response = httpx.post(
            settings.plain_api_url,
            headers={
                "Authorization": f"Bearer {settings.plain_api_key}",
                "Content-Type": "application/json",
            },
            json={"query": query, "variables": variables},
            timeout=settings.plain_timeout_s,
        )
        response.raise_for_status()
        payload = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        log_json("plain_support_request_failed", error=str(exc))
        raise HTTPException(status_code=502, detail="Support service is temporarily unavailable") from exc
    if payload.get("errors"):
        log_json("plain_support_graphql_failed", errors=payload.get("errors"))
        raise HTTPException(status_code=502, detail="Support service rejected the request")
    return payload.get("data") or {}


def _send_support_email(
    *,
    settings: Settings,
    recipient: str,
    customer_name: str,
    subject: str,
    heading: str,
    message: str,
    thread_id: str,
    listing_id: str,
) -> str:
    from .item_value_privacy import item_value_text
    message=item_value_text(message)
    heading=item_value_text(heading)
    recipient = email_recipient(settings, recipient)
    from_email = str(settings.notification_from_email or settings.ses_from_email or settings.smtp_from_email or "").strip()
    if not recipient or not from_email:
        return "skipped_not_configured"
    support_url = _absolute_public_url(settings.public_app_url, f"/?tab=closet&listing={listing_id}")
    text_body = (
        f"Hi {customer_name or 'there'},\n\n{message}\n\n"
        f"Support reference: {thread_id}\n"
        + (f"Listing: {support_url}\n" if support_url else "")
    )
    cta_html = (
        f'<a href="{html_escape(support_url)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;text-transform:uppercase;letter-spacing:2px;font-size:13px;font-weight:700;padding:14px 18px;">View Listing</a>'
        if support_url else ""
    )
    html_body = f"""<!doctype html>
<html><body style="margin:0;padding:0;background:#f8f4ee;color:#111827;font-family:Arial,Helvetica,sans-serif;">
<div style="max-width:640px;margin:0 auto;padding:28px 20px;">
<div style="font-family:Georgia,'Times New Roman',serif;font-size:42px;letter-spacing:4px;color:#64141f;">JOUFT</div>
<div style="font-size:13px;letter-spacing:5px;text-transform:uppercase;color:#7c7269;margin:4px 0 24px;">Customer Support</div>
<div style="background:#fff;border:1px solid #ded6cc;padding:24px;">
<p style="font-size:16px;line-height:1.5;">Hi {html_escape(customer_name or 'there')},</p>
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:30px;font-weight:400;">{html_escape(heading)}</h1>
<p style="font-size:16px;line-height:1.55;color:#4b5563;white-space:pre-wrap;">{html_escape(message)}</p>
<p style="font-size:13px;color:#6b7280;margin:20px 0;">Support reference: {html_escape(thread_id)}</p>
{cta_html}</div></div></body></html>"""

    def send_ses() -> str:
        try:
            session = boto3.session.Session(
                aws_access_key_id=(settings.ses_access_key_id or None),
                aws_secret_access_key=(settings.ses_secret_access_key or None),
                aws_session_token=(settings.ses_session_token or None),
                region_name=str(settings.ses_region or settings.aws_region or "us-east-1"),
            )
            ses_client(session, settings.ses_endpoint_url or None).send_email(
                Source=from_email,
                Destination={"ToAddresses": [recipient]},
                Message={
                    "Subject": {"Data": subject, "Charset": "UTF-8"},
                    "Body": {
                        "Text": {"Data": text_body, "Charset": "UTF-8"},
                        "Html": {"Data": html_body, "Charset": "UTF-8"},
                    },
                },
            )
            return "sent_ses"
        except Exception as exc:
            log_json("support_email_ses_failed", recipient=recipient, thread_id=thread_id, error=str(exc)[:300])
            return "failed_ses"

    def send_smtp() -> str:
        if not settings.smtp_host:
            return "skipped_smtp_not_configured"
        email = EmailMessage()
        email["Subject"] = subject
        email["From"] = from_email
        email["To"] = recipient
        email.set_content(text_body)
        email.add_alternative(html_body, subtype="html")
        try:
            with smtplib.SMTP(str(settings.smtp_host), int(settings.smtp_port), timeout=20) as smtp:
                if settings.smtp_use_tls:
                    smtp.starttls()
                if settings.smtp_username:
                    smtp.login(settings.smtp_username, settings.smtp_password or "")
                smtp.send_message(email)
            return "sent_smtp"
        except Exception as exc:
            log_json("support_email_smtp_failed", recipient=recipient, thread_id=thread_id, error=type(exc).__name__)
            return "failed_smtp"

    provider = str(settings.email_provider or "auto").strip().lower()
    if provider == "smtp":
        return send_smtp()
    result = send_ses()
    return result if provider == "ses" or result == "sent_ses" else send_smtp()


@app.post("/v1/listings/{listing_id}/support-requests", response_model=ListingSupportResponse)
def create_listing_support_request(
    listing_id: str,
    payload: ListingSupportRequest,
    background_tasks: BackgroundTasks,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    listing = db.get_listing_by_id(listing_id)
    if not listing or str(listing.get("owner_subject") or "") != principal.subject:
        raise HTTPException(status_code=404, detail="listing not found")

    email = payload.contact_email.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(status_code=422, detail="Enter a valid contact email")
    contact_name = (payload.contact_name or listing.get("owner_name") or "JOUFT member").strip()
    upsert_data = _plain_graphql(
        settings,
        """
        mutation UpsertCustomer($input: UpsertCustomerInput!) {
          upsertCustomer(input: $input) {
            customer { id }
            error { message code }
          }
        }
        """,
        {
            "input": {
                "identifier": {"emailAddress": email},
                "onCreate": {
                    "fullName": contact_name,
                    "shortName": contact_name.split()[0] if contact_name else "Member",
                    "email": {"email": email, "isVerified": principal.auth_type == "clerk"},
                    "externalId": principal.subject,
                },
                "onUpdate": {
                    "fullName": {"value": contact_name},
                    "externalId": {"value": principal.subject},
                },
            }
        },
    ).get("upsertCustomer") or {}
    if upsert_data.get("error") or not (upsert_data.get("customer") or {}).get("id"):
        log_json("plain_customer_upsert_failed", error=upsert_data.get("error"), actor=principal.subject)
        raise HTTPException(status_code=502, detail="Could not create the support customer")

    reason_label = payload.reason.replace("_", " ").title()
    image_urls = _display_image_urls_from_storage_images(_listing_storage_images(
        listing.get("images"), listing.get("analysis"), listing.get("listed_images")
    ))
    listing_url = f"{settings.public_app_url.rstrip('/')}?tab=closet&listing={listing_id}"
    context_lines = [
        f"**Issue type:** {reason_label}",
        f"**Listing:** {listing.get('title') or 'Untitled listing'}",
        f"**Listing ID:** `{listing_id}`",
        f"**Brand:** {listing.get('brand') or 'Unknown'}",
        f"**Category:** {listing.get('category') or 'Unknown'}",
        f"**Status:** {listing.get('status') or 'Unknown'}",
        f"**Platform:** {payload.platform or 'Unknown'}",
        f"**App version:** {payload.app_version or settings.version}",
        f"**Listing URL:** {listing_url}",
        "",
        "**Customer report**",
        payload.message.strip(),
    ]
    if image_urls:
        context_lines.extend(["", "**Listing images**", *image_urls[:6]])
    thread_data = _plain_graphql(
        settings,
        """
        mutation CreateThread($input: CreateThreadInput!) {
          createThread(input: $input) {
            thread { id status title }
            error { message code }
          }
        }
        """,
        {
            "input": {
                "title": f"Listing issue: {reason_label} - {listing.get('title') or listing_id}",
                "customerIdentifier": {"customerId": upsert_data["customer"]["id"]},
                "components": [{"componentText": {"text": "\n".join(context_lines)}}],
            }
        },
    ).get("createThread") or {}
    thread = thread_data.get("thread") or {}
    if thread_data.get("error") or not thread.get("id"):
        log_json("plain_thread_create_failed", error=thread_data.get("error"), actor=principal.subject, listing_id=listing_id)
        raise HTTPException(status_code=502, detail="Could not submit the support request")
    thread_id = str(thread["id"])
    db.create_listing_support_request(
        request_id=f"support-{uuid.uuid4()}",
        plain_thread_id=thread_id,
        listing_id=listing_id,
        owner_subject=principal.subject,
        contact_email=email,
        contact_name=contact_name,
        reason=payload.reason,
        message=payload.message.strip(),
    )
    background_tasks.add_task(
        _send_support_email,
        settings=settings,
        recipient=email,
        customer_name=contact_name.split()[0] if contact_name else "there",
        subject="We received your JOUFT support request",
        heading="Your request has been received",
        message=f"We received your report about {listing.get('title') or 'your listing'}. Our support team will review it and notify you when there is an update.",
        thread_id=thread_id,
        listing_id=listing_id,
    )
    log_json("listing_support_request_created", actor=principal.subject, listing_id=listing_id, plain_thread_id=thread_id)
    return ListingSupportResponse(thread_id=thread_id, listing_id=listing_id)


def _plain_support_status(value: object) -> str | None:
    normalized = str(value or "").strip().upper()
    return {
        "TODO": "open",
        "SNOOZED": "pending",
        "DONE": "resolved",
    }.get(normalized)


def _plain_webhook_message(event_type: str, payload: dict) -> str | None:
    if event_type == "thread.email_sent":
        email = payload.get("email") if isinstance(payload.get("email"), dict) else {}
        return str(email.get("markdownContent") or email.get("textContent") or "").strip() or None
    if event_type == "thread.chat_sent":
        chat = payload.get("chat") if isinstance(payload.get("chat"), dict) else {}
        return str(chat.get("text") or "").strip() or None
    return None


@app.post("/v1/webhooks/plain")
async def plain_webhook(
    request: Request,
    background_tasks: BackgroundTasks,
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    secret = str(settings.plain_webhook_secret or "").strip()
    if not secret:
        raise HTTPException(status_code=503, detail="Plain webhook signing is not configured")
    raw_body = await request.body()
    incoming_signature = str(request.headers.get("Plain-Request-Signature") or "").strip()
    if incoming_signature.lower().startswith("sha256="):
        incoming_signature = incoming_signature.split("=", 1)[1]
    expected_signature = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    if not incoming_signature or not hmac.compare_digest(incoming_signature.lower(), expected_signature.lower()):
        raise HTTPException(status_code=401, detail="Invalid Plain webhook signature")
    try:
        event = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=400, detail="Invalid Plain webhook payload") from exc
    if not isinstance(event, dict):
        raise HTTPException(status_code=400, detail="Invalid Plain webhook payload")
    event_id = str(event.get("id") or request.headers.get("Plain-Event-Id") or "").strip()
    event_type = str(event.get("type") or "").strip()
    payload = event.get("payload") if isinstance(event.get("payload"), dict) else {}
    event_type = str(payload.get("eventType") or event_type).strip()
    thread = payload.get("thread") if isinstance(payload.get("thread"), dict) else {}
    thread_id = str(thread.get("id") or "").strip()
    if not event_id or not event_type or not thread_id:
        raise HTTPException(status_code=400, detail="Plain webhook is missing event identifiers")

    message = _plain_webhook_message(event_type, payload)
    status = _plain_support_status(thread.get("status"))
    support_request, applied, previous_status = db.apply_plain_support_webhook(
        event_id=event_id,
        event_type=event_type,
        plain_thread_id=thread_id,
        status=status,
        latest_update=message,
    )
    if support_request is None:
        return {"status": "ignored", "reason": "unknown_thread"}
    if not applied:
        return {"status": "duplicate"}

    status_changed = bool(status and status != previous_status)
    is_agent_reply = bool(message and event_type in {"thread.email_sent", "thread.chat_sent"})
    if event_type == "thread.thread_created":
        status_changed = False
    if not status_changed and not is_agent_reply:
        return {"status": "processed"}

    listing_id = str(support_request.get("listing_id") or "")
    owner_subject = str(support_request.get("owner_subject") or "")
    if is_agent_reply:
        notification_title = "Support replied to your request"
        notification_body = message[:240]
        email_subject = "Update on your JOUFT support request"
        email_heading = "Our support team replied"
        email_message = message
    else:
        status_label = str(status or "updated").title()
        notification_title = f"Support request {status_label}"
        notification_body = f"Your support request for listing {listing_id} is now {status_label.lower()}."
        email_subject = f"Your JOUFT support request is {status_label.lower()}"
        email_heading = f"Request {status_label.lower()}"
        email_message = notification_body
    background_tasks.add_task(
        _create_user_notification_and_push,
        db=db,
        settings=settings,
        notification_id=f"plain-{event_id}",
        owner_subject=owner_subject,
        actor_subject="plain-support",
        type="support_update",
        title=notification_title,
        body=notification_body,
        entity_id=listing_id,
        action_tab="closet",
    )
    # Plain has already delivered email_sent events. Sending another email here would duplicate the reply.
    if event_type != "thread.email_sent":
        background_tasks.add_task(
            _send_support_email,
            settings=settings,
            recipient=str(support_request.get("contact_email") or ""),
            customer_name=str(support_request.get("contact_name") or "there").split()[0],
            subject=email_subject,
            heading=email_heading,
            message=email_message,
            thread_id=thread_id,
            listing_id=listing_id,
        )
    log_json("plain_support_webhook_processed", event_id=event_id, event_type=event_type, plain_thread_id=thread_id)
    return {"status": "processed"}


@app.post("/v1/offers", response_model=OfferResponse)
def create_offer(
    payload: OfferCreateRequest,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    return _create_offer(payload, principal, db, settings)


def _create_offer(payload: OfferCreateRequest, principal: AuthPrincipal, db: Database,
                  settings: Settings, *, stable_offer_id: str | None = None):
    # Internal retry key: not exposed as a public request parameter.
    if stable_offer_id:
        existing = db.get_trade_offer_by_id(stable_offer_id)
        if existing:
            expected_ids = set(payload.offered_listing_ids or []) | ({payload.offered_listing_id} if payload.offered_listing_id else set())
            if (existing['from_subject'] != principal.subject or existing['target_listing_id'] != payload.target_listing_id
                    or set(existing.get('offered_listing_ids') or [existing.get('offered_listing_id')]) != expected_ids):
                raise HTTPException(409, 'Trade request retry does not match the original request')
            return OfferResponse(**existing)
    _require_subscription_entitlement(db, principal)
    offered_ids = [x for x in (payload.offered_listing_ids or []) if isinstance(x, str) and x.strip()]
    if payload.offered_listing_id and payload.offered_listing_id.strip():
        offered_ids.append(payload.offered_listing_id.strip())
    offered_ids = list(dict.fromkeys(offered_ids))
    if payload.target_listing_id in offered_ids:
        raise HTTPException(status_code=400, detail="Target listing cannot be included in offered listings")
    target = db.get_listing_by_id(payload.target_listing_id)
    if not target:
        raise HTTPException(status_code=404, detail="Target listing not found")
    if target["owner_subject"] == principal.subject:
        raise HTTPException(status_code=400, detail="Cannot create a trade offer on your own listing")
    if db.find_active_trade_request(principal.subject, payload.target_listing_id):
        raise HTTPException(status_code=409, detail="You already have an active trade request for this listing")
    if str(target.get("status", "")).lower() != "active":
        raise HTTPException(status_code=400, detail="Target listing is not active")
    target_value = float(target.get("estimated_value") or 0)
    if target_value <= 0:
        raise HTTPException(status_code=400, detail="Target listing must have a valid estimated value")
    tolerance, _ = _trade_match_tolerance(target_value)
    for offered_id in offered_ids:
        offered = db.get_listing_by_id(offered_id)
        if not offered:
            raise HTTPException(status_code=404, detail=f"Offered listing not found: {offered_id}")
        if offered["owner_subject"] != principal.subject:
            raise HTTPException(status_code=403, detail="You can only offer your own listings")
        if str(offered.get("status", "")).lower() != "active":
            raise HTTPException(status_code=400, detail="All offered listings must be active")
        offered_value = float(offered.get("estimated_value") or 0)
        if offered_value <= 0:
            raise HTTPException(status_code=400, detail="All offered listings must have a valid estimated value")
        if abs(offered_value - target_value) > tolerance:
            raise HTTPException(status_code=400, detail="Each offered listing must be within the trade price band")

    try:
        offer = db.create_trade_offer(
            offer_id=stable_offer_id or str(uuid.uuid4()),
            target_listing_id=payload.target_listing_id,
            offered_listing_id=offered_ids[0] if offered_ids else "",
            offered_listing_ids=offered_ids,
            from_subject=principal.subject,
            to_subject=target["owner_subject"],
            from_receive_address=_profile_primary_shipping_address_for_offer(db, principal.subject, settings),
            message=(payload.message or "").strip(),
            status="pending" if offered_ids else "requested",
        )
    except ActiveTradeRequestError as exc:
        raise HTTPException(409, str(exc)) from exc
    offer["from_name"] = _profile_subject_first_name(db, offer.get("from_subject"))
    offer["to_name"] = _profile_subject_first_name(db, offer.get("to_subject"))
    target_title = str(target.get("title") or "your listing").strip() or "your listing"
    actor_name = _profile_subject_first_name(db, principal.subject) or "Someone"
    _create_user_notification_and_push(
        db=db,
        settings=settings,
        notification_id=str(uuid.uuid4()),
        owner_subject=str(target["owner_subject"]),
        actor_subject=principal.subject,
        type="trade-offer-received",
        title="Trade requested" if not offered_ids else "Trade offer received",
        body=(f"{actor_name} wants to trade for {target_title}. Choose an item from their closet."
              if not offered_ids else f"{actor_name} sent an offer for {target_title}."),
        entity_id=str(offer["offer_id"]),
        action_tab="inbox",
    )
    return OfferResponse(**offer)


@app.get("/v1/offers/incoming")
def list_incoming_offers(
    status: str = "pending",
    limit: int = 50,
    offer_id: str | None = None,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    allowed_status = {"active", "done", "requested", "proposed", "pending", "accepted", "declined", "countered", "cancelled", "all"}
    status_norm = (status or "pending").strip().lower()
    if status_norm not in allowed_status:
        raise HTTPException(status_code=400, detail="Invalid status filter")
    filter_status = None if status_norm in {"all", "pending"} else status_norm
    if offer_id:
        offer = db.get_trade_offer_by_id(offer_id)
        if not offer or principal.subject not in {offer.get("from_subject"), offer.get("to_subject")}:
            raise HTTPException(status_code=404, detail="Offer not found")
        offers = [offer]
    else:
        offers = db.list_trade_offers_for_subject(principal.subject, limit=limit, status=filter_status)
    if status_norm == "pending":
        offers = [offer for offer in offers if str(offer.get("status") or "").lower() in {"requested", "proposed", "pending"}]
    listing_ids: list[str] = []
    for offer in offers:
        target_id = str(offer.get("target_listing_id") or "").strip()
        if target_id:
            listing_ids.append(target_id)
        offered_ids = [x for x in (offer.get("offered_listing_ids") or []) if isinstance(x, str) and x.strip()]
        if not offered_ids and isinstance(offer.get("offered_listing_id"), str):
            offered_ids = [offer["offered_listing_id"]]
        listing_ids.extend(offered_ids)
        selected_offered_id = str(offer.get("selected_offered_listing_id") or "").strip()
        if selected_offered_id:
            listing_ids.append(selected_offered_id)
    listing_map = db.get_listings_by_ids(listing_ids)
    items: list[OfferWithListingsResponse] = []
    for offer in offers:
        target = listing_map.get(str(offer["target_listing_id"]))
        offered_ids = [x for x in (offer.get("offered_listing_ids") or []) if isinstance(x, str) and x.strip()]
        offered_listings = [listing_map.get(str(x)) for x in offered_ids]
        offered_listings = [x for x in offered_listings if x]
        selected_offered_id = str(offer.get("selected_offered_listing_id") or "").strip()
        offered = listing_map.get(selected_offered_id) if selected_offered_id else None
        offered = offered or (offered_listings[0] if offered_listings else listing_map.get(str(offer["offered_listing_id"])))
        if not target or (offered_ids and not offered):
            continue
        items.append(
            OfferWithListingsResponse(
                offer_id=offer["offer_id"],
                target_listing_id=offer["target_listing_id"],
                offered_listing_id=offer["offered_listing_id"],
                offered_listing_ids=offered_ids,
                selected_offered_listing_id=offer.get("selected_offered_listing_id"),
                from_subject=offer["from_subject"],
                to_subject=offer["to_subject"],
                from_name=_profile_subject_first_name(db, offer.get("from_subject")),
                to_name=_profile_subject_first_name(db, offer.get("to_subject")),
                status=offer["status"],
                message=offer.get("message") or "",
                created_at=offer["created_at"],
                updated_at=offer["updated_at"],
                target_listing=ListingResponse(**target),
                offered_listing=ListingResponse(**offered) if offered else None,
                offered_listings=[ListingResponse(**x) for x in offered_listings],
            )
        )
    serialized_items = [item.model_dump() for item in items]
    for item in serialized_items:
        if item["status"] == "accepted":
            # Both participants need progress, but only their own label/address is exposed elsewhere.
            item["shipping_progress"] = [
                {"from_subject": shipment.get("from_subject"),
                 "tracking_status": shipment.get("tracking_status"), "status": shipment.get("status")}
                for shipment in db.list_shipments_for_offer(item["offer_id"])
            ]
    return {
        "count": len(items),
        "items": serialized_items,
        "actor": {"auth_type": principal.auth_type, "subject": principal.subject},
    }


def get_shipping_db():
    # Session advisory locks must not share the cached API connection across threads.
    connection = Database(get_settings().database_url)
    try:
        yield connection
    finally:
        connection.close()


@app.post("/v1/offers/{offer_id}/action", response_model=OfferResponse)
def action_offer(
    offer_id: str,
    payload: OfferActionRequest,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_shipping_db),
    settings: Settings = Depends(get_settings),
):
    with db.analysis_execution_lock(f'trade-shipping:{offer_id}') as acquired:
        if not acquired:
            raise HTTPException(409, 'This trade is being updated. Refresh and try again.')
        return _action_offer_impl(offer_id, payload, principal, db, settings)


def _action_offer_impl(offer_id, payload, principal, db, settings):
    offer = db.get_trade_offer_by_id(offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    if principal.subject not in {offer.get("from_subject"), offer.get("to_subject")}:
        raise HTTPException(status_code=403, detail="Forbidden")
    if payload.status == "proposed":
        if principal.subject != str(offer.get("to_subject") or "") or str(offer.get("status") or "") not in {"requested", "pending"}:
            raise HTTPException(status_code=400, detail="Only the listing owner can propose an exchange for a requested trade")
        proposed_ids = list(dict.fromkeys(str(x).strip() for x in payload.proposed_listing_ids if str(x).strip()))
        if len(proposed_ids) != 1:
            raise HTTPException(status_code=400, detail="Select exactly one item for the trade proposal")
        target = db.get_listing_by_id(str(offer.get("target_listing_id") or "")) or {}
        if str(target.get("status") or "").lower() != "active":
            raise HTTPException(status_code=409, detail="The requested item is no longer available")
        candidate = db.get_listing_by_id(proposed_ids[0])
        if not candidate or str(candidate.get("owner_subject") or "") != str(offer.get("from_subject") or ""):
            raise HTTPException(status_code=400, detail="Select an active listing owned by the requester")
        if str(candidate.get("status") or "").lower() != "active":
            raise HTTPException(status_code=400, detail="The selected listing is not active")
        target_value = float(target.get("estimated_value") or 0)
        tolerance, _ = _trade_match_tolerance(target_value)
        if target_value <= 0 or abs(float(candidate.get("estimated_value") or 0) - target_value) > tolerance:
            raise HTTPException(status_code=400, detail="The selected listing is outside the trade value band")
        updated = db.set_trade_offer_proposal(
            offer_id=offer_id,
            actor_subject=principal.subject,
            offered_listing_ids=proposed_ids,
            receive_address=_profile_primary_shipping_address_for_offer(db, principal.subject, settings),
        )
        if not updated:
            raise HTTPException(status_code=404, detail="Offer not found")
        updated["from_name"] = _profile_subject_first_name(db, updated.get("from_subject"))
        updated["to_name"] = _profile_subject_first_name(db, updated.get("to_subject"))
        target_title = str(target.get("title") or "the requested item").strip() or "the requested item"
        actor_name = _profile_subject_first_name(db, principal.subject) or "The listing owner"
        _create_user_notification_and_push(
            db=db,
            settings=settings,
            notification_id=str(uuid.uuid4()),
            owner_subject=str(offer.get("from_subject") or ""),
            actor_subject=principal.subject,
            event_key="proposal:" + offer_id + ":" + ",".join(sorted(proposed_ids)),
            type="trade-proposal-received",
            title="Trade proposal received",
            body=f"{actor_name} selected an item for your trade request for {target_title}.",
            entity_id=offer_id,
            action_tab="inbox",
        )
        return OfferResponse(**updated)
    if payload.status == "accepted" and principal.subject == str(offer.get("to_subject") or ""):
        raise HTTPException(status_code=400, detail="Sender is already marked ready. Only the receiver needs to accept.")
    if payload.status == "accepted" and str(offer.get("status") or "").lower() in {"accepted", "cancelled", "declined"}:
        raise HTTPException(status_code=409, detail="This trade is no longer available")
    if payload.status == "accepted" and not _subject_has_complete_shipping_address(db, principal.subject, settings):
        raise HTTPException(status_code=400, detail="Add a complete shipping address in Profile before accepting trade")
    if payload.status == "accepted":
        _require_subscription_entitlement(db, principal)
    if payload.status == "accepted" and payload.receive_address is None:
        raise HTTPException(status_code=400, detail="Select receive shipping address while accepting trade")
    if payload.status == "accepted" and principal.subject == str(offer.get("from_subject") or ""):
        offered_ids = [x for x in (offer.get("offered_listing_ids") or []) if isinstance(x, str) and x.strip()]
        if not offered_ids and isinstance(offer.get("offered_listing_id"), str) and offer["offered_listing_id"].strip():
            offered_ids = [offer["offered_listing_id"].strip()]
        selected_offered_id = str(payload.selected_offered_listing_id or "").strip()
        if not selected_offered_id and len(offered_ids) == 1:
            selected_offered_id = offered_ids[0]
        if selected_offered_id not in offered_ids:
            raise HTTPException(status_code=400, detail="Select one offered item to accept for this trade")
    receive_address_payload = payload.receive_address.model_dump() if payload.receive_address else None
    if payload.status == "accepted":
        receive_address_payload = {
            key: value.strip() if isinstance(value, str) else value
            for key, value in receive_address_payload.items()
        }
        selected_address = {
            "name": receive_address_payload.get("full_name"),
            "line1": receive_address_payload.get("address_line1"),
            "city": receive_address_payload.get("city"),
            "state": receive_address_payload.get("state"),
            "postal": receive_address_payload.get("postal_code"),
            "country": receive_address_payload.get("country"),
        }
        if not _address_complete(selected_address):
            raise HTTPException(
                status_code=400,
                detail="Select a complete receive shipping address, including name, street, city, state, ZIP code and country, before accepting trade",
            )
        _require_standard_shipping_region(selected_address)
        receive_address_payload["state"] = receive_address_payload["state"].upper()
        receive_address_payload["country"] = receive_address_payload["country"].upper()
    final_acceptance = (
        payload.status == "accepted"
        and principal.subject == str(offer.get("from_subject") or "")
        and str(offer.get("status") or "").lower() == "proposed"
    )
    try:
        if final_acceptance:
            updated = db.finalize_trade_offer_acceptance(
                offer_id=offer_id,
                actor_subject=principal.subject,
                receive_address=receive_address_payload,
                selected_offered_listing_id=str(payload.selected_offered_listing_id or offer.get("selected_offered_listing_id") or ""),
            )
        else:
            updated = db.set_trade_offer_participant_action(
                offer_id=offer_id,
                actor_subject=principal.subject,
                status=payload.status,
                receive_address=receive_address_payload,
                selected_offered_listing_id=payload.selected_offered_listing_id,
            )
    except TradeListingUnavailableError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if not updated:
        raise HTTPException(status_code=404, detail="Offer not found")
    if str(updated.get('status') or '').lower() == 'cancelled':
        from .shipping_admin import refund_purchase
        rows = db.fetchall(f'SELECT purchase_id FROM shipping_label_purchases WHERE offer_id={db.param}', (offer_id,))
        db.commit()
        for row in rows:
            try:
                refund_purchase(db, settings, row[0], principal.subject)
            except Exception:
                # Cancellation stays effective; administrators can resolve in the purchase queue.
                log_json('shipping_cancel_refund_needs_review', offer_id=offer_id, purchase_id=row[0])
    if str(updated.get("status") or "").lower() == "accepted" and str(offer.get("status") or "").lower() != "accepted":
        # Notify the counterparty: the original requester completes final acceptance.
        # Acceptance never purchases postage. Each member confirms their own label separately.
        from_subject = str(updated.get("from_subject") or "").strip()
        to_subject = str(updated.get("to_subject") or "").strip()
        recipient_subject = to_subject if principal.subject == from_subject else from_subject
        if recipient_subject and recipient_subject != principal.subject:
            target = db.get_listing_by_id(str(updated.get("target_listing_id") or "")) or {}
            actor_name = _profile_subject_first_name(db, principal.subject) or "Someone"
            title = str(target.get("title") or "your trade offer").strip() or "your trade offer"
            _create_user_notification_and_push(
                db=db,
                settings=settings,
                notification_id=str(uuid.uuid4()),
                owner_subject=recipient_subject,
                actor_subject=principal.subject,
                event_key="trade-confirmed:" + offer_id,
                type="trade-offer-accepted",
                title="Trade confirmed",
                body=f"{actor_name} confirmed your trade for {title}. Open Trades to review the items and arrange shipping.",
                entity_id=str(updated.get("offer_id") or offer_id),
                action_tab="inbox",
            )
    if str(updated.get("status") or "").lower() == "declined" and str(offer.get("status") or "").lower() != "declined":
        from_subject = str(updated.get("from_subject") or "").strip()
        to_subject = str(updated.get("to_subject") or "").strip()
        recipient_subject = to_subject if principal.subject == from_subject else from_subject
        if recipient_subject and recipient_subject != principal.subject:
            target = db.get_listing_by_id(str(updated.get("target_listing_id") or "")) or {}
            actor_name = _profile_subject_first_name(db, principal.subject) or "The other member"
            title = str(target.get("title") or "the requested item").strip() or "the requested item"
            _create_user_notification_and_push(
                db=db,
                settings=settings,
                notification_id=str(uuid.uuid4()),
                owner_subject=recipient_subject,
                actor_subject=principal.subject,
                type="trade-offer-declined",
                title="Trade offer declined",
                body=f"{actor_name} declined the trade for {title}.",
                entity_id=str(updated.get("offer_id") or offer_id),
                action_tab="inbox",
            )
    updated["from_name"] = _profile_subject_first_name(db, updated.get("from_subject"))
    updated["to_name"] = _profile_subject_first_name(db, updated.get("to_subject"))
    return OfferResponse(**updated)


@app.get("/v1/offers/{offer_id}/proposal-candidates")
def list_offer_proposal_candidates(
    offer_id: str,
    limit: int = 100,
    offset: int = 0,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
):
    offer = db.get_trade_offer_by_id(offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    if principal.subject != str(offer.get("to_subject") or ""):
        raise HTTPException(status_code=403, detail="Only the listing owner can choose a requested item")
    if str(offer.get("status") or "").lower() not in {"requested", "pending"}:
        raise HTTPException(status_code=409, detail="This request is no longer awaiting item selection")
    target = db.get_listing_by_id(str(offer.get("target_listing_id") or "")) or {}
    if str(target.get("status") or "").lower() != "active":
        raise HTTPException(status_code=409, detail="The requested item is no longer available")
    target_value = float(target.get("estimated_value") or 0)
    tolerance, _ = _trade_match_tolerance(target_value)
    safe_limit, safe_offset = min(max(limit, 1), 100), max(offset, 0)
    records, source_offset = [], 0
    while len(records) <= safe_offset + safe_limit:
        batch = db.list_owner_listings(str(offer.get("from_subject") or ""), limit=100, offset=source_offset)
        records.extend(item for item in batch
                       if str(item.get("status") or "").lower() == "active"
                       and float(item.get("estimated_value") or 0) > 0 and target_value > 0
                       and abs(float(item.get("estimated_value") or 0) - target_value) <= tolerance)
        if len(batch) < 100:
            break
        source_offset += len(batch)
    page = records[safe_offset:safe_offset + safe_limit]
    has_more = len(records) > safe_offset + safe_limit
    return {"count": len(page), "items": [ListingResponse(**item).model_dump() for item in page],
            "has_more": has_more, "next_offset": safe_offset + len(page) if has_more else None}


def _subject_shipping_snapshot(db: Database, subject: str, settings: Settings | None = None) -> dict[str, str | None]:
    p = db.get_user_profile_quiz(subject) or {}
    shipping_name = (p.get("shipping_full_name") or "").strip() if isinstance(p.get("shipping_full_name"), str) else ""
    if not shipping_name:
        listings = db.list_recent_listings(limit=5000, include_analysis=False, include_media=False)
        for listing in listings:
            if str(listing.get("owner_subject") or "") == subject:
                candidate = listing.get("owner_name")
                if isinstance(candidate, str) and candidate.strip():
                    shipping_name = candidate.strip()
                    break
    return {
        "name": shipping_name or None,
        "line1": p.get("shipping_address_line1"),
        "line2": p.get("shipping_address_line2"),
        "city": p.get("shipping_city"),
        "state": p.get("shipping_state"),
        "postal": p.get("shipping_postal_code"),
        "country": p.get("shipping_country") or "US",
        "email": (p.get("shipping_email") if p.get("shipping_email") else (settings.shippo_default_contact_email if settings else None)),
        "phone": (p.get("shipping_phone") if p.get("shipping_phone") else (settings.shippo_default_contact_phone if settings else None)),
    }


def _receive_address_snapshot_from_offer(*, offer: dict, subject: str, db: Database, settings: Settings) -> dict[str, str | None]:
    key = "from_receive_address" if subject == str(offer.get("from_subject") or "") else "to_receive_address"
    raw = offer.get(key)
    if isinstance(raw, dict):
        # Legacy offers sometimes saved only name/country, not an agreed destination.
        # Resolve those like absent snapshots; never replace an actual partial/full destination.
        if not any(str(raw.get(k) or '').strip() for k in ('address_line1', 'address_line2', 'city', 'state', 'postal_code')):
            return _subject_shipping_snapshot(db, subject, settings)
        return {
            "name": (raw.get("full_name") if isinstance(raw.get("full_name"), str) else None),
            "line1": (raw.get("address_line1") if isinstance(raw.get("address_line1"), str) else None),
            "line2": (raw.get("address_line2") if isinstance(raw.get("address_line2"), str) else None),
            "city": (raw.get("city") if isinstance(raw.get("city"), str) else None),
            "state": (raw.get("state") if isinstance(raw.get("state"), str) else None),
            "postal": (raw.get("postal_code") if isinstance(raw.get("postal_code"), str) else None),
            "country": (raw.get("country") if isinstance(raw.get("country"), str) else "US"),
            "email": None,
            "phone": None,
        }
    return _subject_shipping_snapshot(db, subject, settings)


def _profile_primary_shipping_address_for_offer(db: Database, subject: str, settings: Settings) -> dict[str, object] | None:
    snapshot = _subject_shipping_snapshot(db, subject, settings)
    if not _address_complete(snapshot):
        return None
    return {
        "full_name": snapshot.get("name"),
        "address_line1": snapshot.get("line1"),
        "address_line2": snapshot.get("line2"),
        "city": snapshot.get("city"),
        "state": snapshot.get("state"),
        "postal_code": snapshot.get("postal"),
        "country": snapshot.get("country") or "US",
        "is_default": True,
    }


def _outbound_leg_for_subject(offer: dict, subject: str) -> tuple[str, str, str, str]:
    from_subject_offer = str(offer.get("from_subject") or "")
    to_subject_offer = str(offer.get("to_subject") or "")
    offered_ids = [x for x in (offer.get("offered_listing_ids") or []) if isinstance(x, str) and x.strip()]
    if not offered_ids and isinstance(offer.get("offered_listing_id"), str):
        offered_ids = [offer["offered_listing_id"]]
    selected_offered_id = str(offer.get("selected_offered_listing_id") or "").strip()
    if selected_offered_id in offered_ids:
        offered_ids = [selected_offered_id]
    target_listing_id = str(offer.get("target_listing_id") or "")
    if subject == from_subject_offer:
        return from_subject_offer, to_subject_offer, (offered_ids[0] if offered_ids else ""), target_listing_id
    return to_subject_offer, from_subject_offer, target_listing_id, (offered_ids[0] if offered_ids else "")


def _estimated_shipping_weight_oz_from_listing(listing: dict | None, settings: Settings) -> float:
    from .shipping_estimates import positive_number
    listing = listing or {}
    analysis = listing.get('analysis') or {}
    profile = analysis.get('item_profile') or {}
    shipping_profile = profile.get('shipping_profile') or {}
    weight = shipping_profile.get('estimated_weight_oz')
    if weight is not None:
        if isinstance(weight, str):
            match = re.fullmatch(r'\s*(\d+(?:\.\d+)?)\s*(oz|ounces?|lbs?|pounds?)?\s*', weight.lower())
            weight = float(match.group(1)) * (16 if match.group(2) and match.group(2).startswith(('lb', 'pound')) else 1) if match else None
        numeric = positive_number(weight)
        if numeric is None:
            raise HTTPException(400, 'Estimated packed weight is invalid. Update the listing analysis before getting a label.')
        return numeric
    from .gpt_item_profile import GptItemProfiler
    inferred = GptItemProfiler._default_shipping_weight_oz(
        item_type=f"{shipping_profile.get('item_type') or ''} {listing.get('title') or ''}", category=listing.get('category'))
    if inferred is None:
        raise HTTPException(400, 'Estimated packed weight is unavailable. Update the listing analysis before getting a label.')
    return inferred


def _estimated_shipping_dimensions_from_listing(listing):
    from .shipping_estimates import default_packed_dimensions, positive_number
    listing = listing or {}
    analysis = listing.get('analysis') or {}
    profile = analysis.get('item_profile') or {}
    shipping = profile.get('shipping_profile') or {}
    fields = [shipping.get(f'estimated_{axis}_in') for axis in ('length', 'width', 'height')]
    if any(value is not None for value in fields):
        dimensions = dict(zip(('length', 'width', 'height'), [positive_number(value) for value in fields]))
    else:
        dimensions = default_packed_dimensions(shipping.get('item_type'), listing.get('title'), listing.get('category'))
    if not dimensions:
        raise HTTPException(400, 'Estimated packed dimensions are unavailable. Update the listing analysis before getting a label.')
    return dimensions


def _hydrate_shipment_party_fields(db: Database, shipment: dict) -> dict:
    hydrated = dict(shipment)
    from .shipping_lifecycle import shipment_lifecycle
    hydrated.update(shipment_lifecycle(db, shipment))
    from_snapshot = _subject_shipping_snapshot(db, str(shipment.get("from_subject") or ""))
    to_snapshot = _subject_shipping_snapshot(db, str(shipment.get("to_subject") or ""))
    mapping = (
        ("from_name", "name", from_snapshot),
        ("from_address_line1", "line1", from_snapshot),
        ("from_address_line2", "line2", from_snapshot),
        ("from_city", "city", from_snapshot),
        ("from_state", "state", from_snapshot),
        ("from_postal_code", "postal", from_snapshot),
        ("from_country", "country", from_snapshot),
        ("to_name", "name", to_snapshot),
        ("to_address_line1", "line1", to_snapshot),
        ("to_address_line2", "line2", to_snapshot),
        ("to_city", "city", to_snapshot),
        ("to_state", "state", to_snapshot),
        ("to_postal_code", "postal", to_snapshot),
        ("to_country", "country", to_snapshot),
    )
    for out_key, src_key, snapshot in mapping:
        current = hydrated.get(out_key)
        if isinstance(current, str) and current.strip():
            continue
        replacement = snapshot.get(src_key)
        if isinstance(replacement, str) and replacement.strip():
            hydrated[out_key] = replacement.strip()
        elif out_key.endswith("_country") and not current:
            hydrated[out_key] = "US"

    # Fallback to listing owners for names when profile-based name is unavailable.
    if not (isinstance(hydrated.get("from_name"), str) and hydrated.get("from_name", "").strip()):
        from_listing = db.get_listing_by_id(str(shipment.get("from_listing_id") or ""))
        from_owner = (from_listing or {}).get("owner_name")
        if isinstance(from_owner, str) and from_owner.strip():
            hydrated["from_name"] = from_owner.strip()
    if not (isinstance(hydrated.get("to_name"), str) and hydrated.get("to_name", "").strip()):
        to_listing = db.get_listing_by_id(str(shipment.get("to_listing_id") or ""))
        to_owner = (to_listing or {}).get("owner_name")
        if isinstance(to_owner, str) and to_owner.strip():
            hydrated["to_name"] = to_owner.strip()
    return hydrated


def _shipment_address_snapshot(shipment: dict, prefix: str) -> dict[str, str | None]:
    return {
        "name": shipment.get(f"{prefix}_name"),
        "line1": shipment.get(f"{prefix}_address_line1"),
        "line2": shipment.get(f"{prefix}_address_line2"),
        "city": shipment.get(f"{prefix}_city"),
        "state": shipment.get(f"{prefix}_state"),
        "postal": shipment.get(f"{prefix}_postal_code"),
        "country": shipment.get(f"{prefix}_country") or "US",
        "email": None,
        "phone": None,
    }


def _visible_shipments_for_subject(*, shipments: list[dict], subject: str) -> list[dict]:
    actor = str(subject or "")
    return [s for s in shipments if str(s.get("from_subject") or "") == actor]


def _address_complete(a: dict[str, str | None]) -> bool:
    return bool(
        (a.get("name") or "").strip()
        and (a.get("line1") or "").strip()
        and (a.get("city") or "").strip()
        and (a.get("state") or "").strip()
        and (a.get("postal") or "").strip()
        and (a.get("country") or "").strip()
    )


def _subject_has_complete_shipping_address(db: Database, subject: str, settings: Settings | None = None) -> bool:
    return _address_complete(_subject_shipping_snapshot(db, subject, settings))


def _contact_complete(a: dict[str, str | None]) -> bool:
    return bool((a.get("email") or "").strip() and (a.get("phone") or "").strip())


def _parse_iso_dt(value: str | None) -> datetime | None:
    raw = str(value or "").strip()
    if not raw:
        return None
    try:
        normalized = raw.replace("Z", "+00:00")
        dt = datetime.fromisoformat(normalized)
        if dt.tzinfo is None:
            return dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def _shippo_carrier_token(carrier: str | None) -> str:
    raw = str(carrier or "").strip().lower()
    aliases = {
        "usps": "usps",
        "united states postal service": "usps",
        "ups": "ups",
        "fedex": "fedex",
        "dhl express": "dhl_express",
        "dhl": "dhl_express",
    }
    return aliases.get(raw, raw.replace(" ", "_"))


def _shippo_tracking_snapshot(*, settings: Settings, carrier: str | None, tracking_number: str | None) -> dict | None:
    key = (settings.shippo_api_key or "").strip()
    carrier_raw = str(carrier or "").strip()
    tracking_raw = str(tracking_number or "").strip()
    if not key or not carrier_raw or not tracking_raw:
        return None
    carrier_token = _shippo_carrier_token(carrier_raw)
    base = settings.shippo_api_base_url.rstrip("/")
    headers = {"Authorization": f"ShippoToken {key}"}
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(f"{base}/tracks/{carrier_token}/{tracking_raw}", headers=headers)
        if resp.status_code >= 400:
            return None
        body = resp.json() if resp.content else {}
        status_obj = body.get("tracking_status") if isinstance(body, dict) else None
        if not isinstance(status_obj, dict):
            status_obj = {}
        status_code = str(status_obj.get("status") or body.get("tracking_status") or "").strip().upper()
        status_map = {
            "UNKNOWN": "label_created",
            "PRE_TRANSIT": "label_created",
            "TRANSIT": "shipped",
            "OUT_FOR_DELIVERY": "out_for_delivery",
            "DELIVERED": "delivered",
            "RETURNED": "returned",
            "FAILURE": "exception",
        }
        events = body.get("tracking_history") if isinstance(body, dict) else []
        history = []
        if isinstance(events, list):
            for event in events[:20]:
                if not isinstance(event, dict):
                    continue
                history.append({
                    "status": str(event.get("status") or "").strip(),
                    "status_details": str(event.get("status_details") or "").strip(),
                    "status_date": str(event.get("status_date") or "").strip(),
                    "location": str(event.get("location") or "").strip(),
                })
        return {
            "status": status_map.get(status_code, "label_created"),
            "tracking_status": status_code.lower(),
            "tracking_status_details": str(status_obj.get("status_details") or "").strip() or None,
            "tracking_status_updated_at": str(status_obj.get("status_date") or "").strip() or None,
            "tracking_eta": str(body.get("eta") or "").strip() or None,
            "tracking_history": history,
        }
    except Exception:
        return None


def _tracking_status_label(value: str | None) -> str:
    normalized = str(value or "").strip().lower()
    labels = {
        "label_created": "Label created",
        "pre_transit": "Label created",
        "shipped": "In transit",
        "transit": "In transit",
        "out_for_delivery": "Out for delivery",
        "delivered": "Delivered",
        "returned": "Returned",
        "exception": "Delivery exception",
    }
    return labels.get(normalized, normalized.replace("_", " ").title() if normalized else "Tracking updated")


def _absolute_public_url(base_url: str | None, path_or_url: object) -> str:
    value = str(path_or_url or "").strip()
    if not value:
        return ""
    if value.startswith("http://") or value.startswith("https://"):
        return value
    base = str(base_url or "").strip().rstrip("/")
    if not base:
        return value
    return f"{base}/{value.lstrip('/')}"


def _is_email_reachable_url(value: object) -> bool:
    raw = str(value or "").strip()
    if not raw.startswith("http://") and not raw.startswith("https://"):
        return False
    parsed = urlparse(raw)
    hostname = (parsed.hostname or "").lower()
    return hostname not in {"localhost", "127.0.0.1", "0.0.0.0", "::1"}


def _listing_email_detail(label: str, value: object) -> str:
    text = str(value or "").strip()
    return f"{label}: {text}" if text else ""


def _listing_condition_label(value: object) -> str:
    raw = str(value or "").strip()
    labels = {
        "likenew": "Like New",
        "newwithtags": "New with Tags",
        "new": "New",
    }
    return labels.get(raw.replace(" ", "").replace("_", "").lower(), raw)


def _send_listing_published_email_if_configured(
    *,
    settings: Settings,
    owner_subject: str,
    listing_id: str,
    title: str,
) -> str:
    notification_from_email = str(settings.notification_from_email or "").strip()
    profile_db = Database(settings.database_url)
    profile = profile_db.get_user_profile_quiz(owner_subject) or {}
    recipient = email_recipient(settings, profile.get("email") or profile.get("shipping_email"))
    if not recipient:
        return "skipped_no_recipient"

    listing = profile_db.get_listing_by_id(listing_id) or {}
    customer_name = str(profile.get("first_name") or "there").strip() or "there"
    listing_title = str(listing.get("title") or title or "your listing").strip() or "your listing"
    brand = str(listing.get("brand") or "").strip()
    category = str(listing.get("category") or "").strip()
    condition = _listing_condition_label(listing.get("condition"))
    from .listing_sizes import listing_display_size
    size = listing_display_size(listing).strip()
    city = str(listing.get("city") or "").strip()
    description = str(listing.get("description") or "").strip()
    from .item_value_privacy import item_value_text
    listing_title=item_value_text(listing_title)
    description=item_value_text(description)
    images = listing.get("images") if isinstance(listing.get("images"), list) else []
    hero_image = str(listing.get("image") or (images[0] if images else "") or "").strip()
    hero_image_url = _absolute_public_url(settings.public_api_url, hero_image)
    if hero_image_url and not _is_email_reachable_url(hero_image_url):
        log_json(
            "listing_published_email_image_skipped",
            listing_id=listing_id,
            public_api_url=settings.public_api_url,
            reason="image_url_not_publicly_reachable",
        )
        hero_image_url = ""
    listing_url = _absolute_public_url(settings.public_app_url, f"/?tab=market&listing={listing_id}")
    detail_rows = [
        ("Brand", brand),
        ("Category", category),
        ("Condition", condition),
        ("Size", size),
        ("Location", city),
    ]
    detail_rows = [(label, item_value_text(value)) for label, value in detail_rows if str(value or "").strip()]
    detail_lines = [_listing_email_detail(label, value) for label, value in detail_rows]
    subject = "Your listing is live on JOUFT"
    text_body = (
        f"Hi {customer_name},\n\n"
        f"{listing_title} has been published to Marketplace.\n\n"
        + "\n".join(detail_lines)
        + ("\n\n" if detail_lines else "")
        + (f"{description}\n\n" if description else "")
        + (f"View listing: {listing_url}\n\n" if listing_url else "")
        + "You can now receive trade offers from matched members.\n"
    )
    detail_html = "".join(
        f"<tr><td style=\"padding:6px 12px 6px 0;color:#6b7280;font-size:13px;text-transform:uppercase;letter-spacing:1.5px;\">{html_escape(label)}</td>"
        f"<td style=\"padding:6px 0;color:#111827;font-size:16px;font-weight:600;\">{html_escape(str(value))}</td></tr>"
        for label, value in detail_rows
    )
    hero_html = (
        f"<img src=\"{html_escape(hero_image_url)}\" alt=\"{html_escape(listing_title)}\" "
        "style=\"display:block;width:100%;max-width:560px;height:auto;border:1px solid #e5ddd2;background:#f3f4f6;\" />"
        if hero_image_url
        else ""
    )
    description_html = (
        f"<p style=\"font-size:16px;line-height:1.55;color:#4b5563;margin:0 0 22px;\">{html_escape(description)}</p>"
        if description
        else ""
    )
    cta_html = (
        f"<a href=\"{html_escape(listing_url)}\" style=\"display:inline-block;background:#111;color:#fff;text-decoration:none;text-transform:uppercase;letter-spacing:2px;font-size:13px;font-weight:700;padding:14px 18px;\">View Listing</a>"
        if listing_url
        else ""
    )
    html_body = f"""<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f8f4ee;color:#111827;font-family:Arial,Helvetica,sans-serif;">
    <div style="max-width:640px;margin:0 auto;padding:28px 20px;">
      <div style="font-family:Georgia,'Times New Roman',serif;font-size:42px;letter-spacing:4px;color:#64141f;">JOUFT</div>
      <div style="font-size:13px;letter-spacing:5px;text-transform:uppercase;color:#7c7269;margin:4px 0 24px;">AI Luxury Exchange</div>
      <div style="background:#fff;border:1px solid #ded6cc;padding:24px;">
        <p style="margin:0 0 18px;font-size:16px;line-height:1.5;">Hi {html_escape(customer_name)},</p>
        <h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:32px;font-weight:400;color:#111827;">Your listing is live</h1>
        {hero_html}
        <h2 style="margin:22px 0 8px;font-size:24px;line-height:1.2;color:#111827;">{html_escape(listing_title)}</h2>
        <table role="presentation" style="width:100%;border-collapse:collapse;margin:10px 0 16px;">{detail_html}</table>
        {description_html}
        {cta_html}
        <p style="font-size:14px;line-height:1.5;color:#6b7280;margin:24px 0 0;">You can now receive trade offers from matched members.</p>
      </div>
    </div>
  </body>
</html>"""

    def _send_via_ses(recipient_email: str) -> str:
        from_email = str(notification_from_email or settings.ses_from_email or settings.smtp_from_email or "").strip()
        region = str(settings.ses_region or settings.aws_region or "us-east-1").strip()
        if not from_email:
            return "skipped_ses_not_configured"
        try:
            session = boto3.session.Session(
                aws_access_key_id=(settings.ses_access_key_id or None),
                aws_secret_access_key=(settings.ses_secret_access_key or None),
                aws_session_token=(settings.ses_session_token or None),
                region_name=region,
            )
            client = ses_client(session, settings.ses_endpoint_url or None)
            client.send_email(
                Source=from_email,
                Destination={"ToAddresses": [recipient_email]},
                Message={
                    "Subject": {"Data": subject, "Charset": "UTF-8"},
                    "Body": {
                        "Text": {"Data": text_body, "Charset": "UTF-8"},
                        "Html": {"Data": html_body, "Charset": "UTF-8"},
                    },
                },
            )
            return "sent_ses"
        except Exception as exc:
            error_code = None
            error_message = str(exc)
            response = getattr(exc, "response", None)
            if isinstance(response, dict):
                error = response.get("Error")
                if isinstance(error, dict):
                    error_code = error.get("Code")
                    error_message = str(error.get("Message") or error_message)
            log_json(
                "listing_published_email_ses_failed",
                listing_id=listing_id,
                owner_subject=owner_subject,
                recipient=recipient_email,
                from_email=from_email,
                error_code=error_code,
                error=error_message[:300],
            )
            return "failed_ses"

    def _send_via_smtp(recipient_email: str) -> str:
        host = str(settings.smtp_host or "").strip()
        from_email = str(notification_from_email or settings.smtp_from_email or settings.ses_from_email or "").strip()
        if not host or not from_email:
            return "skipped_smtp_not_configured"
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = from_email
        msg["To"] = recipient_email
        msg.set_content(text_body)
        msg.add_alternative(html_body, subtype="html")
        try:
            with smtplib.SMTP(host, int(settings.smtp_port), timeout=20) as smtp:
                if settings.smtp_use_tls:
                    smtp.starttls()
                if settings.smtp_username:
                    smtp.login(settings.smtp_username, settings.smtp_password or "")
                smtp.send_message(msg)
            return "sent_smtp"
        except Exception as exc:
            log_json(
                "listing_published_email_smtp_failed",
                listing_id=listing_id,
                owner_subject=owner_subject,
                recipient=recipient_email,
                from_email=from_email,
                error=type(exc).__name__,
            )
            return "failed_smtp"

    provider = str(settings.email_provider or "auto").strip().lower()
    if provider == "ses":
        result = _send_via_ses(recipient)
    elif provider == "smtp":
        result = _send_via_smtp(recipient)
    else:
        result = _send_via_ses(recipient)
        if result != "sent_ses":
            smtp_result = _send_via_smtp(recipient)
            result = smtp_result if smtp_result == "sent_smtp" else result
    log_json(
        "listing_published_email_attempt",
        listing_id=listing_id,
        owner_subject=owner_subject,
        email_status=result,
    )
    return result


def _send_tracking_update_email_if_configured(
    *,
    settings: Settings,
    to_email: str | None,
    customer_name: str | None,
    offer_id: str,
    tracking_number: str | None,
    carrier: str | None,
    service_level: str | None,
    status_label: str,
    status_details: str | None = None,
    tracking_eta: str | None = None,
) -> str:
    recipient = email_recipient(settings, to_email)
    if not recipient:
        return "skipped_no_recipient"

    subject = f"Shipping update: {status_label}"
    optional_lines: list[str] = []
    if status_details:
        optional_lines.append(f"Details: {status_details}")
    if tracking_eta:
        optional_lines.append(f"Estimated delivery: {tracking_eta}")
    optional_text = ("\n".join(optional_lines) + "\n") if optional_lines else ""
    text_body = (
        f"Hi {customer_name or 'there'},\n\n"
        f"Shipping status for offer {offer_id}: {status_label}.\n"
        f"Carrier: {carrier or 'USPS'}\n"
        f"Service: {service_level or 'Priority Mail'}\n"
        f"Tracking: {tracking_number or 'pending'}\n"
        f"{optional_text}"
    )
    notification_from_email = str(settings.notification_from_email or "").strip()

    def _send_via_ses(recipient_email: str) -> str:
        from_email = str(notification_from_email or settings.ses_from_email or settings.smtp_from_email or "").strip()
        template_name = str(settings.ses_template_shipping_tracking_update or "").strip()
        region = str(settings.ses_region or settings.aws_region or "us-east-1").strip()
        if not from_email:
            return "skipped_ses_not_configured"
        try:
            session = boto3.session.Session(
                aws_access_key_id=(settings.ses_access_key_id or None),
                aws_secret_access_key=(settings.ses_secret_access_key or None),
                aws_session_token=(settings.ses_session_token or None),
                region_name=region,
            )
            client = ses_client(session, settings.ses_endpoint_url or None)
            if template_name:
                client.send_templated_email(
                    Source=from_email,
                    Destination={"ToAddresses": [recipient_email]},
                    Template=template_name,
                    TemplateData=json.dumps({
                        "customer_name": str(customer_name or "there"),
                        "offer_id": str(offer_id or ""),
                        "tracking_number": str(tracking_number or ""),
                        "carrier": str(carrier or "USPS"),
                        "service_level": str(service_level or "Priority Mail"),
                        "status_label": status_label,
                        "status_details": str(status_details or ""),
                        "tracking_eta": str(tracking_eta or ""),
                    }),
                )
            else:
                client.send_email(
                    Source=from_email,
                    Destination={"ToAddresses": [recipient_email]},
                    Message={
                        "Subject": {"Data": subject, "Charset": "UTF-8"},
                        "Body": {"Text": {"Data": text_body, "Charset": "UTF-8"}},
                    },
                )
            return "sent_ses"
        except Exception as exc:
            from .notification_delivery import email_failure
            return email_failure(exc)

    def _send_via_smtp(recipient_email: str) -> str:
        host = str(settings.smtp_host or "").strip()
        from_email = str(notification_from_email or settings.smtp_from_email or settings.ses_from_email or "").strip()
        if not host or not from_email:
            return "skipped_smtp_not_configured"
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = from_email
        msg["To"] = recipient_email
        msg.set_content(text_body)
        try:
            with smtplib.SMTP(host, int(settings.smtp_port), timeout=20) as smtp:
                if settings.smtp_use_tls:
                    smtp.starttls()
                if settings.smtp_username:
                    smtp.login(settings.smtp_username, settings.smtp_password or "")
                smtp.send_message(msg)
            return "sent_smtp"
        except smtplib.SMTPResponseException:
            return "rejected_smtp"
        except Exception:
            return "unknown_smtp"

    provider = str(settings.email_provider or "auto").strip().lower()
    if provider == "ses":
        return _send_via_ses(recipient)
    if provider == "smtp":
        return _send_via_smtp(recipient)
    ses_result = _send_via_ses(recipient)
    if ses_result == "sent_ses":
        return ses_result
    if ses_result.startswith("unknown"):
        return ses_result
    smtp_result = _send_via_smtp(recipient)
    if smtp_result == "sent_smtp":
        return smtp_result
    if ses_result.startswith(("failed", "rejected", "unknown")):
        return ses_result
    if smtp_result.startswith(("failed", "rejected", "unknown")):
        return smtp_result
    return "skipped_not_configured"


def _refresh_shipment_tracking_status(*, db: Database, settings: Settings, shipment: dict, notify: bool = True) -> dict:
    if str(shipment.get('status') or '').lower() in {'delivered', 'cancelled'}:
        return shipment
    snapshot = _shippo_tracking_snapshot(settings=settings, carrier=shipment.get('carrier'), tracking_number=shipment.get('tracking_number'))
    if not snapshot:
        return shipment
    from .notification_delivery import transition, drain
    key = transition(db, str(shipment['shipment_id']), snapshot, notify=notify)
    if key:
        drain(db, settings, only_event=key)
    return db.get_trade_shipment_by_id(shipment['shipment_id']) or shipment


CONTIGUOUS_SHIPPING_STATES = frozenset("AL AZ AR CA CO CT DE FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split())


def _require_standard_shipping_region(*addresses):
    for address in addresses:
        if str(address.get('country') or 'US').upper().strip() != 'US' or str(address.get('state') or '').upper().strip() not in CONTIGUOUS_SHIPPING_STATES:
            raise HTTPException(400, 'Shipping is supported only within the contiguous 48 US states and Washington, DC. Alaska, Hawaii, territories and military addresses are not supported.')


def _shipping_delivery_estimate(rate):
    # Carrier duration is not a guaranteed date; actual handoff may occur after label purchase.
    try:
        days = int(rate.get('estimated_days'))
    except (ValueError, TypeError):
        return {'estimated_arrival_date': None, 'delivery_estimate': 'Delivery estimate unavailable from carrier.'}
    if days < 1 or days > 60:
        return {'estimated_arrival_date': None, 'delivery_estimate': 'Delivery estimate unavailable from carrier.'}
    arrival = datetime.now(timezone.utc).date()
    remaining = days
    while remaining:
        arrival += timedelta(days=1)
        if arrival.weekday() < 5:
            remaining -= 1
    return {'estimated_arrival_date': arrival.isoformat(), 'delivery_estimate': f'Estimated arrival {arrival.isoformat()} if handed to the carrier today. Carrier estimate: {days} business days; holidays, cutoff times and later drop-off may delay arrival. Not guaranteed.'}


def _shippo_quote_rate(
    *,
    settings: Settings,
    from_addr: dict[str, str | None],
    to_addr: dict[str, str | None],
    parcel_weight_oz: float | None = None,
    parcel_dimensions: dict | None = None,
) -> dict[str, str]:
    key = (settings.shippo_api_key or "").strip()
    if not key:
        return {"status": "awaiting_shippo_config", "carrier": "USPS", "service_level": "Priority Mail", "debug": "SHIPPO_API_KEY is not configured"}
    if not _address_complete(from_addr) or not _address_complete(to_addr):
        return {"status": "awaiting_address", "carrier": "USPS", "service_level": "Priority Mail", "debug": "from/to shipping address is incomplete"}
    if not _contact_complete(from_addr) or not _contact_complete(to_addr):
        return {"status": "awaiting_contact", "carrier": "USPS", "service_level": "Priority Mail", "debug": "from/to contact info (email + phone) is incomplete"}

    _require_standard_shipping_region(from_addr, to_addr)
    base = settings.shippo_api_base_url.rstrip("/")
    headers = {"Authorization": f"ShippoToken {key}", "Content-Type": "application/json"}
    from .shipping_estimates import validate_parcel
    try:
        parcel = validate_parcel(parcel_weight_oz, parcel_dimensions or {})
    except ValueError as error:
        raise HTTPException(400, str(error)) from error
    package_weight_oz = parcel['weight_oz']
    shipment_payload = {
        "address_from": {
            "name": from_addr.get("name"),
            "street1": from_addr.get("line1"),
            "street2": from_addr.get("line2") or "",
            "city": from_addr.get("city"),
            "state": from_addr.get("state"),
            "zip": from_addr.get("postal"),
            "country": from_addr.get("country") or "US",
            "email": from_addr.get("email"),
            "phone": from_addr.get("phone"),
        },
        "address_to": {
            "name": to_addr.get("name"),
            "street1": to_addr.get("line1"),
            "street2": to_addr.get("line2") or "",
            "city": to_addr.get("city"),
            "state": to_addr.get("state"),
            "zip": to_addr.get("postal"),
            "country": to_addr.get("country") or "US",
            "email": to_addr.get("email"),
            "phone": to_addr.get("phone"),
        },
        "parcels": [{
            **{axis: str(parcel[axis]) for axis in ("length", "width", "height")}, "distance_unit": "in",
            "weight": str(package_weight_oz), "mass_unit": "oz",
        }],
        "async": False,
    }
    try:
        with httpx.Client(timeout=20.0) as client:
            ship = client.post(f"{base}/shipments/", json=shipment_payload, headers=headers)
            if ship.status_code >= 400:
                try:
                    error_response = ship.json()
                except (ValueError, TypeError):
                    error_response = {'http_status': ship.status_code}
                return {"status": "shippo_shipment_error", "carrier": "USPS", "service_level": "Priority Mail", "_rates_response": error_response, "debug": f"shipment_http_{ship.status_code}"}
            response_body = ship.json()
            rates = response_body.get("rates") or []
            if not isinstance(rates, list) or not rates:
                return {"status": "shippo_no_rates", "carrier": "USPS", "service_level": "Priority Mail", "debug": f"shipment_has_no_rates: {ship.text[:500]}", "_rates_response": response_body}
            rates_sorted = sorted(rates, key=lambda r: float(r.get("amount") or 1e9))
            chosen = next((r for r in rates_sorted if str(r.get("provider") or "").lower() == "usps"), rates_sorted[0])
            rate_id = str(chosen.get("object_id") or "").strip()
            return {
                "status": "quoted",
                **_shipping_delivery_estimate(chosen),
                "_rates_response": response_body,
                "carrier": str(chosen.get("provider") or "USPS"),
                "service_level": str((chosen.get("servicelevel") or {}).get("name") if isinstance(chosen.get("servicelevel"), dict) else (chosen.get("servicelevel") or "Priority Mail")),
                "amount": str(chosen.get("amount") or ""),
                "currency": str(chosen.get("currency") or "USD"),
                "rate_id": rate_id,
                "parcel_weight_oz": str(package_weight_oz),
            }
    except Exception:
        return {"status": "shippo_unavailable", "carrier": "USPS", "service_level": "Priority Mail", "debug": "exception while calling Shippo API"}


def _apply_customer_shipping_price(*, settings: Settings, quote: dict[str, str]) -> dict[str, str]:
    if quote.get('status') != 'quoted':
        return quote
    from .shipping_pricing import customer_shipping_price
    return {**quote, 'amount': customer_shipping_price(quote.get('amount'), quote.get('currency')), 'currency': 'USD'}


def _shippo_buy_label_from_rate(*, settings: Settings, rate_id: str, metadata: str = "") -> dict[str, str]:
    key = (settings.shippo_api_key or "").strip()
    if not key:
        return {"status": "awaiting_shippo_config", "carrier": "USPS", "service_level": "Priority Mail", "debug": "SHIPPO_API_KEY is not configured"}
    if not rate_id:
        return {"status": "shippo_no_rate_id", "carrier": "USPS", "service_level": "Priority Mail", "debug": "rate_id is required"}
    base = settings.shippo_api_base_url.rstrip("/")
    headers = {"Authorization": f"ShippoToken {key}", "Content-Type": "application/json"}
    try:
        with httpx.Client(timeout=20.0) as client:
            txn = client.post(f"{base}/transactions/", json={"rate": rate_id, "label_file_type": "PDF", "async": False, "metadata": metadata}, headers=headers)
            if txn.status_code >= 400:
                return {"status": "shippo_transaction_error", "carrier": "USPS", "service_level": "Priority Mail", "debug": f"transaction_http_{txn.status_code}: {txn.text[:500]}"}
            tx = txn.json()
            tx_label_url = str(tx.get("label_url") or tx.get("label_url_pdf") or tx.get("label_file") or tx.get("label_file_url") or "").strip()
            tx_status = str(tx.get("status") or "").strip().upper()
            return {
                "status": ("label_created" if tx_label_url and tx_status == "SUCCESS" else "awaiting_label_url"),
                "carrier": str(tx.get("carrier") or "USPS"),
                "service_level": str((tx.get("servicelevel") or {}).get("name") if isinstance(tx.get("servicelevel"), dict) else (tx.get("servicelevel") or "Priority Mail")),
                "tracking_number": str(tx.get("tracking_number") or ""),
                "label_url": tx_label_url,
                "transaction_id": str(tx.get("object_id") or ""),
                "debug": f"tx_status={tx_status or 'UNKNOWN'}; has_label_url={'yes' if tx_label_url else 'no'}",
            }
    except Exception:
        return {"status": "shippo_unavailable", "carrier": "USPS", "service_level": "Priority Mail", "debug": "exception while creating transaction"}


def _send_label_email_if_configured(
    *,
    settings: Settings,
    to_email: str | None,
    customer_name: str | None,
    offer_id: str,
    label_url: str,
    tracking_number: str | None = None,
    carrier: str | None = None,
    service_level: str | None = None,
) -> str:
    notification_from_email = str(settings.notification_from_email or "").strip()

    def _send_via_ses(recipient: str) -> str:
        from_email = str(notification_from_email or settings.ses_from_email or settings.smtp_from_email or "").strip()
        template_name = str(settings.ses_template_shipping_label or "").strip()
        region = str(settings.ses_region or settings.aws_region or "us-east-1").strip()
        if not from_email:
            return "skipped_ses_not_configured"
        try:
            session = boto3.session.Session(
                aws_access_key_id=(settings.ses_access_key_id or None),
                aws_secret_access_key=(settings.ses_secret_access_key or None),
                aws_session_token=(settings.ses_session_token or None),
                region_name=region,
            )
            client = ses_client(session, settings.ses_endpoint_url or None)
            if template_name:
                template_data = {
                    "customer_name": str(customer_name or "there"),
                    "offer_id": str(offer_id or ""),
                    "label_url": str(label_url or ""),
                    "tracking_number": str(tracking_number or ""),
                    "carrier": str(carrier or "USPS"),
                    "service_level": str(service_level or "Priority Mail"),
                }
                client.send_templated_email(
                    Source=from_email,
                    Destination={"ToAddresses": [recipient]},
                    Template=template_name,
                    TemplateData=json.dumps(template_data),
                )
            else:
                client.send_email(
                    Source=from_email,
                    Destination={"ToAddresses": [recipient]},
                    Message={
                        "Subject": {"Data": f"Your ValueAI shipping label for offer {offer_id}", "Charset": "UTF-8"},
                        "Body": {
                            "Text": {
                                "Data": (
                                    "Your shipping label is ready. Please ship your item within 5 business days (Monday–Friday).\n\n"
                                    f"Offer: {offer_id}\n"
                                    f"Label URL: {label_url}\n"
                                ),
                                "Charset": "UTF-8",
                            }
                        },
                    },
                )
            return "sent_ses"
        except Exception as exc:
            from .notification_delivery import email_failure
            return email_failure(exc)

    def _send_via_smtp(recipient: str) -> str:
        host = str(settings.smtp_host or "").strip()
        from_email = str(notification_from_email or settings.smtp_from_email or settings.ses_from_email or "").strip()
        if not host or not from_email:
            return "skipped_smtp_not_configured"
        msg = EmailMessage()
        msg["Subject"] = f"Your ValueAI shipping label for offer {offer_id}"
        msg["From"] = from_email
        msg["To"] = recipient
        msg.set_content(f"Your shipping label is ready. Please ship your item within 5 business days (Monday–Friday).\n\nOffer: {offer_id}\nLabel URL: {label_url}\n")
        try:
            with smtplib.SMTP(host, int(settings.smtp_port), timeout=20) as smtp:
                if settings.smtp_use_tls:
                    smtp.starttls()
                if settings.smtp_username:
                    smtp.login(settings.smtp_username, settings.smtp_password or "")
                smtp.send_message(msg)
            return "sent_smtp"
        except smtplib.SMTPResponseException:
            return "rejected_smtp"
        except Exception:
            return "unknown_smtp"

    recipient = email_recipient(settings, to_email)
    if not recipient:
        return "skipped_no_recipient"
    provider = str(settings.email_provider or "auto").strip().lower()

    if provider == "ses":
        return _send_via_ses(recipient)
    if provider == "smtp":
        return _send_via_smtp(recipient)

    ses_result = _send_via_ses(recipient)
    if ses_result == "sent_ses":
        return ses_result
    if ses_result.startswith("unknown"):
        return ses_result
    smtp_result = _send_via_smtp(recipient)
    if smtp_result == "sent_smtp":
        return smtp_result
    if ses_result.startswith(("failed", "rejected", "unknown")):
        return ses_result
    if smtp_result.startswith(("failed", "rejected", "unknown")):
        return smtp_result
    return "skipped_not_configured"


def _send_shipping_reminder_email_if_configured(
    *,
    settings: Settings,
    to_email: str | None,
    customer_name: str | None,
    offer_id: str,
    label_url: str,
    tracking_number: str | None = None,
    carrier: str | None = None,
    service_level: str | None = None,
    reminder_count: int = 0,
) -> str:
    notification_from_email = str(settings.notification_from_email or "").strip()

    def _send_via_ses(recipient: str) -> str:
        from_email = str(notification_from_email or settings.ses_from_email or settings.smtp_from_email or "").strip()
        template_name = str(settings.ses_template_shipping_reminder or "").strip()
        region = str(settings.ses_region or "us-east-1").strip()
        if not from_email:
            return "skipped_ses_not_configured"
        try:
            session = boto3.session.Session(
                aws_access_key_id=(settings.ses_access_key_id or None),
                aws_secret_access_key=(settings.ses_secret_access_key or None),
                aws_session_token=(settings.ses_session_token or None),
                region_name=region,
            )
            client = ses_client(session, settings.ses_endpoint_url or None)
            if template_name:
                template_data = {
                    "customer_name": str(customer_name or "there"),
                    "offer_id": str(offer_id or ""),
                    "label_url": str(label_url or ""),
                    "tracking_number": str(tracking_number or ""),
                    "carrier": str(carrier or "USPS"),
                    "service_level": str(service_level or "Priority Mail"),
                    "reminder_count": str(reminder_count),
                }
                client.send_templated_email(
                    Source=from_email,
                    Destination={"ToAddresses": [recipient]},
                    Template=template_name,
                    TemplateData=json.dumps(template_data),
                )
            else:
                client.send_email(
                    Source=from_email,
                    Destination={"ToAddresses": [recipient]},
                    Message={
                        "Subject": {"Data": f"Reminder: ship your item for offer {offer_id}", "Charset": "UTF-8"},
                        "Body": {
                            "Text": {
                                "Data": (
                                    "This is a reminder to ship your item for an accepted trade.\n\n"
                                    f"Offer: {offer_id}\n"
                                    f"Carrier: {carrier or 'USPS'}\n"
                                    f"Service: {service_level or 'Priority Mail'}\n"
                                    f"Tracking: {tracking_number or 'pending'}\n"
                                    f"Label URL: {label_url}\n"
                                ),
                                "Charset": "UTF-8",
                            }
                        },
                    },
                )
            return "sent_ses"
        except Exception as exc:
            from .notification_delivery import email_failure
            return email_failure(exc)

    def _send_via_smtp(recipient: str) -> str:
        host = str(settings.smtp_host or "").strip()
        from_email = str(notification_from_email or settings.smtp_from_email or settings.ses_from_email or "").strip()
        if not host or not from_email:
            return "skipped_smtp_not_configured"
        msg = EmailMessage()
        msg["Subject"] = f"Reminder: ship your item for offer {offer_id}"
        msg["From"] = from_email
        msg["To"] = recipient
        msg.set_content(
            "This is a reminder to ship your item for an accepted trade.\n\n"
            f"Offer: {offer_id}\n"
            f"Carrier: {carrier or 'USPS'}\n"
            f"Service: {service_level or 'Priority Mail'}\n"
            f"Tracking: {tracking_number or 'pending'}\n"
            f"Label URL: {label_url}\n"
        )
        try:
            with smtplib.SMTP(host, int(settings.smtp_port), timeout=20) as smtp:
                if settings.smtp_use_tls:
                    smtp.starttls()
                if settings.smtp_username:
                    smtp.login(settings.smtp_username, settings.smtp_password or "")
                smtp.send_message(msg)
            return "sent_smtp"
        except smtplib.SMTPResponseException:
            return "rejected_smtp"
        except Exception:
            return "unknown_smtp"

    recipient = email_recipient(settings, to_email)
    if not recipient:
        return "skipped_no_recipient"
    provider = str(settings.email_provider or "auto").strip().lower()
    if provider == "ses":
        return _send_via_ses(recipient)
    if provider == "smtp":
        return _send_via_smtp(recipient)
    ses_result = _send_via_ses(recipient)
    if ses_result == "sent_ses":
        return ses_result
    if ses_result.startswith("unknown"):
        return ses_result
    smtp_result = _send_via_smtp(recipient)
    if smtp_result == "sent_smtp":
        return smtp_result
    if ses_result.startswith(("failed", "rejected", "unknown")):
        return ses_result
    if smtp_result.startswith(("failed", "rejected", "unknown")):
        return smtp_result
    return "skipped_not_configured"


def _process_shipping_reminders_once(*, settings: Settings) -> None:
    if not settings.shipping_reminder_enabled:
        return
    from .notification_delivery import drain, queue_reminder
    db = Database(settings.database_url)
    try:
        # Session/advisory lock prevents parallel replicas from scanning the same
        # work. Durable delivery claims also protect API/worker races and crashes.
        with db.analysis_execution_lock('shipping-tracking-poll') as acquired:
            if not acquired:
                return
            drain(db, settings)
            for shipment in db.list_shipments_pending_reminder():
                try:
                    current = _refresh_shipment_tracking_status(db=db, settings=settings, shipment=shipment) if settings.shipping_reminder_auto_track else shipment
                    key = queue_reminder(db, current['shipment_id'], settings.shipping_reminder_interval_hours)
                    if key:
                        drain(db, settings, only_event=key)
                except Exception as exc:
                    log_json('shipping_reminder_error', shipment_id=shipment['shipment_id'], error_type=type(exc).__name__)
            drain(db, settings)
    finally:
        db.close()


async def _shipping_reminder_worker() -> None:
    settings = get_settings()
    poll_seconds = max(60, int(settings.shipping_reminder_poll_seconds))
    while True:
        try:
            await asyncio.to_thread(_process_shipping_reminders_once, settings=settings)
        except Exception as exc:
            log_json("shipping_reminder_worker_error", error=str(exc))
        await asyncio.sleep(poll_seconds)


@app.on_event("startup")
async def _start_shipping_reminder_worker() -> None:
    settings = get_settings()
    await asyncio.to_thread(get_db)  # Read-only readiness check; migrations run before rollout.
    if not settings.shipping_reminder_enabled:
        return
    app.state.shipping_reminder_task = asyncio.create_task(_shipping_reminder_worker())


@app.on_event("shutdown")
async def _stop_shipping_reminder_worker() -> None:
    task = getattr(app.state, "shipping_reminder_task", None)
    if task:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
        except Exception:
            pass


def _auto_create_labels_for_accepted_offer_and_notify(*, db: Database, offer: dict, settings: Settings) -> None:
    offer_id = str(offer.get("offer_id") or "")
    if not offer_id:
        return
    from_subject = str(offer.get("from_subject") or "")
    to_subject = str(offer.get("to_subject") or "")
    if not from_subject or not to_subject:
        return

    preexisting_label_urls: dict[tuple[str, str], str] = {}
    for shipment in db.list_shipments_for_offer(offer_id):
        leg = (str(shipment.get("from_subject") or ""), str(shipment.get("to_subject") or ""))
        preexisting_label_urls[leg] = str(shipment.get("label_url") or "").strip()

    for subject in (from_subject, to_subject):
        created_or_updated = _create_or_refresh_trade_shipment_for_subject(
            db=db,
            offer=offer,
            subject=subject,
            settings=settings,
        )
        if not created_or_updated:
            continue
        label_url = str(created_or_updated.get("label_url") or "").strip()
        if not label_url:
            continue
        leg = (
            str(created_or_updated.get("from_subject") or ""),
            str(created_or_updated.get("to_subject") or ""),
        )
        if preexisting_label_urls.get(leg, "") == label_url:
            continue

        from .notification_delivery import queue_label, drain
        drain(db, settings, only_event=queue_label(db, created_or_updated))
        preexisting_label_urls[leg] = label_url


def _shippo_buy_label(
    *,
    settings: Settings,
    from_addr: dict[str, str | None],
    to_addr: dict[str, str | None],
    parcel_weight_oz: float | None = None,
) -> dict[str, str]:
    key = (settings.shippo_api_key or "").strip()
    if not key:
        return {
            "status": "awaiting_shippo_config",
            "carrier": "USPS",
            "service_level": "Priority Mail",
            "debug": "SHIPPO_API_KEY is not configured",
        }
    if not _address_complete(from_addr) or not _address_complete(to_addr):
        return {
            "status": "awaiting_address",
            "carrier": "USPS",
            "service_level": "Priority Mail",
            "debug": "from/to shipping address is incomplete",
        }
    if not _contact_complete(from_addr) or not _contact_complete(to_addr):
        return {
            "status": "awaiting_contact",
            "carrier": "USPS",
            "service_level": "Priority Mail",
            "debug": "from/to contact info (email + phone) is incomplete",
        }
    base = settings.shippo_api_base_url.rstrip("/")
    headers = {
        "Authorization": f"ShippoToken {key}",
        "Content-Type": "application/json",
    }
    package_weight_oz = float(parcel_weight_oz or settings.shippo_parcel_weight_oz)
    shipment_payload = {
        "address_from": {
            "name": from_addr.get("name"),
            "street1": from_addr.get("line1"),
            "street2": from_addr.get("line2") or "",
            "city": from_addr.get("city"),
            "state": from_addr.get("state"),
            "zip": from_addr.get("postal"),
            "country": from_addr.get("country") or "US",
            "email": from_addr.get("email"),
            "phone": from_addr.get("phone"),
        },
        "address_to": {
            "name": to_addr.get("name"),
            "street1": to_addr.get("line1"),
            "street2": to_addr.get("line2") or "",
            "city": to_addr.get("city"),
            "state": to_addr.get("state"),
            "zip": to_addr.get("postal"),
            "country": to_addr.get("country") or "US",
            "email": to_addr.get("email"),
            "phone": to_addr.get("phone"),
        },
        "parcels": [
            {
                "length": "12",
                "width": "10",
                "height": "6",
                "distance_unit": "in",
                "weight": str(package_weight_oz),
                "mass_unit": "oz",
            }
        ],
        "async": False,
    }
    try:
        with httpx.Client(timeout=20.0) as client:
            ship = client.post(f"{base}/shipments/", json=shipment_payload, headers=headers)
            if ship.status_code >= 400:
                return {
                    "status": "shippo_shipment_error",
                    "carrier": "USPS",
                    "service_level": "Priority Mail",
                    "debug": f"shipment_http_{ship.status_code}: {ship.text[:500]}",
                }
            rates = ship.json().get("rates") or []
            if not isinstance(rates, list) or not rates:
                return {
                    "status": "shippo_no_rates",
                    "carrier": "USPS",
                    "service_level": "Priority Mail",
                    "debug": f"shipment_has_no_rates: {ship.text[:500]}",
                }
            rates_sorted = sorted(rates, key=lambda r: float(r.get("amount") or 1e9))
            chosen = next((r for r in rates_sorted if str(r.get("provider") or "").lower() == "usps"), rates_sorted[0])
            rate_id = str(chosen.get("object_id") or "")
            if not rate_id:
                return {
                    "status": "shippo_no_rate_id",
                    "carrier": "USPS",
                    "service_level": "Priority Mail",
                    "debug": f"selected_rate_has_no_object_id: {json.dumps(chosen)[:500]}",
                }
            txn = client.post(
                f"{base}/transactions/",
                json={"rate": rate_id, "label_file_type": "PDF", "async": False, "metadata": metadata},
                headers=headers,
            )
            if txn.status_code >= 400:
                return {
                    "status": "shippo_transaction_error",
                    "carrier": "USPS",
                    "service_level": str(chosen.get("servicelevel") or "Priority Mail"),
                    "debug": f"transaction_http_{txn.status_code}: {txn.text[:500]}",
                }
            tx = txn.json()
            tx_label_url = (
                tx.get("label_url")
                or tx.get("label_url_pdf")
                or tx.get("label_file")
                or tx.get("label_file_url")
                or ""
            )
            tx_label_url = str(tx_label_url or "").strip()
            tx_status = str(tx.get("status") or "").strip().upper()
            status = "label_created" if tx_label_url and tx_status == "SUCCESS" else "awaiting_label_url"
            return {
                "status": status,
                "carrier": str(chosen.get("provider") or "USPS"),
                "service_level": str((chosen.get("servicelevel") or {}).get("name") if isinstance(chosen.get("servicelevel"), dict) else (chosen.get("servicelevel") or "Priority Mail")),
                "amount": str(chosen.get("amount") or ""),
                "currency": str(chosen.get("currency") or "USD"),
                "tracking_number": str(tx.get("tracking_number") or ""),
                "label_url": tx_label_url,
                "transaction_id": str(tx.get("object_id") or ""),
                "debug": f"tx_status={tx_status or 'UNKNOWN'}; has_label_url={'yes' if tx_label_url else 'no'}; tx_obj={json.dumps(tx)[:700]}",
            }
    except Exception:
        return {
            "status": "shippo_unavailable",
            "carrier": "USPS",
            "service_level": "Priority Mail",
            "debug": "exception while calling Shippo API",
        }


def _create_trade_shipments_if_missing(*, db: Database, offer: dict, settings: Settings | None = None) -> list[dict]:
    settings = settings or get_settings()
    offer_id = str(offer.get("offer_id") or "")
    if not offer_id:
        return []
    existing = db.list_shipments_for_offer(offer_id)
    if existing:
        if settings:
            refreshed: list[dict] = []
            for s in existing:
                s = _hydrate_shipment_party_fields(db, s)
                if str(s.get("status") or "").lower() == "label_created" and (s.get("label_url") or "").strip():
                    refreshed.append(s)
                    continue
                result = _shippo_buy_label(
                    settings=settings,
                    from_addr={
                        "name": s.get("from_name"),
                        "line1": s.get("from_address_line1"),
                        "line2": s.get("from_address_line2"),
                        "city": s.get("from_city"),
                        "state": s.get("from_state"),
                        "postal": s.get("from_postal_code"),
                        "country": s.get("from_country") or "US",
                        "email": settings.shippo_default_contact_email,
                        "phone": settings.shippo_default_contact_phone,
                    },
                    to_addr={
                        "name": s.get("to_name"),
                        "line1": s.get("to_address_line1"),
                        "line2": s.get("to_address_line2"),
                        "city": s.get("to_city"),
                        "state": s.get("to_state"),
                        "postal": s.get("to_postal_code"),
                        "country": s.get("to_country") or "US",
                        "email": settings.shippo_default_contact_email,
                        "phone": settings.shippo_default_contact_phone,
                    },
                )
                updated = db.update_trade_shipment_label(
                    shipment_id=str(s.get("shipment_id") or ""),
                    carrier=result.get("carrier"),
                    service_level=result.get("service_level"),
                    shipping_cost_amount=result.get("amount"),
                    shipping_cost_currency=result.get("currency"),
                    tracking_number=result.get("tracking_number") or None,
                    label_url=result.get("label_url") or None,
                    status=result.get("status"),
                ) or s
                updated = dict(updated)
                updated["label_debug"] = result.get("debug")
                refreshed.append(updated)
            return refreshed
        return existing
    offered_ids = [x for x in (offer.get("offered_listing_ids") or []) if isinstance(x, str) and x.strip()]
    if not offered_ids and isinstance(offer.get("offered_listing_id"), str):
        offered_ids = [offer["offered_listing_id"]]
    selected_offered_id = str(offer.get("selected_offered_listing_id") or "").strip()
    if selected_offered_id in offered_ids:
        offered_ids = [selected_offered_id]
    if not offered_ids:
        return []
    from_subject = str(offer.get("from_subject") or "")
    to_subject = str(offer.get("to_subject") or "")
    target_listing_id = str(offer.get("target_listing_id") or "")
    sender_profile = _subject_shipping_snapshot(db, from_subject, settings)
    receiver_profile = _subject_shipping_snapshot(db, to_subject, settings)

    created: list[dict] = []
    for offered_id in offered_ids:
        offered_listing = db.get_listing_by_id(offered_id)
        label_result_offer = _shippo_buy_label(
            settings=settings,
            from_addr=sender_profile,
            to_addr=receiver_profile,
            parcel_weight_oz=_estimated_shipping_weight_oz_from_listing(offered_listing, settings),
        )
        tracking_offer = label_result_offer.get("tracking_number") or f"TRD{uuid.uuid4().hex[:12].upper()}"
        shipment_id_offer = str(uuid.uuid4())
        label_url_offer = label_result_offer.get("label_url") or None
        created_offer = db.insert_trade_shipment(
            shipment_id=shipment_id_offer,
            offer_id=offer_id,
            from_subject=from_subject,
            to_subject=to_subject,
            from_listing_id=offered_id,
            to_listing_id=target_listing_id,
            from_name=sender_profile["name"],
            from_address_line1=sender_profile["line1"],
            from_address_line2=sender_profile["line2"],
            from_city=sender_profile["city"],
            from_state=sender_profile["state"],
            from_postal_code=sender_profile["postal"],
            from_country=sender_profile["country"],
            to_name=receiver_profile["name"],
            to_address_line1=receiver_profile["line1"],
            to_address_line2=receiver_profile["line2"],
            to_city=receiver_profile["city"],
            to_state=receiver_profile["state"],
            to_postal_code=receiver_profile["postal"],
            to_country=receiver_profile["country"],
            carrier=label_result_offer.get("carrier") or "USPS",
            service_level=label_result_offer.get("service_level") or "Priority Mail",
            shipping_cost_amount=label_result_offer.get("amount") or None,
            shipping_cost_currency=label_result_offer.get("currency") or None,
            tracking_number=tracking_offer,
            label_url=label_url_offer or "",
            status=label_result_offer.get("status") or "label_created",
        )
        created_offer["label_debug"] = label_result_offer.get("debug")
        created.append(created_offer)
    target_listing = db.get_listing_by_id(target_listing_id)
    label_result_return = _shippo_buy_label(
        settings=settings,
        from_addr=receiver_profile,
        to_addr=sender_profile,
        parcel_weight_oz=_estimated_shipping_weight_oz_from_listing(target_listing, settings),
    )
    tracking_return = label_result_return.get("tracking_number") or f"TRD{uuid.uuid4().hex[:12].upper()}"
    shipment_id_return = str(uuid.uuid4())
    label_url_return = label_result_return.get("label_url") or None
    created_return = db.insert_trade_shipment(
        shipment_id=shipment_id_return,
        offer_id=offer_id,
        from_subject=to_subject,
        to_subject=from_subject,
        from_listing_id=target_listing_id,
        to_listing_id=offered_ids[0],
        from_name=receiver_profile["name"],
        from_address_line1=receiver_profile["line1"],
        from_address_line2=receiver_profile["line2"],
        from_city=receiver_profile["city"],
        from_state=receiver_profile["state"],
        from_postal_code=receiver_profile["postal"],
        from_country=receiver_profile["country"],
        to_name=sender_profile["name"],
        to_address_line1=sender_profile["line1"],
        to_address_line2=sender_profile["line2"],
        to_city=sender_profile["city"],
        to_state=sender_profile["state"],
        to_postal_code=sender_profile["postal"],
        to_country=sender_profile["country"],
        carrier=label_result_return.get("carrier") or "USPS",
        service_level=label_result_return.get("service_level") or "Priority Mail",
        shipping_cost_amount=label_result_return.get("amount") or None,
        shipping_cost_currency=label_result_return.get("currency") or None,
        tracking_number=tracking_return,
        label_url=label_url_return or "",
        status=label_result_return.get("status") or "label_created",
    )
    created_return["label_debug"] = label_result_return.get("debug")
    created.append(created_return)
    return created


def _create_or_refresh_trade_shipment_for_subject(
    *,
    db: Database,
    offer: dict,
    subject: str,
    settings: Settings,
    rate_id: str | None = None,
    payment_method_id: str | None = None,
) -> dict | None:
    offer_id = str(offer.get("offer_id") or "")
    if not offer_id:
        return None
    if subject not in {str(offer.get("from_subject") or ""), str(offer.get("to_subject") or "")}:
        return None
    from_subject, to_subject, from_listing_id, to_listing_id = _outbound_leg_for_subject(offer, subject)
    sender_profile = _subject_shipping_snapshot(db, from_subject, settings)
    receiver_profile = _receive_address_snapshot_from_offer(offer=offer, subject=to_subject, db=db, settings=settings)
    receiver_profile["email"] = _subject_shipping_snapshot(db, to_subject, settings).get("email")
    receiver_profile["phone"] = _subject_shipping_snapshot(db, to_subject, settings).get("phone")
    outbound_listing = db.get_listing_by_id(from_listing_id)

    existing_shipments = db.list_shipments_for_offer(offer_id)
    existing_leg = next(
        (
            s for s in existing_shipments
            if str(s.get("from_subject") or "") == from_subject and str(s.get("to_subject") or "") == to_subject
        ),
        None,
    )
    if existing_leg and str(existing_leg.get("label_url") or "").strip():
        purchase = db.fetchone(f'SELECT result_json FROM shipping_label_purchases WHERE offer_id={db.param} AND owner_subject={db.param}', (offer_id, subject))
        db.commit()
        if purchase and json.loads(purchase[0]).get('refund'):
            raise HTTPException(409, 'A refund has been requested for this label. Contact support before using it.')
        return _hydrate_shipment_party_fields(db, existing_leg)
    if existing_leg:
        existing_leg = _hydrate_shipment_party_fields(db, existing_leg)
        sender_contact = _subject_shipping_snapshot(db, from_subject, settings)
        receiver_contact = _subject_shipping_snapshot(db, to_subject, settings)
        if not _address_complete(sender_profile):
            sender_profile = _shipment_address_snapshot(existing_leg, "from")
        if not _address_complete(receiver_profile):
            receiver_profile = _shipment_address_snapshot(existing_leg, "to")
        sender_profile["email"] = sender_profile.get("email") or sender_contact.get("email")
        sender_profile["phone"] = sender_profile.get("phone") or sender_contact.get("phone")
        receiver_profile["email"] = receiver_profile.get("email") or receiver_contact.get("email")
        receiver_profile["phone"] = receiver_profile.get("phone") or receiver_contact.get("phone")

    _require_standard_shipping_region(sender_profile, receiver_profile)
    from .label_purchases import purchase_once, require_quote
    # A completed durable purchase may be replayed to recover a failed shipment save.
    purchase = db.fetchone(f'SELECT status,rate_id FROM shipping_label_purchases WHERE offer_id={db.param} AND owner_subject={db.param}', (offer_id, subject))
    db.commit()
    quoted = {}
    if not purchase:
        from .shipping_payments import selected_card
        selected_card(db, settings, subject, payment_method_id)
        snapshot = _shipping_confirmation_snapshot(sender_profile, receiver_profile,
            _estimated_shipping_weight_oz_from_listing(outbound_listing, settings),
            _estimated_shipping_dimensions_from_listing(outbound_listing))
        quoted = require_quote(db, offer_id=offer_id, subject=subject, rate_id=rate_id, snapshot=snapshot)
    if purchase:
        original_quote = db.fetchone(f'SELECT snapshot_json FROM shipping_label_quotes WHERE rate_id={db.param} AND offer_id={db.param} AND owner_subject={db.param}', (purchase[1], offer_id, subject))
        db.commit()
        quoted = json.loads(original_quote[0]) if original_quote else {}

    def buy(metadata):
        result = _shippo_buy_label_from_rate(settings=settings, rate_id=str(purchase[1] if purchase else rate_id or ''), metadata=metadata)
        return {**result, 'confirmed_parcel': quoted.get('parcel'), 'confirmed_addresses': {key: quoted.get(key) for key in ('from', 'to')}, 'purchased_at': datetime.now(timezone.utc).isoformat(), 'amount': quoted.get('provider_amount'), 'currency': quoted.get('provider_currency')}
    from .shippo_purchase_recovery import recover
    from .shipping_payments import paid_label, capture_payment
    def paid_buy(metadata):
        return paid_label(db, settings, metadata, subject, payment_method_id, buy, customer_quote=quoted)
    def reconcile_paid(metadata, previous):
        if previous.get('payment') and not previous.get('provider_started'):
            return paid_label(db, settings, metadata, subject, payment_method_id, buy, previous, customer_quote=quoted)
        recovered = recover(settings, metadata, previous)
        if recovered and recovered.get('status') == 'label_created':
            return capture_payment(db, settings, metadata.removeprefix('jouft:'), recovered)
        return recovered
    label_result = purchase_once(db, offer_id=offer_id, subject=subject, rate_id=str(rate_id or ''), buy=paid_buy,
        reconcile=reconcile_paid)
    confirmed_addresses = label_result.get('confirmed_addresses') or quoted
    for role, profile in [('from', sender_profile), ('to', receiver_profile)]:
        confirmed = confirmed_addresses.get(role)
        if isinstance(confirmed, dict) and _address_complete(confirmed):
            profile.update(confirmed)

    if existing_leg:
        # Save the exact confirmed destination, not the legacy placeholder or a later profile edit.
        columns, values = [], []
        for role, profile in [('from', sender_profile), ('to', receiver_profile)]:
            for column, key in [('name','name'),('address_line1','line1'),('address_line2','line2'),('city','city'),('state','state'),('postal_code','postal'),('country','country')]:
                columns.append(f'{role}_{column}={db.param}')
                values.append(profile.get(key))
        db.execute(f'UPDATE trade_shipments SET {",".join(columns)} WHERE shipment_id={db.param}', (*values, existing_leg['shipment_id']))
        db.commit()
        updated = db.update_trade_shipment_label(
            shipment_id=str(existing_leg.get("shipment_id") or ""),
            carrier=label_result.get("carrier"),
            service_level=label_result.get("service_level"),
            shipping_cost_amount=label_result.get("amount"),
            shipping_cost_currency=label_result.get("currency"),
            tracking_number=label_result.get("tracking_number") or None,
            label_url=label_result.get("label_url") or None,
            status=label_result.get("status"),
        ) or existing_leg
        out = _hydrate_shipment_party_fields(db, updated)
        out["label_debug"] = label_result.get("debug")
        if str(label_result.get("status") or "").lower() != "label_created":
            log_json(
                "shipping_label_refresh_unavailable",
                offer_id=offer_id,
                shipment_id=out.get("shipment_id"),
                status=label_result.get("status"),
                debug=label_result.get("debug"),
            )
        return out

    tracking = label_result.get("tracking_number") or f"TRD{uuid.uuid4().hex[:12].upper()}"
    created = db.insert_trade_shipment(
        shipment_id=str(uuid.uuid4()),
        offer_id=offer_id,
        from_subject=from_subject,
        to_subject=to_subject,
        from_listing_id=from_listing_id,
        to_listing_id=to_listing_id,
        from_name=sender_profile["name"],
        from_address_line1=sender_profile["line1"],
        from_address_line2=sender_profile["line2"],
        from_city=sender_profile["city"],
        from_state=sender_profile["state"],
        from_postal_code=sender_profile["postal"],
        from_country=sender_profile["country"],
        to_name=receiver_profile["name"],
        to_address_line1=receiver_profile["line1"],
        to_address_line2=receiver_profile["line2"],
        to_city=receiver_profile["city"],
        to_state=receiver_profile["state"],
        to_postal_code=receiver_profile["postal"],
        to_country=receiver_profile["country"],
        carrier=label_result.get("carrier") or "USPS",
        service_level=label_result.get("service_level") or "Priority Mail",
        shipping_cost_amount=label_result.get("amount") or None,
        shipping_cost_currency=label_result.get("currency") or None,
        tracking_number=tracking,
        label_url=(label_result.get("label_url") or ""),
        status=label_result.get("status") or "label_created",
    )
    created = _hydrate_shipment_party_fields(db, created)
    created["label_debug"] = label_result.get("debug")
    return created


def _shipping_confirmation_snapshot(from_addr, to_addr, weight, dimensions=None):
    # Persist exactly what the sender confirms; contact-only email/phone changes do not invalidate postage.
    fields = ('name', 'line1', 'line2', 'city', 'state', 'postal', 'country')
    from .shipping_estimates import validate_parcel
    try:
        parcel = validate_parcel(weight, dimensions or {})
    except ValueError as error:
        raise HTTPException(400, str(error)) from error
    from .shipping_pricing import PRICING_POLICY
    return {'pricing_policy': PRICING_POLICY, 'from': {k: from_addr.get(k) or '' for k in fields},
            'to': {k: to_addr.get(k) or '' for k in fields},
            'parcel': parcel,
            'limitations': 'Review the quoted price for your shipping label before purchasing. Shipping is supported within the contiguous 48 US states and Washington, DC only.'}


@app.post("/v1/offers/{offer_id}/shipping-quote", response_model=ShippingQuoteResponse)
def get_shipping_quote(
    offer_id: str,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_shipping_db),
    settings: Settings = Depends(get_settings),
):
    offer = db.get_trade_offer_by_id(offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    if principal.subject not in {offer.get("from_subject"), offer.get("to_subject")}:
        raise HTTPException(status_code=403, detail="Forbidden")
    status_norm = str(offer.get("status") or "").lower()
    if status_norm in {"declined", "cancelled"}:
        raise HTTPException(status_code=400, detail="Shipping quote is unavailable for declined or cancelled offers")
    from_subject, to_subject, from_listing_id, _ = _outbound_leg_for_subject(offer, principal.subject)
    from_addr = _subject_shipping_snapshot(db, from_subject, settings)
    to_addr = _receive_address_snapshot_from_offer(offer=offer, subject=to_subject, db=db, settings=settings)
    to_full = _subject_shipping_snapshot(db, to_subject, settings)
    to_addr["email"] = to_full.get("email")
    to_addr["phone"] = to_full.get("phone")
    if not _address_complete(from_addr):
        raise HTTPException(400, 'Add a complete sender shipping address in Profile before getting a label.')
    if not _address_complete(to_addr):
        raise HTTPException(400, 'The recipient needs a complete receive address before a shipping label can be created. Ask them to update their shipping address.')
    _require_standard_shipping_region(from_addr, to_addr)
    outbound_listing = db.get_listing_by_id(from_listing_id)
    quote = _shippo_quote_rate(
        settings=settings,
        from_addr=from_addr,
        to_addr=to_addr,
        parcel_weight_oz=_estimated_shipping_weight_oz_from_listing(outbound_listing, settings),
        parcel_dimensions=_estimated_shipping_dimensions_from_listing(outbound_listing),
    )
    from .shipping_rate_logs import save_rate_log
    save_rate_log(db, offer_id=offer_id, subject=principal.subject, listing_id=from_listing_id, quote=quote)
    display_quote = _apply_customer_shipping_price(settings=settings, quote=quote)
    confirmation = _shipping_confirmation_snapshot(from_addr, to_addr, _estimated_shipping_weight_oz_from_listing(outbound_listing, settings), _estimated_shipping_dimensions_from_listing(outbound_listing))
    expires_at = None
    if display_quote.get('rate_id') and display_quote.get('status') == 'quoted':
        from .label_purchases import save_quote
        expires_at = save_quote(db, offer_id=offer_id, subject=principal.subject,
                                rate_id=display_quote['rate_id'], snapshot={**confirmation, 'amount': display_quote.get('amount'), 'currency': display_quote.get('currency'), 'provider_amount': quote.get('amount'), 'provider_currency': quote.get('currency')})
    return ShippingQuoteResponse(
        confirmation=confirmation, expires_at=expires_at,
        estimated_arrival_date=display_quote.get("estimated_arrival_date"),
        delivery_estimate=display_quote.get("delivery_estimate") or "Delivery estimate unavailable from carrier.",
        offer_id=offer_id,
        actor_subject=principal.subject,
        status=display_quote.get("status") or "unknown",
        carrier=display_quote.get("carrier") or "USPS",
        service_level=display_quote.get("service_level") or "Priority Mail",
        amount=display_quote.get("amount"),
        currency=display_quote.get("currency"),
        rate_id=display_quote.get("rate_id"),
        debug=display_quote.get("debug"),
    )


@app.post("/v1/offers/{offer_id}/shipping-labels")
def create_shipping_labels(
    offer_id: str,
    payload: ShippingLabelCreateRequest | None = None,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_shipping_db),
    settings: Settings = Depends(get_settings),
):
    payload = payload or ShippingLabelCreateRequest()
    offer = db.get_trade_offer_by_id(offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    if principal.subject not in {offer.get("from_subject"), offer.get("to_subject")}:
        raise HTTPException(status_code=403, detail="Forbidden")
    if str(offer.get("status") or "").lower() != "accepted":
        raise HTTPException(status_code=400, detail="Shipping labels can only be created after both users accept trade")
    if not payload.confirmed:
        raise HTTPException(status_code=400, detail="Shipping cost confirmation is required before creating label")
    from_subject, to_subject, _, _ = _outbound_leg_for_subject(offer, principal.subject)
    existing_shipments = db.list_shipments_for_offer(offer_id)
    existing_leg = next(
        (
            s for s in existing_shipments
            if str(s.get("from_subject") or "") == from_subject and str(s.get("to_subject") or "") == to_subject
        ),
        None,
    )
    existing_leg_has_addresses = bool(
        existing_leg
        and _address_complete(_shipment_address_snapshot(existing_leg, "from"))
        and _address_complete(_shipment_address_snapshot(existing_leg, "to"))
    )
    resolved_receive_addresses_complete = all(_address_complete(_receive_address_snapshot_from_offer(offer=offer, subject=party, db=db, settings=settings)) for party in (from_subject, to_subject))
    if not resolved_receive_addresses_complete and not existing_leg_has_addresses:
        raise HTTPException(status_code=400, detail="Both users must select a receive shipping address before creating labels")
    with db.analysis_execution_lock(f'trade-shipping:{offer_id}') as acquired:
        if not acquired:
            raise HTTPException(409, 'Shipping label is already being processed. Refresh its status.')
        offer = db.get_trade_offer_by_id(offer_id)
        if not offer or str(offer.get('status') or '').lower() != 'accepted':
            raise HTTPException(409, 'Trade is no longer accepted')
        if payload.refresh_purchase_id:
            from .label_purchases import require_quote
            from .shipping_lifecycle import prepare_replacement
            sender = _subject_shipping_snapshot(db, from_subject, settings)
            receiver = _receive_address_snapshot_from_offer(offer=offer, subject=to_subject, db=db, settings=settings)
            outbound_listing = db.get_listing_by_id(_outbound_leg_for_subject(offer, principal.subject)[2])
            require_quote(db, offer_id=offer_id, subject=principal.subject, rate_id=payload.rate_id,
                          snapshot=_shipping_confirmation_snapshot(sender, receiver,
                              _estimated_shipping_weight_oz_from_listing(outbound_listing, settings),
                              _estimated_shipping_dimensions_from_listing(outbound_listing)))
            prepare_replacement(db, settings, offer_id, principal.subject, payload.refresh_purchase_id)
        created_or_updated = _create_or_refresh_trade_shipment_for_subject(
            db=db,
            offer=offer,
            subject=principal.subject,
            settings=settings,
            rate_id=payload.rate_id,
            payment_method_id=payload.payment_method_id,
        )
    shipments_all = [_hydrate_shipment_party_fields(db, s) for s in db.list_shipments_for_offer(offer_id)]
    shipments = _visible_shipments_for_subject(shipments=shipments_all, subject=principal.subject)
    email_result = "skipped_no_label"
    if created_or_updated and str(created_or_updated.get("label_url") or "").strip():
        from .notification_delivery import queue_label, drain
        key = queue_label(db, created_or_updated)
        drain(db, settings, only_event=key)
        state = db.fetchone(f"SELECT state FROM notification_deliveries WHERE event_id={db.param} AND owner_subject={db.param} AND channel='email'",(key,principal.subject))
        db.commit()
        email_result = 'queued_for_group' if state and state[0] in {'pending','batched'} else (state[0] if state else 'already_recorded')

    return {"offer_id": offer_id, "count": len(shipments), "shipments": shipments, "email_status": email_result}


@app.get("/v1/offers/{offer_id}/shipping-labels")
def list_shipping_labels(
    offer_id: str,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    offer = db.get_trade_offer_by_id(offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    if principal.subject not in {offer.get("from_subject"), offer.get("to_subject")}:
        raise HTTPException(status_code=403, detail="Forbidden")
    shipments_all = []
    for shipment in db.list_shipments_for_offer(offer_id):
        current = shipment
        if settings.shipping_reminder_auto_track:
            current = _refresh_shipment_tracking_status(db=db, settings=settings, shipment=current)
        shipments_all.append(_hydrate_shipment_party_fields(db, current))
    shipments = _visible_shipments_for_subject(shipments=shipments_all, subject=principal.subject)
    return {"offer_id": offer_id, "count": len(shipments), "shipments": shipments,
            "shipping_progress": [{"from_subject": s.get("from_subject"),
                                   "tracking_status": s.get("tracking_status"), "status": s.get("status")}
                                  for s in shipments_all]}


@app.get("/v1/shipments/{shipment_id}/label")
def get_shipping_label_document(
    shipment_id: str,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_shipping_db),
    settings: Settings = Depends(get_settings),
):
    shipment = db.get_trade_shipment_by_id(shipment_id)
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")
    if principal.subject != shipment.get("from_subject"):
        raise HTTPException(status_code=403, detail="Forbidden")
    purchase = db.fetchone(f'SELECT result_json FROM shipping_label_purchases WHERE offer_id={db.param} AND owner_subject={db.param}',
                           (shipment.get('offer_id'), principal.subject))
    db.commit()
    if purchase and json.loads(purchase[0]).get('refund'):
        raise HTTPException(409, 'A refund has been requested for this label. Contact support before using it.')
    if settings.shipping_reminder_auto_track:
        shipment = _refresh_shipment_tracking_status(db=db, settings=settings, shipment=shipment)
    return {
        "shipment_id": shipment.get("shipment_id"),
        "carrier": shipment.get("carrier"),
        "service_level": shipment.get("service_level"),
        "tracking_number": shipment.get("tracking_number"),
        "label_url": shipment.get("label_url"),
        "status": shipment.get("status"),
        "tracking_status": shipment.get("tracking_status"),
        "tracking_status_details": shipment.get("tracking_status_details"),
        "tracking_status_updated_at": shipment.get("tracking_status_updated_at"),
        "tracking_eta": shipment.get("tracking_eta"),
        "tracking_history": shipment.get("tracking_history") or [],
        "from": {
            "name": shipment.get("from_name"),
            "line1": shipment.get("from_address_line1"),
            "line2": shipment.get("from_address_line2"),
            "city": shipment.get("from_city"),
            "state": shipment.get("from_state"),
            "postal_code": shipment.get("from_postal_code"),
            "country": shipment.get("from_country"),
        },
        "to": {
            "name": shipment.get("to_name"),
            "line1": shipment.get("to_address_line1"),
            "line2": shipment.get("to_address_line2"),
            "city": shipment.get("to_city"),
            "state": shipment.get("to_state"),
            "postal_code": shipment.get("to_postal_code"),
            "country": shipment.get("to_country"),
        },
    }


@app.post("/v1/shipments/{shipment_id}/mark-shipped")
def mark_shipping_shipped(
    shipment_id: str,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    shipment = db.get_trade_shipment_by_id(shipment_id)
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")
    if principal.subject != shipment.get("from_subject"):
        raise HTTPException(status_code=403, detail="Forbidden")
    from .notification_delivery import transition, drain
    key = transition(db, shipment_id, dict(status='shipped', tracking_status='transit',
        tracking_status_details='Marked shipped by sender', tracking_status_updated_at=utc_now_iso(),
        tracking_history=shipment.get('tracking_history') or []), manual=True)
    if key:
        drain(db, settings, only_event=key)
    updated = db.get_trade_shipment_by_id(shipment_id)

    return {"shipment": updated or shipment}


@app.get("/v1/auth/me", response_model=AuthMeResponse)
def auth_me(principal: AuthPrincipal = Depends(require_clerk_user), settings: Settings = Depends(get_settings)) -> AuthMeResponse:
    claims = principal.claims
    email = claims.get("email")
    if not email and isinstance(claims.get("email_addresses"), list) and claims["email_addresses"]:
        first = claims["email_addresses"][0]
        if isinstance(first, dict):
            email = first.get("email_address")
    if not email:
        email = claims.get("primary_email_address")
    return AuthMeResponse(
        provider="clerk",
        user_id=principal.subject,
        email=email,
        username=claims.get("username"),
        first_name=claims.get("first_name"),
        last_name=claims.get("last_name"),
        claims=claims if settings.brand_debug else None,
    )


def _openai_response_text(payload: dict) -> str:
    direct = payload.get("output_text")
    if isinstance(direct, str) and direct.strip():
        return direct.strip()
    for output in payload.get("output") or []:
        if not isinstance(output, dict):
            continue
        for content in output.get("content") or []:
            if not isinstance(content, dict):
                continue
            text = content.get("text")
            if isinstance(text, str) and text.strip():
                return text.strip()
    return ""


LISTING_CHAT_SIZE_OPTIONS = {
    "clothes": ["XXS", "XS", "S", "M", "L", "XL", "XXL"],
    "shoes": ["US 5", "US 5.5", "US 6", "US 6.5", "US 7", "US 7.5", "US 8", "US 8.5", "US 9", "US 9.5", "US 10", "US 11", "US 12"],
    "handbag": ["Mini", "Small", "Medium", "Large"],
    "accessories": ["One Size", "Mini", "Small", "Medium", "Large", "Adjustable"],
}


def _app_assistant_listing_card(listing: dict, settings: Settings) -> dict:
    def public_image(value: object) -> str | None:
        normalized = _normalize_public_image_url(value)
        if normalized:
            return normalized
        if isinstance(value, str) and value.startswith("s3://"):
            try:
                return _presign_s3_uri(value, settings)
            except Exception:
                return None
        return None

    from .assistant_reads import listing_card
    return listing_card(listing, public_image=public_image)


APP_ASSISTANT_REFERENCE_STOP_WORDS = {
    "the", "a", "an", "my", "listing", "item", "publish", "post", "make", "put", "live", "marketplace", "please",
    "review", "edit", "correct", "show", "me",
}


def _app_assistant_reference_terms(reference: object) -> list[str]:
    return [
        term for term in re.findall(r"[a-z0-9]+", str(reference or "").strip().casefold())
        if term not in APP_ASSISTANT_REFERENCE_STOP_WORDS
    ]


def _app_assistant_resolve_listing(reference: object, listings: list[dict], prior_ids: list[str]) -> dict | None:
    ref = str(reference or "").strip()
    if not ref:
        return None
    by_id = {str(item.get("listing_id") or item.get("id") or ""): item for item in listings}
    if ref in by_id:
        return by_id[ref]
    terms = _app_assistant_reference_terms(ref)
    candidates = [
        item for item in listings
        if all(term in " ".join(str(item.get(key) or "") for key in ("brand", "title", "category", "size")).casefold() for term in terms)
    ]
    return candidates[0] if len(candidates) == 1 else None


def _app_assistant_listing_candidates(reference: object, listings: list[dict]) -> list[dict]:
    terms = _app_assistant_reference_terms(reference)
    if not terms:
        return []
    return [
        item for item in listings
        if all(term in " ".join(str(item.get(key) or "") for key in ("brand", "title", "category", "size")).casefold() for term in terms)
    ]


def _app_assistant_photo_target(parsed, context, listings, message):
    by_id = {item['listing_id']: item for item in listings}
    displayed = [by_id[key] for key in context.result_listing_ids if key in by_id]
    if re.search(r'\bmatched\b', message, re.I):
        displayed = [by_id[key] for key in (context.marketplace_result_ids or context.result_listing_ids)
                     if key in by_id and key != context.source_listing_id]
    scope = parsed.get('listing_reference_scope')
    scoped_ids = context.marketplace_result_ids if scope == 'marketplace' else context.closet_result_ids if scope == 'closet' else context.result_listing_ids
    reference = parsed.get('listing_reference') or _app_assistant_indexed_reference(parsed.get('listing_reference_index'), scoped_ids)
    # "Matched item" denotes the displayed target, never the source closet item.
    if re.search(r'\bmatched\b', message, re.I) and reference == context.source_listing_id:
        reference = None
    if (re.search(r'\bmatched\s+(item|listing)\b', message, re.I)
            and not parsed.get('listing_reference_index')):
        reference = None  # Resolve generic references from actual focus/results, not a guessed ID.
    if reference in by_id:
        return by_id[reference], []
    if reference:
        return None, []
    terms = [term for term in _app_assistant_reference_terms(message) if term not in {
        'photos', 'photo', 'images', 'image', 'pictures', 'picture', 'of', 'for', 'view', 'see', 'open',
        'enlarge', 'zoom', 'in', 'matched', 'match', 'that', 'this', 'its', 'their', 'them', 'it', 'full', 'size',
        'details', 'detail', 'about',
        'can', 'could', 'would', 'will', 'you', 'i', 'like', 'to', 'all', 'more',
    }]
    if terms:
        candidates = _app_assistant_listing_candidates(' '.join(terms), listings)
        return (candidates[0], []) if len(candidates) == 1 else (None, candidates)
    if re.search(r'\bmy\s+(item|listing)\b', message, re.I) and context.source_listing_id in by_id:
        return by_id[context.source_listing_id], []
    focused = by_id.get(context.selected_listing_id)
    if re.search(r'\bmatched\b', message, re.I) and focused and focused['listing_id'] == context.source_listing_id:
        focused = None
    if focused:
        return focused, []
    return (displayed[0], []) if len(displayed) == 1 else (None, displayed)


def _app_assistant_action_signature(action: dict, subject: str, settings: Settings) -> str:
    payload = json.dumps({
        "type": action.get("type"),
        "target_listing_id": action.get("target_listing_id"),
        "offered_listing_id": action.get("offered_listing_id"),
        "listing_id": action.get("listing_id"),
        "subject": subject,
    }, sort_keys=True, separators=(",", ":"))
    secret = str(settings.api_key or settings.openai_api_key or "jouft-app-assistant").encode("utf-8")
    return hmac.new(secret, payload.encode("utf-8"), hashlib.sha256).hexdigest()


def _app_assistant_indexed_reference(index: object, listing_ids: list[str]) -> str | None:
    try:
        position = int(index) - 1
    except (TypeError, ValueError):
        return None
    return listing_ids[position] if 0 <= position < len(listing_ids) else None


LISTING_CREATION_WORKFLOW = {
    "policy": "photo_first",
    "stages": [
        {
            "stage": "photos",
            "goal": "Collect photos and validate category-specific required views.",
            "rules": [
                "Do not request listing fields while photo validation is running.",
                "Do not advance while required photo roles are missing.",
            ],
        },
        {
            "stage": "collecting",
            "goal": "Ask one question at a time only for required information not established by photo analysis or the member.",
            "required_member_fields": ["condition", "size when applicable"],
            "allowed_conditions": ["NewWithTags", "New", "LikeNew"],
        },
        {
            "stage": "ready_for_review",
            "goal": "Show the captured pre-analysis summary and wait for the member to approve or correct it.",
        },
        {
            "stage": "analyzing",
            "goal": "Create a private draft and analyze the photos. Tell the member this can take up to two minutes.",
            "rules": ["Do not ask questions or publish while analysis is running."],
        },
        {
            "stage": "review",
            "goal": "Show analyzed listing details, accept natural-language corrections, and ask whether to publish.",
            "rules": ["Publish only after the member explicitly confirms publication."],
        },
        {
            "stage": "published",
            "goal": "Confirm the listing is live, show server-provided matches, and support continuing into a trade.",
        },
    ],
    "model_role": "Interpret natural language and propose the next response or field updates. The application owns validation, persistence, and stage transitions.",
}


@app.post("/v1/app-assistant/chat", response_model=AppAssistantResponse)
async def app_assistant_chat(
    request: AppAssistantRequest,
    settings: Settings = Depends(get_settings),
    db: Database = Depends(get_db),
    principal: AuthPrincipal = Depends(get_request_principal),
) -> AppAssistantResponse:
    if not str(settings.openai_api_key or "").strip():
        raise HTTPException(status_code=503, detail="Application assistant is temporarily unavailable")

    own_listings = db.list_owner_listings(principal.subject, limit=100)
    if request.context.listing_agent_session_id:
        row = db.fetchone('SELECT state_json FROM listing_agent_sessions WHERE session_id=' + db.param + ' AND owner_subject=' + db.param,
            (request.context.listing_agent_session_id, principal.subject)) if settings.listing_agent_enabled else None
        if row:
            saved = json.loads(row[0])
            request.context.source_listing_id = saved.get('listing_id')
            request.context.listing_stage = saved.get('stage')
            request.context.pending_operation = ('trade_confirmation' if saved.get('trade_proposal') else
                'edit_confirmation' if saved.get('edit_proposal') else 'analysis_confirmation' if
                (saved.get('pending') or {}).get('type') == 'confirm_analysis' else None)
        else:
            request.context.listing_agent_session_id = request.context.listing_stage = request.context.pending_operation = None
    marketplace_payload = list_recent_listings(
        limit=100,
        offset=0,
        mine=False,
        include_matches=True,
        principal=principal,
        db=db,
        settings=settings,
    )
    marketplace = [
        item for item in marketplace_payload.get("items") or []
        if str(item.get("owner_subject") or "") != principal.subject and bool(item.get("matches"))
    ]
    # Conversation IDs are hints only: hydrate them through current visibility rules.
    context_ids = list(dict.fromkeys([*request.context.result_listing_ids, *request.context.marketplace_result_ids,
        *request.context.closet_result_ids, request.context.selected_listing_id, request.context.source_listing_id]))
    known_ids = {item['listing_id'] for item in [*own_listings, *marketplace]}
    for item in db.get_listings_by_ids([key for key in context_ids if key and key not in known_ids]).values():
        if item.get('owner_subject') == principal.subject:
            own_listings.append(item)
        elif str(item.get('status')).casefold() == 'active':
            marketplace.append(item)
    offers = db.list_trade_offers_for_subject(principal.subject, limit=50)
    inventory_summary = {
        "closet": [
            {key: item.get(key) for key in ("listing_id", "title", "brand", "category", "condition", "size", "status")}
            for item in own_listings
        ],
        "marketplace": [
            {key: item.get(key) for key in ("listing_id", "title", "brand", "category", "condition", "size", "status")}
            for item in marketplace[:50]
        ],
        "trades": [
            {key: offer.get(key) for key in ("offer_id", "target_listing_id", "offered_listing_id", "status", "created_at")}
            for offer in offers
        ],
    }
    transcript = "\n".join(
        f"{message.role.upper()}: {message.content.strip()}" for message in request.messages[-12:]
    )
    latest_user_text = next((message.content.strip() for message in reversed(request.messages) if message.role == "user"), "")
    instructions = (
        "You are Jouft's application assistant. Interpret the member's natural language rather than requiring fixed commands. "
        "Choose exactly one intent. Resolve references such as 'my Prada bag', 'the second one', 'the last result', or 'that trade' using APP STATE. "
        "Ordered marketplace_result_ids and closet_result_ids correspond to the numbered cards most recently shown in each domain. "
        "When the member refers to a displayed result by position or description, return its exact listing ID in listing_reference, target_reference, or offered_reference. "
        "Also return the one-based card position in listing_reference_index and its domain in listing_reference_scope. "
        "For trade targets use target_reference_index into marketplace_result_ids; for offered items use offered_reference_index into closet_result_ids. "
        "Interpret expressions such as first, second, last, the jacket, or the Saint Laurent item semantically; never place those phrases in an ID field. "
        "Use create_listing to begin creating an item; review_listing when the member asks to review, edit, or correct a closet listing (including 'review first one'); publish_listing when they ask to publish; "
        "Creating a listing is always photo-first. For create_listing, ask the member to add clear photos and explain that you will identify the item and guide them through any remaining details. "
        "Never offer manual listing entry and never ask for title, brand, category, price, description, condition, or size on the create_listing turn. "
        "Follow LISTING CREATION WORKFLOW exactly. The application, not you, controls workflow transitions and validates required photos and field values. "
        "show_closet only when the member asks to browse or see their closet; search_marketplace for browsing or filtering; "
        "use show_tradeable_items when they ask broadly what marketplace items they can trade for using any active closet listing; "
        "show_matches for finding or refreshing matches, including plural requests for my items/listings; plural requests must not pick one source. view_photos for viewing images, view_item for reading saved details of an item already shown; never reverse the match direction for either request. "
        "source_listing_id is the member's offered item; selected_listing_id is the item currently in focus. They are not interchangeable. "
        "For 'matched item' prefer the displayed Marketplace results; for 'my item' use the owned source. If multiple items fit, ask which one and show choices. "
        "prepare_trade when they want to trade for a marketplace item; "
        "show_trades for offer status; track_shipping for shipment status; navigate for a named screen; help when unclear. "
        "A trade must never be sent on the prepare_trade turn. prepare_trade only creates a confirmation summary. "
        "Use confirm_action only when a pending action exists and the member clearly confirms it in their own words. "
        "Use cancel_action when they decline or cancel a pending action. Do not expose internal listing or offer IDs in reply, and do not enumerate inventory in prose. "
        "The server renders listing cards. Do not invent IDs or facts. Keep reply concise and natural."
    )
    own_listing_ids = [str(item.get("listing_id") or "") for item in own_listings if item.get("listing_id")]
    marketplace_listing_ids = [str(item.get("listing_id") or "") for item in marketplace if item.get("listing_id")]
    all_listing_ids = list(dict.fromkeys([*own_listing_ids, *marketplace_listing_ids]))
    schema = {
        "type": "object",
        "additionalProperties": False,
        "properties": {
            "intent": {"type": "string", "enum": ["create_listing", "review_listing", "publish_listing", "show_closet", "search_marketplace", "show_tradeable_items", "show_matches", "view_photos", "view_item", "prepare_trade", "confirm_action", "cancel_action", "show_trades", "track_shipping", "navigate", "help"]},
            "reply": {"type": "string"},
            "listing_reference": {"type": ["string", "null"], "enum": [*all_listing_ids, None]},
            "listing_reference_scope": {"type": ["string", "null"], "enum": ["marketplace", "closet", None]},
            "listing_reference_index": {"type": ["integer", "null"], "minimum": 1, "maximum": 20},
            "target_reference": {"type": ["string", "null"], "enum": [*marketplace_listing_ids, None]},
            "target_reference_index": {"type": ["integer", "null"], "minimum": 1, "maximum": 20},
            "offered_reference": {"type": ["string", "null"], "enum": [*own_listing_ids, None]},
            "offered_reference_index": {"type": ["integer", "null"], "minimum": 1, "maximum": 20},
            "search_terms": {"type": "array", "items": {"type": "string"}, "maxItems": 8},
            "navigation": {"type": ["string", "null"], "enum": ["create", "closet", "marketplace", "inbox", "profile", None]},
        },
        "required": ["intent", "reply", "listing_reference", "listing_reference_scope", "listing_reference_index", "target_reference", "target_reference_index", "offered_reference", "offered_reference_index", "search_terms", "navigation"],
    }
    try:
        from .assistant_context import SYSTEM_CAPABILITIES
        instructions += ' SYSTEM CAPABILITIES (only claim supported operations): ' + json.dumps(SYSTEM_CAPABILITIES)
        async with httpx.AsyncClient(timeout=settings.listing_assistant_timeout_s) as client:
            response = await client.post(
                "https://api.openai.com/v1/responses",
                headers={"Authorization": f"Bearer {settings.openai_api_key}", "Content-Type": "application/json"},
                json={
                    "model": settings.listing_assistant_model,
                    "reasoning": {"effort": settings.listing_assistant_reasoning_effort},
                    "instructions": instructions,
                    "input": f"APP STATE:\n{json.dumps({'inventory': inventory_summary, 'assistant_context': request.context.model_dump()})}\n\nLISTING CREATION WORKFLOW:\n{json.dumps(LISTING_CREATION_WORKFLOW)}\n\nCONVERSATION:\n{transcript}",
                    "text": {"format": {"type": "json_schema", "name": "app_assistant_response", "strict": True, "schema": schema}},
                },
            )
        if response.status_code >= 400:
            log_json("app_assistant_openai_error", status_code=response.status_code, actor=principal.subject)
            raise HTTPException(status_code=502, detail="Application assistant could not respond. Please try again.")
        parsed = json.loads(_openai_response_text(response.json()))
    except HTTPException:
        raise
    except (httpx.HTTPError, json.JSONDecodeError, ValueError) as exc:
        log_json("app_assistant_error", error=str(exc), actor=principal.subject)
        raise HTTPException(status_code=502, detail="Application assistant could not respond. Please try again.") from exc

    intent = str(parsed.get("intent") or "help")
    from .assistant_context import requests_all_listing_matches
    all_listing_matches = requests_all_listing_matches(latest_user_text)
    if all_listing_matches:
        intent = 'show_matches'
    if request.context.pending_action and latest_user_text.strip().lower() in {'yes', 'no'}:
        intent = 'confirm_action' if latest_user_text.strip().lower() == 'yes' else 'cancel_action'
    from .assistant_context import requests_photo_view
    if requests_photo_view(latest_user_text):
        intent = 'view_photos'
    reply = str(parsed.get("reply") or "How can I help with your closet or trades?").strip()
    navigation = parsed.get("navigation")
    result_listings: list[dict] = []
    result_trades: list[dict] = []
    result_shipments: list[dict] = []
    pending_action = request.context.pending_action
    requires_confirmation = False
    prior_ids = list(request.context.result_listing_ids)
    marketplace_result_ids = list(request.context.marketplace_result_ids)
    closet_result_ids = list(request.context.closet_result_ids)
    all_listings = [*own_listings, *marketplace]
    selected_context_id = request.context.selected_listing_id
    source_context_id = request.context.source_listing_id
    if source_context_id not in {item['listing_id'] for item in own_listings}:
        source_context_id = None
    displayed_domain = request.context.displayed_domain
    photo_view = None

    review_listing_id = None
    if intent in {'view_photos', 'view_item'}:
        item, choices = _app_assistant_photo_target(parsed, request.context, all_listings, latest_user_text)
        navigation = None
        if item:
            from .assistant_reads import saved_listing
            item = saved_listing(item['listing_id'], subject=principal.subject, db=db)
            card = _app_assistant_listing_card(item, settings)
            result_listings = [item]
            selected_context_id = item['listing_id']
            if intent == 'view_item':
                from .assistant_context import listing_detail_summary
                reply = listing_detail_summary(item)
            elif card['images']:
                photo_view = card
                reply = f"Here are the photos of {card['title']}."
            else:
                reply = 'This item has no available photos right now.'
        else:
            result_listings = choices[:12]
            selected_context_id = None
            reply = ('Which item’s photos would you like to see? Choose a numbered item or its title.' if choices
                     else 'Which item would you like photos of? Show or name an available listing first.')
    elif intent == "review_listing" or (intent == "publish_listing" and settings.listing_agent_enabled):
        reference = (parsed.get('listing_reference') or
                     _app_assistant_indexed_reference(parsed.get('listing_reference_index'), closet_result_ids) or latest_user_text)
        listing = (None if parsed.get('listing_reference_scope') == 'marketplace' else
                   _app_assistant_resolve_listing(reference, own_listings, prior_ids))
        if listing and str(listing.get('status')).casefold() in {'review', 'analyzing', 'analysisfailed'}:
            source_context_id = selected_context_id = listing['listing_id']
            pending_action = None
            result_listings = [listing]
            if settings.listing_agent_enabled:
                review_listing_id = listing['listing_id']
                reply = 'Let’s review this listing. You can correct its details, keep it as a draft, or explicitly confirm publication.'
            else:
                navigation = 'closet'
                reply = 'Open Review and Publish in My Closet to review this listing.'
        elif listing:
            source_context_id = selected_context_id = listing['listing_id']
            result_listings = [listing]
            reply = 'This listing is not a private draft. You can edit it in My Closet.'
        else:
            result_listings = _app_assistant_listing_candidates(reference, own_listings)[:12]
            if result_listings:
                reply = 'I found several possible listings. Which one would you like to review? Choose by title or the numbered results.'
            else:
                result_listings = [item for item in own_listings
                    if str(item.get('status')).casefold() in {'review', 'analyzing', 'analysisfailed'}][:12]
                reply = ('I could not find that title. Here are your recent drafts; choose one by title or number.'
                         if result_listings else 'I could not find that listing in your closet. Tell me its exact title, or create a new listing.')
    elif intent == "create_listing":
        pending_action = None
        navigation = "create"
        # The client opens a photo-first workflow for this intent. Keep this
        # transition deterministic so model prose cannot contradict the UI.
        reply = "Let’s create your listing. Add a few clear photos, and I’ll identify the item and guide you through anything else I need."
    elif intent == "publish_listing":
        reference = (
            parsed.get("listing_reference")
            or _app_assistant_indexed_reference(parsed.get("listing_reference_index"), closet_result_ids)
            or latest_user_text
        )
        listing = _app_assistant_resolve_listing(reference, own_listings, prior_ids)
        if not listing:
            candidates = _app_assistant_listing_candidates(reference, own_listings)
            result_listings = candidates[:12]
            if candidates:
                reply = f"I found {len(candidates)} listings that could match. Which one would you like to publish?"
            else:
                reply = "Which closet listing would you like to publish? You can describe it by brand or title."
        elif str(listing.get("status") or "").casefold() == "active":
            result_listings = [listing]
            reply = f"{listing.get('title') or 'That listing'} is already published."
        else:
            pending_action = {"type": "publish_listing", "listing_id": str(listing.get("listing_id") or "")}
            pending_action["signature"] = _app_assistant_action_signature(pending_action, principal.subject, settings)
            requires_confirmation = True
            result_listings = [listing]
            reply = f"Should I publish {listing.get('title') or 'this listing'} to Marketplace?"
    elif intent == "show_closet":
        navigation = "closet"
        result_listings = own_listings[:12]
        reply = f"You have {len(own_listings)} listings in your closet." if own_listings else "Your closet is empty."
    elif intent == "search_marketplace":
        navigation = "marketplace"
        from .assistant_reads import search_marketplace
        found = search_marketplace(marketplace, parsed.get('search_terms') or [])
        result_listings = found['items']
        reply = f"I found {found['count']} marketplace listings that match." if found['count'] else "I couldn’t find marketplace listings matching that description."
    elif intent == "show_tradeable_items":
        navigation = "marketplace"
        active_own = [
            item for item in own_listings
            if str(item.get("status") or "").casefold() == "active" and float(item.get("estimated_value") or 0) > 0
        ]
        result_listings = marketplace[:12]
        if not active_own:
            reply = "Publish a valued closet listing first, and I’ll show you marketplace items you can trade for."
        elif result_listings:
            reply = f"I found {len(result_listings)} marketplace items compatible with your active closet listings."
        else:
            reply = "There aren’t any compatible marketplace items right now. I’ll keep matching as inventory changes."
    elif intent == 'show_matches' and all_listing_matches:
        source_context_id = selected_context_id = None
        from .assistant_reads import MatchRead, grouped_matches
        groups = grouped_matches(MatchRead(scope='all_eligible'), owned_listings=own_listings,
            read_source=lambda source_id, limit: list_closet_listing_marketplace_matches(
                source_id, limit=limit, offset=0, principal=principal, db=db, settings=settings))
        for group in groups:
            for match in group['items']:
                result_listings.append({**match, 'match_source_title': group['source_title'],
                    'match_source_listing_id': group['source_listing_id']})
        reply = (f"Here are current Marketplace matches grouped by your items (up to 3 per item, checking your 12 most recent eligible listings)."
            if result_listings else "There are no current matches for your eligible published items yet."
            if groups else "Publish a listing with a saved value first, then I can find Marketplace matches for your items.")
    elif intent == "show_matches":
        reference_scope = parsed.get("listing_reference_scope")
        scoped_result_ids = marketplace_result_ids if reference_scope == "marketplace" else closet_result_ids
        reference = (
            parsed.get("listing_reference")
            or _app_assistant_indexed_reference(parsed.get("listing_reference_index"), scoped_result_ids)
            or selected_context_id
        )
        source = _app_assistant_resolve_listing(reference, all_listings, prior_ids)
        if not source and selected_context_id:
            source = _app_assistant_resolve_listing(selected_context_id, all_listings, prior_ids)
        if not source:
            reply = "Which one of your listings should I find matches for? You can describe it by brand or title."
            result_listings = own_listings[:12]
        elif str(source.get("owner_subject") or "") != principal.subject:
            selected_context_id = str(source.get("listing_id") or "")
            result_listings = list(source.get("matches") or [])[:12]
            reply = (
                f"I found {len(result_listings)} closet listings you can offer for {source.get('title') or 'that marketplace item'}."
                if result_listings
                else f"You don’t have an eligible closet listing to offer for {source.get('title') or 'that marketplace item'} right now."
            )
        else:
            source_context_id = str(source.get("listing_id") or "")
            selected_context_id = None
            result_listings = list_closet_listing_marketplace_matches(source_context_id, limit=12, offset=0,
                principal=principal, db=db, settings=settings)['items']
            reply = (
                f"I found {len(result_listings)} matches for {source.get('title') or 'your listing'}."
                if result_listings
                else f"There are no close matches for {source.get('title') or 'that listing'} yet."
            )
    elif intent == "prepare_trade":
        target_reference = (
            parsed.get("target_reference")
            or _app_assistant_indexed_reference(parsed.get("target_reference_index"), marketplace_result_ids)
            or parsed.get("listing_reference")
        )
        offered_reference = (
            parsed.get("offered_reference")
            or _app_assistant_indexed_reference(parsed.get("offered_reference_index"), closet_result_ids)
        )
        target = _app_assistant_resolve_listing(target_reference, marketplace, prior_ids)
        if not target and request.context.selected_listing_id:
            target = _app_assistant_resolve_listing(request.context.selected_listing_id, marketplace, prior_ids)
        offered = _app_assistant_resolve_listing(offered_reference, own_listings, prior_ids)
        if not target:
            reply = "Which marketplace item would you like to trade for?"
            result_listings = marketplace[:12]
        elif not offered:
            reply = f"What would you like to offer for {target.get('title') or 'that item'}?"
            result_listings = [item for item in own_listings if str(item.get("status") or "").lower() == "active"][:12]
        else:
            pending_action = {
                "type": "send_trade_offer",
                "target_listing_id": str(target.get("listing_id") or ""),
                "offered_listing_id": str(offered.get("listing_id") or ""),
            }
            pending_action["signature"] = _app_assistant_action_signature(pending_action, principal.subject, settings)
            requires_confirmation = True
            result_listings = [target, offered]
            reply = f"You’re offering {offered.get('title') or 'your item'} for {target.get('title') or 'the selected item'}. Should I send this trade offer?"
    elif intent == "confirm_action":
        expected_signature = _app_assistant_action_signature(pending_action or {}, principal.subject, settings)
        provided_signature = str((pending_action or {}).get("signature") or "")
        if not pending_action or pending_action.get("type") not in {"send_trade_offer", "publish_listing"} or not hmac.compare_digest(provided_signature, expected_signature):
            reply = "There isn’t an action waiting for confirmation. Tell me what you’d like to do."
            pending_action = None
        elif pending_action.get("type") == "publish_listing":
            listing_id = str(pending_action.get("listing_id") or "")
            listing = next((item for item in own_listings if str(item.get("listing_id") or "") == listing_id), None)
            if not listing:
                raise HTTPException(status_code=404, detail="Listing not found")
            tasks = BackgroundTasks()
            published = update_listing(
                listing_id,
                ListingCreateRequest.model_validate({**listing, "status": "Active"}),
                tasks,
                principal,
                db,
                settings,
                None,
                None,
            )
            await tasks()
            result_listings = [published.model_dump()]
            pending_action = None
            navigation = "closet"
            reply = f"{published.title} is now published to Marketplace."
        else:
            offer = create_offer(
                OfferCreateRequest(
                    target_listing_id=str(pending_action.get("target_listing_id") or ""),
                    offered_listing_ids=[str(pending_action.get("offered_listing_id") or "")],
                    message="",
                ),
                principal=principal,
                db=db,
                settings=settings,
            )
            result_trades = [offer.model_dump()]
            pending_action = None
            navigation = "inbox"
            reply = "Your trade offer has been sent. You can track its status in Trade Inbox."
    elif intent == "cancel_action":
        pending_action = None
        reply = "Okay, I won’t send it."
    elif intent in {"show_trades", "track_shipping"}:
        navigation = "inbox"
        listing_map = db.get_listings_by_ids([
            str(value) for offer in offers for value in [offer.get("target_listing_id"), offer.get("offered_listing_id")] if value
        ])
        for offer in offers[:20]:
            trade = dict(offer)
            trade["target_listing"] = _app_assistant_listing_card(listing_map.get(str(offer.get("target_listing_id"))) or {}, settings)
            trade["offered_listing"] = _app_assistant_listing_card(listing_map.get(str(offer.get("offered_listing_id"))) or {}, settings)
            result_trades.append(trade)
            for shipment in db.list_shipments_for_offer(str(offer.get("offer_id") or "")):
                if principal.subject in {shipment.get("from_subject"), shipment.get("to_subject")}:
                    result_shipments.append(shipment)
        if intent == "track_shipping":
            reply = f"I found {len(result_shipments)} shipments for your trades." if result_shipments else "None of your trades has an active shipment yet."
        else:
            reply = f"You have {len(offers)} trade offers." if offers else "You don’t have any trade offers yet."

    cards = [_app_assistant_listing_card(item, settings) for item in result_listings]
    for card, item in zip(cards, result_listings):
        if item.get('match_source_listing_id'):
            card.update(match_source_listing_id=item['match_source_listing_id'], match_source_title=item['match_source_title'])
    result_ids = [card["listing_id"] for card in cards if card.get("listing_id")]
    displays_results = bool(cards) or intent in {'search_marketplace', 'show_tradeable_items', 'show_closet', 'review_listing', 'show_matches', 'view_photos', 'view_item'}
    if intent in {"search_marketplace", "show_tradeable_items"} or (intent == 'show_matches' and cards and all(
            item.get('owner_subject') != principal.subject for item in result_listings)):
        marketplace_result_ids = result_ids
        displayed_domain = 'marketplace'
    elif intent in {"show_closet", "review_listing"} or (intent == "publish_listing" and not requires_confirmation):
        closet_result_ids = result_ids
        displayed_domain = 'closet'
    elif intent == 'show_matches' and cards:
        closet_result_ids = result_ids
        displayed_domain = 'closet'
    elif intent in {'view_photos', 'view_item'} and cards:
        is_closet = all(item.get('owner_subject') == principal.subject for item in result_listings)
        displayed_domain = 'closet' if is_closet else 'marketplace'
        visible_ids = {item['listing_id'] for item in all_listings}
        group = [key for key in (closet_result_ids if is_closet else marketplace_result_ids) if key in visible_ids]
        group = group if set(result_ids).issubset(group) else result_ids
        if is_closet:
            closet_result_ids = group
        else:
            marketplace_result_ids = group
    elif intent in {'view_photos', 'view_item'} and not cards:
        if displayed_domain == 'marketplace':
            marketplace_result_ids = []
        elif displayed_domain == 'closet':
            closet_result_ids = []
    elif intent == 'show_matches' and not cards:
        if 'source' in locals() and source and source.get('owner_subject') == principal.subject:
            marketplace_result_ids = []
            displayed_domain = 'marketplace'
        else:
            closet_result_ids = []
            displayed_domain = 'closet'
    if not displays_results:
        result_ids = list(request.context.result_listing_ids)
    if intent == 'create_listing':
        source_context_id = selected_context_id = None
        result_ids = []
    response_context = {
        "result_listing_ids": result_ids,
        "marketplace_result_ids": marketplace_result_ids,
        "closet_result_ids": closet_result_ids,
        "selected_listing_id": (
            str(target.get("listing_id") or "")
            if intent == "prepare_trade" and "target" in locals() and target
            else selected_context_id
            if selected_context_id
            else result_ids[0] if len(result_ids) == 1
            else None
        ),
        "pending_action": pending_action,
        "active_screen": navigation or request.context.active_screen,
        "source_listing_id": source_context_id,
        "displayed_domain": displayed_domain,
        "listing_agent_session_id": request.context.listing_agent_session_id if intent != 'create_listing' and not review_listing_id else None,
        "listing_stage": request.context.listing_stage if intent != 'create_listing' and not review_listing_id else None,
        "pending_operation": request.context.pending_operation if intent != 'create_listing' and not review_listing_id else None,
    }
    return AppAssistantResponse.model_validate({
        "reply": reply,
        "intent": intent,
        "navigation": navigation,
        "review_listing_id": review_listing_id,
        "photo_view": photo_view,
        "listings": cards,
        "trades": result_trades,
        "shipments": result_shipments,
        "pending_action": pending_action,
        "requires_confirmation": requires_confirmation,
        "context": response_context,
    })


def _listing_chat_orchestrate(
    context: dict,
    suggestions: dict,
    action: str = "none",
    natural_reply: str = "",
    unavailable_photo_roles: list[str] | None = None,
) -> dict:
    state = {**context, **{key: value for key, value in suggestions.items() if value is not None}}
    unavailable_roles = {
        str(role).strip()
        for role in (context.get("unavailable_photo_roles") or [])
        if str(role).strip()
    }
    currently_missing_roles = {
        str(role).strip()
        for role in (context.get("missing_required_photo_roles") or [])
        if str(role).strip()
    }
    unavailable_roles.update(
        str(role).strip()
        for role in (unavailable_photo_roles or [])
        if str(role).strip() in currently_missing_roles
    )
    state["unavailable_photo_roles"] = sorted(unavailable_roles)
    if str(context.get("workflow_stage") or "") == "review":
        changed = [key for key, value in suggestions.items() if value is not None]
        if action == "publish":
            return {"state": state, "missing_fields": [], "quick_replies": [], "ready_to_create": True, "stage": "review", "action": "publish", "reply": "I’ll publish the listing now."}
        if changed:
            labels = {"condition": "condition", "category": "category", "size": "size", "brand": "brand", "title": "title", "description": "description"}
            names = ", ".join(labels[key] for key in changed)
            return {"state": state, "missing_fields": [], "quick_replies": [], "ready_to_create": True, "stage": "review", "action": "update", "reply": f"Done — I’ve updated the {names}. Would you like to change anything else, or should I publish the listing?"}
        return {"state": state, "missing_fields": [], "quick_replies": [], "ready_to_create": True, "stage": "review", "action": "none", "reply": natural_reply.strip() or "What would you like to change? You can tell me the title, brand, description, category, condition, or size. When everything looks right, just tell me to publish it."}
    missing = []
    missing_photo_roles = [
        str(role)
        for role in (state.get("missing_required_photo_roles") or [])
        if role and str(role) not in unavailable_roles
    ]
    if int(state.get("photo_count") or 0) < 1 or missing_photo_roles:
        missing.append("photos")
    if not state.get("category"):
        missing.append("category")
    if not state.get("condition"):
        missing.append("condition")
    if not state.get("size"):
        missing.append("size")
    next_field = missing[0] if missing else None
    if action == "create_analyze" and not missing:
        return {"state": state, "missing_fields": [], "quick_replies": [], "ready_to_create": True, "stage": "ready_for_review", "action": "create_analyze", "reply": "Great — I’ll create your private draft and start the analysis now. This can take up to two minutes."}
    quick_replies: list[dict] = []
    if next_field == "category":
        quick_replies = [{"label": value.title(), "value": value} for value in LISTING_CHAT_SIZE_OPTIONS]
    elif next_field == "condition":
        quick_replies = [{"label": "New with tags", "value": "NewWithTags"}, {"label": "New", "value": "New"}, {"label": "Like new", "value": "LikeNew"}]
    elif next_field == "size" and state.get("category"):
        quick_replies = [{"label": value, "value": value} for value in LISTING_CHAT_SIZE_OPTIONS.get(str(state["category"]), [])]
    labels = {"NewWithTags": "New with tags", "LikeNew": "Like new", "New": "New"}
    acknowledged = []
    if suggestions.get("condition"):
        acknowledged.append(f"the condition to {labels.get(suggestions['condition'], suggestions['condition'])}")
    if suggestions.get("category"):
        acknowledged.append(f"the category to {str(suggestions['category']).title()}")
    if suggestions.get("size"):
        acknowledged.append(f"the size to {suggestions['size']}")
    prefix = f"Done — I’ve updated {' and '.join(acknowledged)}. " if acknowledged else ""
    photo_role_labels = {
        "full_front": "the complete front",
        "full_back": "the complete back",
        "side_or_profile": "a side or profile view",
        "brand_label": "the brand label or logo",
        "size_or_material_label": "the size or material label",
        "hardware_or_detail": "the hardware or important details",
        "condition_or_wear": "any wear or condition details",
        "shoe_sole": "the shoe sole",
        "bag_interior": "the bag interior",
        "serial_or_authentication_mark": "the serial or maker mark",
    }
    photo_question = (
        f"These photos are a great start. Please add a clear photo of {photo_role_labels.get(missing_photo_roles[0], missing_photo_roles[0].replace('_', ' '))} so I can complete the item details."
        if missing_photo_roles
        else "Please add at least one clear photo to get started."
    )
    questions = {
        "photos": photo_question,
        "category": "Which category best describes the item?",
        "condition": "How would you describe the item’s condition?",
        "size": "What size is the item?",
    }
    fallback_reply = prefix + (questions[next_field] if next_field else "Everything is ready. Please review the summary below and tell me what you’d like to change, or say ‘looks good’ to continue.")
    reply = natural_reply.strip() if natural_reply.strip() and not prefix else fallback_reply
    return {"state": state, "missing_fields": missing, "quick_replies": quick_replies, "ready_to_create": not missing, "stage": "ready_for_review" if not missing else "collecting", "action": "none", "reply": reply}


@app.post("/v1/listing-assistant/chat", response_model=ListingAssistantResponse)
async def listing_assistant_chat(
    request: ListingAssistantRequest,
    settings: Settings = Depends(get_settings),
    db: Database = Depends(get_db),
    principal: AuthPrincipal = Depends(get_request_principal),
) -> ListingAssistantResponse:
    if not str(settings.openai_api_key or "").strip():
        raise HTTPException(status_code=503, detail="Listing assistant is temporarily unavailable")

    conversation_id = str(request.conversation_id or f"conversation-{uuid.uuid4()}")
    existing = db.get_listing_conversation(conversation_id, principal.subject)
    if request.conversation_id and not existing:
        raise HTTPException(status_code=404, detail="Listing conversation not found")
    request_context = request.context.model_dump(exclude_unset=True)
    # Optional client fields can lag one render behind a confirmed assistant turn.
    # Do not let those nulls erase state already persisted for the conversation.
    context = {
        **(existing or {}).get("context", {}),
        **{key: value for key, value in request_context.items() if value is not None},
    }
    persisted_messages = (existing or {}).get("messages", [])
    incoming = [message.model_dump() for message in request.messages]
    persisted_ids = {message.get("message_id") for message in persisted_messages if message.get("message_id")}
    new_incoming = [message for message in incoming if not message.get("message_id") or message.get("message_id") not in persisted_ids]
    if incoming and not new_incoming:
        previous = next((message for message in reversed(persisted_messages) if message.get("role") == "assistant"), None)
        if previous:
            metadata = previous.get("metadata") or {}
            return ListingAssistantResponse.model_validate({
                "conversation_id": conversation_id,
                "reply": previous.get("content") or "What would you like to do next?",
                "suggestions": metadata.get("suggestions") or {},
                "missing_fields": metadata.get("missing_fields") or [],
                "ready_to_create": bool(metadata.get("ready_to_create")),
                "stage": metadata.get("stage") or (existing or {}).get("stage") or "collecting",
                "quick_replies": metadata.get("quick_replies") or [],
                "action": metadata.get("action") or "none",
            })
    combined_messages = [*persisted_messages, *new_incoming][-20:]
    conversation = "\n".join(f"{message['role'].upper()}: {str(message['content']).strip()}" for message in combined_messages)
    instructions = (
        "You are Jouft's warm, polished listing concierge. Sound friendly, encouraging, and natural without being chatty. "
        "Follow LISTING CREATION WORKFLOW exactly and use CURRENT LISTING CONTEXT.workflow_stage as the authoritative current stage. "
        "Never jump ahead, repeat a completed stage, or offer a separate manual-entry path. The application owns validation, persistence, and stage transitions. "
        "Guide the member to complete a fashion listing by asking one clear question at a time. Acknowledge answers briefly "
        "and explain why a requested detail helps when useful. The listing needs 1-6 photos, category, user-observed condition, and a size selection. "
        "Size is required for every supported category, including handbags and accessories; use options such as Mini, Small, Medium, Large, One Size, or Adjustable when appropriate. "
        "Use the current listing context to avoid asking for information already captured. "
        "When the member says a requested photo or view is unavailable, cannot be provided, or does not exist, map it to the matching role in "
        "CURRENT LISTING CONTEXT.missing_required_photo_roles and return that role in unavailable_photo_roles. This is an explicit waiver: acknowledge it once, "
        "continue to the next missing field, and never request that role again. On every turn, include all roles explicitly waived anywhere in the conversation "
        "or already present in CURRENT LISTING CONTEXT.unavailable_photo_roles so an existing conversation can recover this state. "
        "Do not mark a role unavailable unless the member clearly says it cannot be provided. "
        "Never estimate or disclose monetary value, authenticate an item, claim a brand/model from unseen evidence, "
        "or override the member's condition assessment. Never scold or use alarming language. Keep the reply concise and actionable. "
        "Extract category, condition, size, brand, title, or description when the user's own message clearly supplies it. "
        "When workflow_stage is review, set action to publish only when the member clearly asks to publish, post, or make the listing live. "
        "Before analysis, set action to create_analyze when all required details are present and the member clearly asks to proceed, create the draft, or start analysis. "
        "Set action to update when the member requests a listing detail change; otherwise use none. "
        "Condition must be one of NewWithTags, New, or LikeNew. Category must be clothes, shoes, handbag, or accessories. "
        "Use null for every field that should not change. Mark ready_to_create true only when photos, category, condition, "
        "and size are present. Use friendly display labels such as 'New with tags', never internal enum names such as 'NewWithTags'. Return the still-missing fields."
    )
    schema = {
        "type": "object",
        "additionalProperties": False,
        "properties": {
            "reply": {"type": "string"},
            "suggestions": {
                "type": "object",
                "additionalProperties": False,
                "properties": {
                    "category": {"type": ["string", "null"], "enum": ["clothes", "shoes", "handbag", "accessories", None]},
                    "condition": {"type": ["string", "null"], "enum": ["NewWithTags", "New", "LikeNew", None]},
                    "size": {"type": ["string", "null"]},
                    "brand": {"type": ["string", "null"]},
                    "title": {"type": ["string", "null"]},
                    "description": {"type": ["string", "null"]},
                },
                "required": ["category", "condition", "size", "brand", "title", "description"],
            },
            "missing_fields": {
                "type": "array",
                "items": {"type": "string", "enum": ["photos", "category", "condition", "size"]},
            },
            "ready_to_create": {"type": "boolean"},
            "action": {"type": "string", "enum": ["none", "create_analyze", "update", "publish"]},
            "unavailable_photo_roles": {
                "type": "array",
                "items": {"type": "string"},
                "maxItems": 10,
            },
        },
        "required": ["reply", "suggestions", "missing_fields", "ready_to_create", "action", "unavailable_photo_roles"],
    }
    try:
        async with httpx.AsyncClient(timeout=settings.listing_assistant_timeout_s) as client:
            response = await client.post(
                "https://api.openai.com/v1/responses",
                headers={
                    "Authorization": f"Bearer {settings.openai_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": settings.listing_assistant_model,
                    "reasoning": {"effort": settings.listing_assistant_reasoning_effort},
                    "instructions": instructions,
                    "input": f"CURRENT LISTING CONTEXT:\n{json.dumps(context)}\n\nLISTING CREATION WORKFLOW:\n{json.dumps(LISTING_CREATION_WORKFLOW)}\n\nCONVERSATION:\n{conversation}",
                    "text": {
                        "format": {
                            "type": "json_schema",
                            "name": "listing_assistant_response",
                            "strict": True,
                            "schema": schema,
                        }
                    },
                },
            )
        if response.status_code >= 400:
            log_json("listing_assistant_openai_error", status_code=response.status_code)
            raise HTTPException(status_code=502, detail="Listing assistant could not respond. Please try again.")
        raw_text = _openai_response_text(response.json())
        parsed = json.loads(raw_text)
        suggestions = {
            key: value
            for key, value in (parsed.get("suggestions") or {}).items()
            if value is not None and str(value).strip() != str(context.get(key) or "").strip()
        }
        orchestrated = _listing_chat_orchestrate(
            context,
            suggestions,
            parsed.get("action") or "none",
            parsed.get("reply") or "",
            parsed.get("unavailable_photo_roles") or [],
        )
        stage = orchestrated["stage"]
        db.upsert_listing_conversation(conversation_id=conversation_id, owner_subject=principal.subject, stage=stage, context=orchestrated["state"])
        for message in new_incoming:
            db.add_listing_conversation_message(
                conversation_id=conversation_id,
                role=message["role"],
                content=message["content"],
                message_id=message.get("message_id"),
                metadata={"interaction_type": message.get("interaction_type") or "typed", **(message.get("metadata") or {})},
            )
        db.add_listing_conversation_message(conversation_id=conversation_id, role="assistant", content=orchestrated["reply"], metadata={"suggestions": suggestions, "stage": stage, "missing_fields": orchestrated["missing_fields"], "ready_to_create": orchestrated["ready_to_create"], "quick_replies": orchestrated["quick_replies"], "action": orchestrated["action"]})
        return ListingAssistantResponse.model_validate({
            "conversation_id": conversation_id,
            "reply": orchestrated["reply"],
            "suggestions": suggestions,
            "missing_fields": orchestrated["missing_fields"],
            "ready_to_create": orchestrated["ready_to_create"],
            "stage": stage,
            "quick_replies": orchestrated["quick_replies"],
            "action": orchestrated["action"],
        })
    except HTTPException:
        raise
    except (httpx.HTTPError, json.JSONDecodeError, ValueError) as exc:
        log_json("listing_assistant_error", error=str(exc), actor=principal.subject)
        raise HTTPException(status_code=502, detail="Listing assistant could not respond. Please try again.") from exc


@app.get("/v1/listing-assistant/conversations/active")
def get_active_listing_assistant_conversation(
    db: Database = Depends(get_db),
    principal: AuthPrincipal = Depends(get_request_principal),
) -> dict:
    return {"conversation": db.get_active_listing_conversation(principal.subject)}


@app.get("/v1/listing-assistant/conversations/{conversation_id}")
def get_listing_assistant_conversation(
    conversation_id: str,
    db: Database = Depends(get_db),
    principal: AuthPrincipal = Depends(get_request_principal),
) -> dict:
    conversation = db.get_listing_conversation(conversation_id, principal.subject)
    if not conversation:
        raise HTTPException(status_code=404, detail="Listing conversation not found")
    return {"conversation": conversation}


@app.patch("/v1/listing-assistant/conversations/{conversation_id}")
def update_listing_assistant_conversation(
    conversation_id: str,
    request: ListingConversationUpdateRequest,
    db: Database = Depends(get_db),
    principal: AuthPrincipal = Depends(get_request_principal),
) -> dict:
    conversation = db.get_listing_conversation(conversation_id, principal.subject)
    if not conversation:
        raise HTTPException(status_code=404, detail="Listing conversation not found")
    if request.listing_id:
        listing = db.get_listing_by_id(request.listing_id)
        if not listing or listing.get("owner_subject") != principal.subject:
            raise HTTPException(status_code=404, detail="Listing not found")
    next_context = {**conversation.get("context", {}), **request.context}
    next_context["workflow_stage"] = request.stage
    if request.stage in {"ready_for_review", "analyzing", "review", "published", "failed"}:
        next_context["step"] = 2
    updated = db.upsert_listing_conversation(
        conversation_id=conversation_id,
        owner_subject=principal.subject,
        stage=request.stage,
        context=next_context,
        listing_id=request.listing_id or conversation.get("listing_id"),
    )
    for message in request.messages:
        db.add_listing_conversation_message(
            conversation_id=conversation_id,
            role=message.role,
            content=message.content,
            message_id=message.message_id,
            metadata={"interaction_type": message.interaction_type, **message.metadata},
        )
    updated = db.get_listing_conversation(conversation_id, principal.subject) or updated
    return {"conversation": updated}


def _upload_extension(filename: str | None, content_type: str | None) -> str:
    normalized_type = (content_type or "").split(";")[0].strip().lower()
    if normalized_type in {"image/jpeg", "image/jpg"}:
        return ".jpg"
    if normalized_type == "image/png":
        return ".png"
    if normalized_type == "image/webp":
        return ".webp"
    ext = os.path.splitext(filename or "")[1].lower()
    if ext in {".jpg", ".jpeg", ".png", ".webp"}:
        return ".jpg" if ext == ".jpeg" else ext
    return ".jpg"


@app.post("/v1/images/classify-roles", response_model=ImageRoleClassificationResponse)
async def classify_image_roles(
    images: Annotated[list[UploadFile], File(...)],
    category: Annotated[str | None, Form()] = None,
    settings: Settings = Depends(get_settings),
    principal: AuthPrincipal = Depends(get_request_principal),
) -> ImageRoleClassificationResponse:
    _ = principal.subject
    category_hint = normalize_category(category)
    if not images or len(images) > settings.max_images_per_request:
        raise HTTPException(status_code=400, detail=f"Upload 1 to {settings.max_images_per_request} images")
    if not settings.gemini_api_key:
        raise HTTPException(status_code=503, detail="Photo checking is temporarily unavailable")

    parts: list[dict] = [{
        "text": (
            "Classify each product-listing image by its primary photographic role. "
            f"Allowed roles: {', '.join(IMAGE_ROLE_VALUES)}. "
            f"Classify the item into exactly one category: {', '.join(IMAGE_ROLE_REQUIREMENTS)}. "
            "Determine the category from the full set of images, not from an individual close-up. "
            "Return exactly one result for every image in the same order. "
            "Assign one primary role and zero or more additional_roles when the same image clearly serves multiple purposes. "
            "Include brand_label as either the primary role or an additional role only when a visible brand name, logo, "
            "distinctive brand monogram, stamp, or maker tag can be inspected. Branded hardware may remain hardware_or_detail "
            "as its primary role while also including brand_label in additional_roles. Do not treat generic shapes or hardware as branding. "
            "Do not identify, authenticate, or value the product."
        )
    }]
    readable_count = 0
    for index, image in enumerate(images):
        raw = await image.read()
        if not raw:
            continue
        content_type = (image.content_type or "image/jpeg").split(";", 1)[0]
        if not content_type.startswith("image/"):
            continue
        parts.extend([
            {"text": f"IMAGE_INDEX={index}"},
            {"inline_data": {"mime_type": content_type, "data": base64.b64encode(raw).decode("ascii")}},
        ])
        readable_count += 1
    if readable_count == 0:
        raise HTTPException(status_code=400, detail="No readable images uploaded")

    response_schema = {
        "type": "OBJECT",
        "properties": {
            "category": {"type": "STRING", "enum": list(IMAGE_ROLE_REQUIREMENTS)},
            "category_confidence": {"type": "NUMBER"},
            "images": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "image_index": {"type": "INTEGER"},
                        "role": {"type": "STRING", "enum": IMAGE_ROLE_VALUES},
                        "confidence": {"type": "NUMBER"},
                        "additional_roles": {
                            "type": "ARRAY",
                            "items": {"type": "STRING", "enum": IMAGE_ROLE_VALUES},
                        },
                    },
                    "required": ["image_index", "role", "confidence", "additional_roles"],
                },
            },
        },
        "required": ["category", "category_confidence", "images"],
    }
    model = settings.gpt_item_profile_gemini_model or "gemini-3.8-flash"
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(
                endpoint,
                params={"key": settings.gemini_api_key},
                json={
                    "contents": [{"role": "user", "parts": parts}],
                    "generationConfig": {
                        "temperature": 0,
                        "responseMimeType": "application/json",
                        "responseSchema": response_schema,
                    },
                },
            )
            response.raise_for_status()
        raw_response = response.json()
        response_text = raw_response["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(response_text)
    except (httpx.TimeoutException, asyncio.TimeoutError) as exc:
        log_json("image_role_classification_timeout", actor=principal.subject, image_count=readable_count,
                 duration_ms=round((time.perf_counter() - started) * 1000), timeout_seconds=30,
                 scope="initial_photo_coverage_only")
        raise HTTPException(status_code=504, detail="Photo check timed out. Your photos are safe. Select a category to continue; full item and pricing analysis will still run.") from exc
    except Exception as exc:
        log_json("image_role_classification_error", error=str(exc), image_count=readable_count)
        raise HTTPException(status_code=503, detail="Photo checking could not finish. Your photos are safe. Select a category to continue; full item and pricing analysis will still run.") from exc

    detected_category = normalize_category(parsed.get("category"))
    if detected_category not in IMAGE_ROLE_REQUIREMENTS:
        detected_category = category_hint if category_hint in IMAGE_ROLE_REQUIREMENTS else "accessories"
    try:
        category_confidence = max(0.0, min(float(parsed.get("category_confidence") or 0), 1.0))
    except (TypeError, ValueError):
        category_confidence = 0.0

    assignments_by_index: dict[int, dict] = {}
    for entry in parsed.get("images") or []:
        try:
            image_index = int(entry.get("image_index"))
            role = str(entry.get("role") or "other")
            confidence = max(0.0, min(float(entry.get("confidence") or 0), 1.0))
            additional_roles = [
                str(value) for value in (entry.get("additional_roles") or [])
                if str(value) in IMAGE_ROLE_VALUES and str(value) != role
            ]
        except (TypeError, ValueError):
            continue
        if 0 <= image_index < len(images) and role in IMAGE_ROLE_VALUES:
            assignments_by_index[image_index] = {"image_index": image_index, "role": role, "confidence": confidence, "additional_roles": additional_roles}
    assignments = [assignments_by_index.get(index, {"image_index": index, "role": "other", "confidence": 0.0, "additional_roles": []}) for index in range(len(images))]
    detected = {entry["role"] for entry in assignments}
    detected.update(role for entry in assignments for role in entry["additional_roles"])
    rules = IMAGE_ROLE_REQUIREMENTS[detected_category]
    return ImageRoleClassificationResponse(
        category=detected_category,
        category_confidence=category_confidence,
        images=assignments,
        required_roles=rules["required"],
        recommended_roles=rules["recommended"],
        missing_required=[role for role in rules["required"] if role not in detected],
        missing_recommended=[role for role in rules["recommended"] if role not in detected],
        elapsed_ms=round((time.perf_counter() - started) * 1000, 1),
    )


@app.post("/v1/uploads/images/presign", response_model=PresignImageUploadResponse)
def presign_image_uploads(
    payload: PresignImageUploadRequest,
    settings: Settings = Depends(get_settings),
    principal: AuthPrincipal = Depends(get_request_principal),
    storage: Storage = Depends(get_storage),
) -> PresignImageUploadResponse:
    _ = principal.subject
    item_id = (payload.item_id or "").strip() or f"item-{uuid.uuid4()}"
    if not payload.images:
        raise HTTPException(status_code=400, detail="At least one image is required")
    if len(payload.images) > settings.max_images_per_request:
        raise HTTPException(status_code=400, detail=f"Maximum {settings.max_images_per_request} images")

    slots: list[PresignedImageUploadSlot] = []
    for idx, image in enumerate(payload.images):
        content_type = (image.content_type or "image/jpeg").split(";")[0].strip().lower() or "image/jpeg"
        if not content_type.startswith("image/"):
            raise HTTPException(status_code=400, detail="Only image uploads are supported")
        image_uuid = str(uuid.uuid4())
        filename = f"{image_uuid}{_upload_extension(image.filename, content_type)}"
        try:
            upload_url, storage_uri = storage.create_presigned_upload(
                item_id=item_id,
                filename=filename,
                content_type=content_type,
            )
        except NotImplementedError as exc:
            raise HTTPException(status_code=409, detail="Direct uploads are not configured for this environment") from exc
        role_hint = "full_item" if idx == 0 else "close_up"
        slots.append(
            PresignedImageUploadSlot(
                image_id=image_uuid,
                role_hint=role_hint,
                storage_uri=storage_uri,
                image_url=f"/v1/images/{image_uuid}",
                upload_url=upload_url,
                headers={"Content-Type": content_type},
            )
        )

    return PresignImageUploadResponse(item_id=item_id, upload_slots=slots)


@app.post("/v1/uploads/images/confirm", response_model=UploadImagesResponse)
def confirm_presigned_image_uploads(
    payload: ConfirmPresignedImageUploadRequest,
    settings: Settings = Depends(get_settings),
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    storage: Storage = Depends(get_storage),
) -> UploadImagesResponse:
    _ = principal.subject
    item_id = payload.item_id.strip()
    if not item_id:
        raise HTTPException(status_code=400, detail="item_id is required")
    if not payload.uploaded_images:
        raise HTTPException(status_code=400, detail="At least one uploaded image is required")
    if len(payload.uploaded_images) > settings.max_images_per_request:
        raise HTTPException(status_code=400, detail=f"Maximum {settings.max_images_per_request} images")

    db.insert_item(item_id)
    uploaded_images_out: list[UploadedImageOut] = []
    for idx, image in enumerate(payload.uploaded_images):
        try:
            exists = storage.object_exists(image.storage_uri)
        except NotImplementedError as exc:
            raise HTTPException(status_code=409, detail="Direct uploads are not configured for this environment") from exc
        if not exists:
            raise HTTPException(status_code=400, detail="Uploaded image was not found in storage")
        role_hint = image.role_hint or ("full_item" if idx == 0 else "close_up")
        db.insert_image(
            PersistedImage(
                image_id=image.image_id,
                item_id=item_id,
                storage_uri=image.storage_uri,
                filename=(image.filename or f"{image.image_id}.jpg"),
                role_hint=role_hint,
                content_hash=image.content_hash,
            )
        )
        uploaded_images_out.append(
            UploadedImageOut(
                image_id=image.image_id,
                role_hint=role_hint,
                storage_uri=image.storage_uri,
                image_url=f"/v1/images/{image.image_id}",
            )
        )

    return UploadImagesResponse(item_id=item_id, uploaded_images=uploaded_images_out)


@app.post("/v1/uploads/images", response_model=UploadImagesResponse)
async def upload_images(
    images: Annotated[list[UploadFile], File(...)],
    item_id: Annotated[str | None, Form()] = None,
    role_hints: Annotated[str | None, Form()] = None,
    settings: Settings = Depends(get_settings),
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    storage: Storage = Depends(get_storage),
) -> UploadImagesResponse:
    _ = principal.subject
    item_id = (item_id or "").strip() or f"item-{uuid.uuid4()}"
    try:
        parsed_role_hints = json.loads(role_hints) if role_hints else []
    except json.JSONDecodeError:
        parsed_role_hints = []
    if not isinstance(parsed_role_hints, list):
        parsed_role_hints = []
    if not images:
        raise HTTPException(status_code=400, detail="At least one image is required")
    if len(images) > settings.max_images_per_request:
        raise HTTPException(status_code=400, detail=f"Maximum {settings.max_images_per_request} images")

    db.insert_item(item_id)
    file_entries: list[dict[str, object]] = []
    for idx, file in enumerate(images):
        raw = await file.read()
        if raw:
            file_entries.append(
                {
                    "index": idx,
                    "raw": raw,
                    "content_type": file.content_type or "image/jpeg",
                    "filename": file.filename,
                }
            )
    if not file_entries:
        raise HTTPException(status_code=400, detail="No readable images uploaded")

    prepared_entries = await asyncio.gather(
        *[
            asyncio.to_thread(
                _prepare_uploaded_image_for_storage,
                entry["raw"],
                str(entry.get("content_type") or "image/jpeg"),
            )
            for entry in file_entries
        ]
    )

    uploaded_images_out: list[UploadedImageOut] = []
    for entry, prepared in zip(file_entries, prepared_entries):
        raw = entry["raw"]
        if not isinstance(raw, bytes):
            continue
        prepared_raw, prepared_content_type, _prepare_debug = prepared
        idx = int(entry["index"])
        image_uuid = str(uuid.uuid4())
        ext = ".jpg" if prepared_content_type == "image/jpeg" else (os.path.splitext(str(entry.get("filename") or ""))[1] or ".jpg")
        filename = f"{image_uuid}{ext}"
        requested_role = parsed_role_hints[idx] if idx < len(parsed_role_hints) else None
        role_hint = _normalized_analysis_image_role(requested_role)
        if role_hint == "other":
            role_hint = "full_item" if idx == 0 else "close_up"
        storage_uri = storage.save_upload(
            item_id=item_id,
            filename=filename,
            content_type=prepared_content_type,
            data=prepared_raw,
        )
        storage.save_debug_artifact(
            item_id=item_id,
            filename=f"{image_uuid}_original.bin",
            data=raw,
        )
        db.insert_image(
            PersistedImage(
                image_id=image_uuid,
                item_id=item_id,
                storage_uri=storage_uri,
                filename=str(entry.get("filename") or "") or filename,
                role_hint=role_hint,
                content_hash=_image_content_hash(prepared_raw),
            )
        )
        uploaded_images_out.append(
            UploadedImageOut(
                image_id=image_uuid,
                role_hint=role_hint,
                storage_uri=storage_uri,
                image_url=f"/v1/images/{image_uuid}",
            )
        )

    if not uploaded_images_out:
        raise HTTPException(status_code=400, detail="No readable images uploaded")

    return UploadImagesResponse(item_id=item_id, uploaded_images=uploaded_images_out)


def _mannequin_generation_prompt(*, category: str, title: str, description: str) -> tuple[str, str] | None:
    raw_category = str(category or "").strip().lower()
    normalized_category = "handbag" if raw_category in {"bag", "bags", "handbags"} else normalize_category(category)
    normalized_title = str(title or "").strip()
    normalized_description = str(description or "").strip()
    item_text = f"{normalized_title} {normalized_description}".lower()
    bag_terms = (
        "bag",
        "backpack",
        "clutch",
        "crossbody",
        "handbag",
        "hobo",
        "purse",
        "satchel",
        "shoulder bag",
        "tote",
    )
    is_bag = normalized_category == "handbag" or (
        normalized_category == "accessories" and any(term in item_text for term in bag_terms)
    )
    fidelity_rules = (
        "Preserve the product's design and all visible details exactly as in the photo, including fabric texture, "
        "hardware and image-left/image-right orientation; do not mirror or redesign it. "
        "Change only the support and background, except for the supporting clothing specified below. "
        "Show the complete product on one front-facing matte white headless mannequin against a neutral off-white "
        "backdrop with soft lighting and sharp product focus. No human model, collage, text or added accessories. "
        "Generate one image only. "
    )
    if normalized_category == "shoes":
        return "mannequin_shoes", (
            "Create a shoe styling preview of the exact footwear in the ORIGINAL source photos on matte white "
            "retail mannequin feet and ankles in a close-up footwear product photograph. Frame at the ankles or "
            "lower calves, showing only the short lower-leg sections needed for a natural camera crop. The legs must continue "
            "naturally upward beyond the TOP EDGE of the photograph: both legs must intersect and exit the top "
            "image border. Hide their upper ends outside the camera frame. Never show flat or oval cut surfaces, "
            "end caps, hollow openings, detached foot forms or stump-like ankle ends inside the photograph. "
            "No knees, thighs, head, "
            "arms, chest or torso; never show a full body. For boots, widen upward only as needed to show the "
            "complete shaft of tall boots and a minimal section of mannequin above the opening. "
            "Keep the entire shoes, toes, heels, soles, straps and boot shafts inside the frame. "
            "Use a natural standing three-quarter pose that shows the footwear clearly, without crossed feet. "
            "Do not add supporting clothing: no trousers, skirts, dresses, socks, tights or clothing hems. "
            "Exposed matte white mannequin feet and ankles need no clothing. "
            "Preserve source color, material texture, toe shape, heel height and shape, soles, stitching, logos, "
            "laces, straps, fastenings, wear and image-left/right orientation. Do not redesign, mirror, repair or "
            "invent hidden shoe details or a different matching shoe. "
            "Neutral off-white studio background, soft even lighting, sharp product focus. "
            "No human model, collage, text or added accessories. Generate one image only."
        )
    if normalized_category == "accessories":
        # Match the title first; incidental styling mentions must not determine framing.
        accessory_text = normalized_title.lower() or item_text
        framing_rules = [
            (r"\b(watch|watches|bracelet|bracelets|bangle|bangles|cuff|cuffs)\b", "wrist and a short section of forearm"),
            (r"\b(ring|rings)\b", "hand and fingers"),
            (r"\b(earring|earrings|ear cuff|ear cuffs)\b", "ear and a small part of the side of the mannequin head"),
            (r"\b(necklace|necklaces|pendant|pendants|choker|chokers|brooch|brooches|tie|ties|scarf|scarves)\b", "neck, shoulders and upper chest"),
            (r"\b(sunglasses|glasses|eyewear|hat|hats|cap|caps|headband|headbands|hair|beanie|beanies)\b", "mannequin head and only the neck needed to support it"),
            (r"\b(belt|belts|buckle|buckles)\b", "waist with simple neutral clothing beneath the accessory"),
            (r"\b(glove|gloves)\b", "hands and wrists"),
        ]
        framing = next((view for pattern, view in framing_rules if re.search(pattern, accessory_text)),
                       "anatomically appropriate support area for the accessory identified in the source photos")
        if is_bag:
            framing = "hand or shoulder and the minimal clothed torso area needed to support the complete bag using its existing handles or straps"
        return "mannequin_accessory", (
            "Create a CLOSE-UP accessory product photograph of the exact listed accessory in the ORIGINAL source photos "
            f"on a matte white retail mannequin. Frame only the {framing}. "
            "Use the source photos to confirm the accessory type and choose the correct natural wearing position. "
            "Never show a full-body mannequin. Keep the complete listed accessory inside the frame, including its "
            "chains, straps, fastenings and dangling details; widen the crop only enough to show the entire product. "
            "Crop mannequin support naturally at the image borders; never show cut surfaces, end caps, hollow openings "
            "or detached stump-like body parts. A mannequin head is allowed only for head-worn or ear-worn accessories. "
            "Bare matte white hands, wrists, neck and head need no clothing. If torso or waist is visible, use simple "
            "opaque neutral clothing that contrasts with the product, covers chest and pelvis, and does not obscure it. "
            "No human model, extra jewelry, added accessories or invented matching pieces. "
            "Preserve the exact product design, color, material, texture, dimensions, hardware, logos, engraving, stones, "
            "fastenings, visible wear and image-left/image-right orientation. Do not mirror, redesign, repair or invent "
            "hidden details. Match the recognized front photo's viewing direction and visible front details. "
            "Use a neutral off-white studio background, soft even lighting and sharp product focus. "
            "No collage or added text. Generate one image only."
        )
    if is_bag:
        return "mannequin_handbag", (
            "Place this exact handbag on the mannequin using its existing straps or handles; do not invent a shoulder strap. "
            f"{fidelity_rules}"
            "Fully dress the mannequin in a simple solid-color top and trousers or skirt that clearly contrast with "
            "the handbag's dominant color. Use light neutral clothing for dark bags and dark neutral clothing for light bags. "
            "Never use same-color or near-matching clothing, competing patterns or clothing that obscures the bag, straps or hardware."
        )
    if normalized_category == "clothes":
        # Title takes precedence over incidental garment mentions in the description.
        garment_text = normalized_title.lower() or item_text
        if re.search(r"\b(jumpsuit|romper|playsuit|boilersuit)\b", garment_text):
            garment = "jumpsuit"
        elif re.search(r"\b(dress|gown)\b", garment_text):
            garment = "dress"
        elif re.search(r"\b(trousers|pants|jeans|shorts|skirt|leggings)\b", garment_text):
            garment = "bottom"
        else:
            garment = "top"
        supporting_clothing = (
            "Do not add unnecessary layers to this dress or jumpsuit. " if garment in {"dress", "jumpsuit"} else
            "Add a simple fitted neutral top covering the mannequin's upper torso, without obscuring the listed bottom. "
            "MANDATORY: for shorts, skirts, trousers and all bottoms, add an opaque plain crew-neck top that covers "
            "the chest, breasts and abdomen down to the waistband. Never show a bare upper torso, bra-only styling, "
            "transparent top or exposed breast forms. Keep the waistband, pockets, belt and hem fully visible. "
            if garment == "bottom" else
            "Dress the lower body in simple neutral trousers or a skirt; it must not appear naked below the listed top. "
            "For an open jacket or blazer, add a simple neutral underlayer without obscuring its lapels or construction. "
        )
        asset_kind = "mannequin_bottom" if garment == "bottom" else "mannequin_dress" if garment == "dress" else "mannequin_garment"
        product = garment if garment in {"dress", "jumpsuit"} else "garment"
        return asset_kind, (
            ("Create a TWO-PIECE dressed outfit: the exact listed bottom from the source photo plus a plain opaque "
             "neutral crew-neck T-shirt tucked in at the waistband. The T-shirt is required supporting styling, "
             "not part of the listed product. Show the entire bottom, including waistband and hem. " if garment == "bottom" else "") +
            f"Put this exact {product} on a matte white headless mannequin for a front-view studio product photograph. "
            f"{fidelity_rules}{supporting_clothing}"
            "Supporting clothing must remain visually secondary and must not obscure, extend or alter the listed garment. "
            + ("Preserve intentional bare shoulders, arms, cutouts and legs below a dress hem; never add straps or sleeves to fill them."
             if garment in {"dress", "jumpsuit", "top"} else "Keep the listed bottom unchanged; the supporting top must cover the entire chest and abdomen.")
        )
    return None


def _listing_status_after_analysis(current_status: object) -> str:
    return "Active" if str(current_status or "").strip().lower() == "active" else "Review"


async def _generate_mannequin_listing_asset(
    *,
    files: list[dict[str, object]],
    category: str,
    title: str,
    description: str,
    item_id: str,
    settings: Settings,
    db: Database,
    storage: Storage,
    raise_on_error: bool = False,
) -> dict[str, object] | None:
    prompt_spec = _mannequin_generation_prompt(category=category, title=title, description=description)
    if not prompt_spec or not settings.mannequin_image_generation_enabled or not settings.gemini_api_key:
        return None
    asset_kind, prompt = prompt_spec
    from .mannequin_fidelity import plan_references

    reference_files = []
    seen_hashes: set[str] = set()
    for entry in files:
        raw = entry.get("data")
        if not isinstance(raw, bytes) or entry.get("role_hint") == "ai_mannequin":
            continue
        digest = _image_content_hash(raw)
        if digest in seen_hashes:
            continue
        seen_hashes.add(digest)
        reference_files.append(entry)
        if len(reference_files) == 6:
            break
    if not reference_files:
        return None

    model = settings.mannequin_image_generation_model.strip() or "gemini-3-pro-image"
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    try:
        async with httpx.AsyncClient(timeout=settings.mannequin_image_generation_timeout_s) as client:
            fidelity_model = settings.gpt_item_profile_gemini_model
            plan = await plan_references(client=client, api_key=settings.gemini_api_key,
                                         model=fidelity_model, files=reference_files)
            # The independent visual planner identifies the garment type. Do not
            # wait for the pricing model's title/description to choose styling.
            visual_type = plan.get('product_type')
            if isinstance(visual_type, str) and visual_type.strip():
                prompt_spec = _mannequin_generation_prompt(category=category, title=visual_type, description='')
                if not prompt_spec:
                    return None
                asset_kind, prompt = prompt_spec
            # Other original views inform planning and diagnostics, not image synthesis.
            front_index = plan["reference_indices"][0]
            selected_files = [{**reference_files[front_index], "_fidelity_view": "front"}]
            return await _generate_verified_mannequin_asset(
                client=client, reference_files=selected_files, all_files=reference_files, plan=plan,
                prompt=prompt, model=model, fidelity_model=fidelity_model, endpoint=endpoint,
                asset_kind=asset_kind, category=category, item_id=item_id, settings=settings, db=db, storage=storage,
            )
    except Exception as exc:
        log_json("mannequin_image_generation_error", item_id=item_id, category=category, model=model, error=str(exc)[:500])
        if raise_on_error:
            raise
        return None


async def _generate_verified_mannequin_asset(*, client, reference_files, all_files, plan, prompt, model,
                                            fidelity_model, endpoint, asset_kind, category, item_id, settings, db, storage):
    from .mannequin_fidelity import generate_candidate, review_candidate, review_passes
    try:
        from .mannequin_fidelity import coverage_passes, clothing_attempts, orientation_passes, front_alignment_passes
        for attempt, display_mode, attempt_prompt in clothing_attempts(prompt, asset_kind):
            candidate = await generate_candidate(client=client, api_key=settings.gemini_api_key, model=model,
                                                 files=reference_files, prompt=attempt_prompt)
            if candidate is None:
                log_json("mannequin_image_generation_empty", item_id=item_id, category=category, model=model)
                continue
            generated_raw, generated_content_type = candidate
            with Image.open(BytesIO(generated_raw)) as generated_image:
                generated_image.verify()
            try:
                review = await review_candidate(client=client, api_key=settings.gemini_api_key, model=fidelity_model,
                                                files=all_files, plan=plan, generated_raw=generated_raw,
                                                generated_content_type=generated_content_type, display_mode=display_mode)
            except Exception as exc:
                review = {"verdict": "unavailable", "checks": [], "additional_changes": [], "error": str(exc)[:500]}
                log_json("mannequin_fidelity_review_unavailable", item_id=item_id, category=category)
            if coverage_passes(review) and orientation_passes(review) and front_alignment_passes(review):
                prompt = attempt_prompt
                break
            log_json("mannequin_presentation_rejected", item_id=item_id, category=category,
                     attempt=attempt, display_mode=display_mode, coverage=review.get("clothing_coverage"),
                     orientation=review.get("orientation"), front_alignment=review.get("front_alignment"))
        else:
            return None
        if not review_passes(review, len(plan["constraints"])):
            log_json("mannequin_image_generation_flagged", item_id=item_id, category=category, review=review)
        image_uuid = str(uuid.uuid4())
        ext = _upload_extension(None, generated_content_type)
        filename = f"{image_uuid}{ext}"
        storage_uri = storage.save_upload(item_id=item_id, filename=filename, content_type=generated_content_type, data=generated_raw)
        db.insert_image(PersistedImage(
            image_id=image_uuid,
            item_id=item_id,
            storage_uri=storage_uri,
            filename=filename,
            role_hint="ai_mannequin",
            content_hash=_image_content_hash(generated_raw),
        ))
        metadata = {
            "kind": asset_kind,
            "image_url": f"/v1/images/{image_uuid}",
            "image_id": image_uuid,
            "synthetic": True,
            "provider": "gemini",
            "model": model,
            "reference_image_count": len(reference_files),
            "prompt": prompt,
            "fidelity_version": 4,
            "generation_strategy": "front_only_minimal",
            "clothing_attempt": attempt,
            "display_mode": display_mode,
            "review_decision": "pending",
            "fidelity_passed": review_passes(review, len(plan["constraints"])),
            "construction_plan": plan,
            "fidelity_review": review,
            "reference_hashes": [_image_content_hash(entry["data"]) for entry in reference_files],
            "reference_sources": [{"source_url": entry.get("source_url"), "filename": entry.get("filename"),
                                   "view": entry.get("_fidelity_view")} for entry in reference_files],
        }
        storage.save_debug_artifact(item_id=item_id, filename=f"{image_uuid}_generation.json", data=json.dumps(metadata, indent=2).encode("utf-8"))
        log_json("mannequin_image_generation_completed", item_id=item_id, category=category, model=model, image_id=image_uuid)
        return metadata
    except Exception as exc:
        log_json("mannequin_image_generation_error", item_id=item_id, category=category, model=model, error=str(exc)[:500])
        if raise_on_error:
            raise
        return None


async def _run_listing_image_staging_job(
    *,
    listing_id: str,
    owner_subject: str,
    files: list[dict[str, object]],
    settings: Settings,
    pipeline_snapshot: dict | None = None,
) -> list[dict] | None:
    if not settings.image_staging_enabled:
        return
    job_db = Database(settings.database_url)
    job_storage = build_storage(settings)
    current = next((r for r in job_db.list_owner_listings(owner_subject, limit=500) if r["listing_id"] == listing_id), None)
    job_db.commit()  # Release read transactions before image-provider calls.
    if current is None:
        log_json("listing_image_staging_missing_listing", listing_id=listing_id, actor=owner_subject)
        job_db.close()
        return

    source_item_id = str(current.get("source_item_id") or "").strip() or f"item-{listing_id}"
    stage_inputs = [
        entry for entry in files
        if isinstance(entry.get("data"), bytes)
    ][: settings.max_images_per_request]
    # Only the selected original hero receives a display variant. Never send
    # detail/evidence photos (or generated mannequin images) for cleanup.
    gallery = current.get("listed_images") or current.get("images") or []
    hero = next((entry for entry in gallery if isinstance(entry, dict) and entry.get("is_hero")), None)
    hero_url = (hero.get("p_img") or hero.get("d_img")) if hero else current.get("image")
    if not hero:
        hero = next((entry for entry in gallery if isinstance(entry, dict)
                     and current.get("image") in (entry.get("p_img"), entry.get("d_img"))), None)
        if hero:
            hero_url = hero.get("p_img") or hero.get("d_img")
    stage_inputs = [entry for entry in stage_inputs if entry.get("source_url") == hero_url][:1] if hero_url else stage_inputs[:1]
    if not stage_inputs:
        job_db.close()
        return

    try:
        log_json("listing_image_staging_started", listing_id=listing_id, actor=owner_subject, image_count=len(stage_inputs))
        staged_entries = await asyncio.gather(
            *[
                asyncio.to_thread(
                    _stage_item_image,
                    entry["data"],
                    str(entry.get("content_type") or "image/jpeg"),
                    settings,
                )
                for entry in stage_inputs
            ]
        )
        staged_urls: list[str] = []
        listed_images: list[dict[str, object]] = []
        presentation_assets: list[dict[str, object]] = []
        for idx, (entry, staged) in enumerate(zip(stage_inputs, staged_entries)):
            staged_raw, staged_content_type, stage_debug = staged
            if not isinstance(stage_debug, dict) or not stage_debug.get("applied"):
                continue
            image_uuid = str(uuid.uuid4())
            ext = ".jpg" if staged_content_type == "image/jpeg" else ".png" if staged_content_type == "image/png" else ".webp" if staged_content_type == "image/webp" else ".jpg"
            filename = f"{image_uuid}{ext}"
            role_hint = "ai_white_background"
            storage_uri = job_storage.save_upload(
                item_id=source_item_id,
                filename=filename,
                content_type=staged_content_type,
                data=staged_raw,
            )
            job_db.insert_image(
                PersistedImage(
                    image_id=image_uuid,
                    item_id=source_item_id,
                    storage_uri=storage_uri,
                    filename=str(entry.get("filename") or "") or filename,
                    role_hint=role_hint,
                    content_hash=_image_content_hash(staged_raw),
                )
            )
            job_storage.save_debug_artifact(
                item_id=source_item_id,
                filename=f"{image_uuid}_staging.json",
                data=json.dumps(stage_debug, indent=2).encode("utf-8"),
            )
            display_url = f"/v1/images/{image_uuid}"
            staged_urls.append(display_url)
            source_url = entry.get("source_url")
            listed_images.append({
                "p_img": source_url if isinstance(source_url, str) and source_url.strip() else display_url,
                "d_img": display_url,
                "is_hero": idx == 0,
            })
            presentation_assets.append({
                "kind": "white_background",
                "image_url": display_url,
                "source_image_url": source_url if isinstance(source_url, str) and source_url.strip() else None,
                "synthetic": bool(stage_debug.get("synthetic")),
                "provider": stage_debug.get("provider"),
                "model": (stage_debug.get("gemini_edit") or {}).get("model") if isinstance(stage_debug.get("gemini_edit"), dict) else None,
            })

        if not staged_urls:
            log_json("listing_image_staging_no_processed_images", listing_id=listing_id, actor=owner_subject)
            return

        if pipeline_snapshot:
            merge_result(job_db, pipeline_snapshot, 'staging', presentation_assets)
            log_json("listing_image_staging_completed", listing_id=listing_id, actor=owner_subject, image_count=len(staged_urls))
            return presentation_assets

        current = next((r for r in job_db.list_owner_listings(owner_subject, limit=500) if r["listing_id"] == listing_id), current)
        current_analysis = dict(current.get("analysis")) if isinstance(current.get("analysis"), dict) else {}
        current_analysis["presentation_assets"] = presentation_assets
        # Keep all other originals/display variants in their existing order.
        replacement = listed_images[0]
        listed_images = [
            {**entry, "d_img": replacement["d_img"]} if isinstance(entry, dict)
            and (entry.get("p_img") or entry.get("d_img")) == replacement["p_img"]
            else {"p_img": entry, "d_img": replacement["d_img"], "is_hero": True}
            if isinstance(entry, str) and entry == replacement["p_img"]
            else entry for entry in (current.get("listed_images") or current.get("images") or [])
        ]
        for asset in current_analysis.get("generated_assets") or []:
            if not isinstance(asset, dict) or not asset.get("synthetic"):
                continue
            if asset.get("review_decision") == "exclude" or (str(current.get("status") or "").lower() == "active" and asset.get("review_decision") == "pending"):
                continue
            generated_url = str(asset.get("image_url") or "").strip()
            if not generated_url or generated_url in staged_urls or any(
                (entry.get("d_img") if isinstance(entry, dict) else entry) == generated_url
                for entry in listed_images
            ):
                continue
            staged_urls.append(generated_url)
            listed_images.append({"p_img": generated_url, "d_img": generated_url, "is_hero": False})
        job_db.update_listing(
            listing_id=listing_id,
            owner_subject=owner_subject,
            title=str(current.get("title") or "New listing"),
            mode="trade",
            category=str(current.get("category") or "handbag"),
            brand=str(current.get("brand") or "unknown"),
            condition=str(current.get("condition") or "LikeNew"),
            size=current.get("size"),
            estimated_value=float(current.get("estimated_value") or 0),
            city=str(current.get("city") or "Your area"),
            image=staged_urls[0],
            images=listed_images,
            description=str(current.get("description") or ""),
            wants=str(current.get("wants") or "Open to similar-value offers"),
            tags=current.get("tags") if isinstance(current.get("tags"), list) else [],
            source_item_id=source_item_id,
            analysis=current_analysis,
            status=str(current.get("status") or "Review"),
        )
        log_json("listing_image_staging_completed", listing_id=listing_id, actor=owner_subject, image_count=len(staged_urls))
    except Exception as exc:
        log_json("listing_image_staging_error", listing_id=listing_id, actor=owner_subject, error=str(exc))
        raise
    finally:
        job_db.close()


def _pricing_review_admin_recipients(settings):
    if not settings.clerk_secret_key:
        raise RuntimeError("clerk_admin_directory_not_configured")
    recipients = set()
    offset = 0
    with httpx.Client(timeout=20) as client:
        while True:
            response = client.get("https://api.clerk.com/v1/users",
                                  headers={"Authorization": f"Bearer {settings.clerk_secret_key}"},
                                  params={"limit": 100, "offset": offset})
            response.raise_for_status()
            users = response.json()
            if not isinstance(users, list):
                raise RuntimeError("invalid_clerk_directory_response")
            for user in users:
                # Never use user-editable unsafe metadata to determine alert recipients.
                claims = {key: user.get(key) for key in ("public_metadata", "private_metadata")}
                if not principal_has_admin_role(AuthPrincipal(auth_type="clerk", subject=user["id"], claims=claims)):
                    continue
                for address in user.get("email_addresses") or []:
                    if (address.get("id") == user.get("primary_email_address_id")
                            and (address.get("verification") or {}).get("status") == "verified"):
                        email = str(address.get("email_address") or "").strip().lower()
                        if email:
                            recipients.add(email)
            if len(users) < 100:
                break
            offset += len(users)
    return sorted(recipients)


def _request_listing_pricing_review(db, settings, *, listing_id, item_id, job_id, title, previous_review=None):
    review = dict(previous_review or {})
    review.update({"status": "pending", "message": "We couldn't determine this item's value. It needs manual review before publishing. You do not need to set a value."})
    if not review.get("incident_id"):
        review["incident_id"] = f"incident-{uuid.uuid4()}"
        db.create_production_incident(
            incident_id=review["incident_id"], incident_type="pricing_review_required",
            source="analysis_worker", severity="medium", listing_id=listing_id,
            item_id=item_id, job_id=job_id, summary="Item value could not be determined; manual pricing review required",
            details={"title": title, "requested_action": "Review evidence and set an admin-verified value"},
        )
    deliveries = dict(review.get("email_deliveries") or {})
    try:
        recipients = _pricing_review_admin_recipients(settings)
        for recipient in recipients:
            if str(deliveries.get(recipient) or "").startswith("sent"):
                continue
            try:
                deliveries[recipient] = _send_support_email(
                    settings=settings, recipient=recipient,
                    customer_name="Admin", subject=f"Manual pricing review required: {title}",
                    heading="Item value needs manual review", message=f"Pricing could not be determined for {title}.\nListing ID: {listing_id}\nReview its photos, condition and pricing evidence before publishing.",
                    thread_id=review["incident_id"], listing_id=listing_id,
                )
            except Exception:
                deliveries[recipient] = "failed"
        review["email_status"] = ("sent" if recipients and all(str(deliveries.get(r) or "").startswith("sent") for r in recipients)
                                  else "failed" if recipients else "no_admin_recipients")
    except Exception:
        review["email_status"] = "admin_directory_unavailable"
    review["email_deliveries"] = deliveries
    log_json("listing_pricing_review_alert", listing_id=listing_id, incident_id=review["incident_id"], email_status=review["email_status"])
    return review


def _record_analysis_failure_incident(
    db: Database,
    *,
    listing_id: str,
    item_id: str | None,
    job_id: str | None,
    error: str,
    attempt: int,
) -> None:
    incident_type = "model_timeout" if "timeout" in error.lower() else "analysis_failure"
    db.create_production_incident(
        incident_id=f"incident-{uuid.uuid4()}",
        incident_type=incident_type,
        source="analysis_worker",
        severity="high" if incident_type == "model_timeout" else "medium",
        summary=error[:500] or "Listing analysis failed",
        listing_id=listing_id,
        item_id=item_id,
        job_id=job_id,
        details={"attempt": attempt},
    )


async def _run_listing_analysis_job(
    *,
    listing_id: str,
    owner_subject: str,
    files: list[dict[str, object]],
    category: str | None,
    item_size: str | None,
    user_condition: str | None,
    item_description: str | None,
    brand_override: str | None,
    debug: bool,
    settings: Settings,
    valuation_service: ValuationService,
    gpt_item_profiler,
    stage_images_after_analysis: bool = False,
    job_id: str | None = None,
    attempt: int = 1,
    raise_on_error: bool = False,
    pipeline_snapshot: dict | None = None,
) -> None:
    job_db = Database(settings.database_url)
    job_storage = build_storage(settings)
    current = next((r for r in job_db.list_owner_listings(owner_subject, limit=500) if r["listing_id"] == listing_id), None)
    job_db.commit()  # Do not keep a read transaction open during model calls.
    if current is None:
        log_json("listing_analysis_job_missing_listing", listing_id=listing_id, actor=owner_subject)
        job_db.close()
        return
    upload_files: list[UploadFile] = []
    for entry in files:
        data = entry.get("data")
        if not isinstance(data, bytes):
            continue
        content_type = str(entry.get("content_type") or "image/jpeg")
        filename = str(entry.get("filename") or "upload.jpg")
        upload_files.append(
            UploadFile(
                file=BytesIO(data),
                filename=filename,
                size=len(data),
                headers=Headers({"content-type": content_type}),
            )
        )
    if not upload_files:
        log_json("listing_analysis_job_no_files", listing_id=listing_id, actor=owner_subject)
        if job_id:
            job_db.update_listing_analysis_job(
                job_id=job_id,
                owner_subject=owner_subject,
                status="failed",
                stage="failed",
                attempts=attempt,
                error="No readable images uploaded",
                completed=True,
            )
        _mark_listing_analysis_failed(job_db, current, owner_subject)
        _record_analysis_failure_incident(
            job_db,
            listing_id=listing_id,
            item_id=str(current.get("source_item_id") or "") or None,
            job_id=job_id,
            error="No readable images uploaded",
            attempt=attempt,
        )
        job_db.close()
        return

    try:
        if job_id:
            job_db.update_listing_analysis_job(
                job_id=job_id,
                owner_subject=owner_subject,
                status="running",
                stage="analyzing",
                attempts=attempt,
                error="",
                started=True,
            )
        log_json("listing_analysis_job_started", listing_id=listing_id, actor=owner_subject, image_count=len(upload_files), job_id=job_id, attempt=attempt)
        analysis_description = item_description
        if brand_override:
            analysis_description = (
                f"{str(item_description or '').strip()}\n\n"
                f"User-confirmed brand: {brand_override}. Treat this brand as authoritative."
            ).strip()
        payload = await analyze(
            background_tasks=BackgroundTasks(),
            images=upload_files,
            item_id=None,
            category=category,
            item_size=item_size,
            user_condition=user_condition,
            item_description=analysis_description,
            purchase_year=None,
            identity_brand_override=brand_override,
            refresh_pricing=True,
            analysis_listing_id=listing_id,
            debug=debug,
            settings=settings,
            principal=AuthPrincipal(auth_type="analysis_job", subject=owner_subject, claims={"sub": owner_subject}),
            db=job_db,
            storage=job_storage,
            valuation_service=valuation_service,
            gpt_item_profiler=gpt_item_profiler,
        )
        response_payload = payload.model_dump()
        if job_id:
            debug_payload = response_payload.get("debug") if isinstance(response_payload.get("debug"), dict) else {}
            response_payload["debug"] = {**debug_payload, "analysis_execution": {"job_id": job_id, "listing_id": listing_id}}
        job_db.link_analysis_item(str(response_payload["item_id"]), listing_id, owner_subject, job_id)
        if current.get("source_item_id"):
            job_db.link_analysis_item(str(current["source_item_id"]), listing_id, owner_subject, job_id)
        profile = response_payload.get("item_profile") if isinstance(response_payload.get("item_profile"), dict) else {}
        model_name, profile_description = _profile_description_from_analysis(response_payload)
        brand = str(brand_override or response_payload.get("brand", {}).get("name") or current.get("brand") or "unknown")
        if brand_override:
            user_corrections = response_payload.get("user_corrections") if isinstance(response_payload.get("user_corrections"), dict) else {}
            user_corrections["brand"] = brand_override
            response_payload["user_corrections"] = user_corrections
        condition = str(response_payload.get("user_condition") or user_condition or current.get("condition") or "LikeNew")
        resolved_category = str(response_payload.get("category") or current.get("category") or "handbag")
        valuation = response_payload.get("valuation") if isinstance(response_payload.get("valuation"), dict) else {}
        # A previous estimate must not disguise failure to value the current photos/condition.
        estimated_value = float(valuation.get("estimated_value") or 0)
        existing_images = current.get("images") if isinstance(current.get("images"), list) else []
        image_urls = [url for url in existing_images if isinstance(url, str) and url.strip()]
        if not image_urls and isinstance(current.get("image"), str) and current.get("image"):
            image_urls = [str(current["image"])]
        title = _listing_title_from_analysis(
            current.get("title"),
            model_name=model_name,
            profile=profile,
            brand=brand,
            category=resolved_category,
        )
        description = _description_from_analysis_or_user(
            current.get("description"),
            response_payload=response_payload,
            model_name=model_name,
            profile_description=profile_description,
        )
        previous_analysis = current.get("analysis") if isinstance(current.get("analysis"), dict) else {}
        if estimated_value <= 0:
            response_payload["pricing_review"] = await asyncio.to_thread(
                _request_listing_pricing_review, job_db, settings,
                listing_id=listing_id, item_id=response_payload.get("item_id"), job_id=job_id,
                title=title or "New listing", previous_review=previous_analysis.get("pricing_review"),
            )
        previous_generated_urls = {
            str(asset.get("image_url") or "").strip()
            for asset in (previous_analysis.get("generated_assets") or [])
            if isinstance(asset, dict) and asset.get("synthetic") and str(asset.get("image_url") or "").strip()
        }
        image_urls = [url for url in image_urls if url not in previous_generated_urls]
        source_item_id = str(response_payload.get("item_id") or current.get("source_item_id") or "").strip() or f"item-{listing_id}"
        job_db.insert_item(source_item_id)
        listing_updates = dict(
            listing_id=listing_id,
            owner_subject=owner_subject,
            title=title or "New listing",
            mode="trade",
            category=resolved_category,
            brand=brand,
            condition=condition,
            size=item_size or current.get("size"),
            estimated_value=estimated_value,
            city=str(current.get("city") or "Your area"),
            image=image_urls[0] if image_urls else None,
            images=image_urls,
            description=description,
            wants=str(current.get("wants") or "Open to similar-value offers"),
            tags=[condition, brand, "trade"],
            source_item_id=source_item_id,
            analysis=response_payload,
            status="Review" if estimated_value <= 0 else _listing_status_after_analysis(current.get("status")),
        )
        if pipeline_snapshot:
            merge_result(job_db, pipeline_snapshot, 'pricing', listing_updates)
        else:
            job_db.update_listing(**listing_updates)
        log_json(
            "listing_analysis_job_completed",
            listing_id=listing_id,
            actor=owner_subject,
            job_id=job_id,
            attempt=attempt,
            item_id=response_payload.get("item_id"),
            brand=brand,
            category=resolved_category,
            estimated_value=estimated_value,
        )
        if job_id:
            job_db.update_listing_analysis_job(
                job_id=job_id,
                owner_subject=owner_subject,
                status="succeeded",
                stage="completed",
                attempts=attempt,
                error="",
                result_item_id=str(response_payload.get("item_id") or ""),
                completed=True,
            )
    except Exception as exc:
        current = next((r for r in job_db.list_owner_listings(owner_subject, limit=500) if r["listing_id"] == listing_id), None)
        log_json("listing_analysis_job_error", listing_id=listing_id, actor=owner_subject, job_id=job_id, attempt=attempt, error=str(exc))
        if raise_on_error:
            raise
        if job_id:
            job_db.update_listing_analysis_job(
                job_id=job_id,
                owner_subject=owner_subject,
                status="failed",
                stage="failed",
                attempts=attempt,
                error=str(exc)[:1000],
                completed=True,
            )
        _mark_listing_analysis_failed(job_db, current, owner_subject)
        _record_analysis_failure_incident(
            job_db,
            listing_id=listing_id,
            item_id=str((current or {}).get("source_item_id") or "") or None,
            job_id=job_id,
            error=str(exc),
            attempt=attempt,
        )
    finally:
        job_db.close()


@guard_analysis_job
def _run_listing_analysis_job_threaded(
    *,
    listing_id: str,
    owner_subject: str,
    files: list[dict[str, object]],
    category: str | None,
    item_size: str | None,
    user_condition: str | None,
    item_description: str | None,
    debug: bool,
    settings: Settings,
    valuation_service: ValuationService,
    gpt_item_profiler,
    stage_images_after_analysis: bool = False,
    job_id: str | None = None,
    brand_override: str | None = None,
    max_attempts: int = ANALYSIS_JOB_MAX_ATTEMPTS,
    attempt_timeout_s: int = ANALYSIS_JOB_ATTEMPT_TIMEOUT_S,
    pipeline_snapshot: dict | None = None,
) -> None:
    max_attempts = max(1, int(max_attempts or 1))
    last_error = ""
    for attempt in range(1, max_attempts + 1):
        try:
            asyncio.run(
                asyncio.wait_for(
                    _run_listing_analysis_job(
                        listing_id=listing_id,
                        owner_subject=owner_subject,
                        files=files,
                        category=category,
                        item_size=item_size,
                        user_condition=user_condition,
                        item_description=item_description,
                        brand_override=brand_override,
                        debug=debug,
                        settings=settings,
                        valuation_service=valuation_service,
                        gpt_item_profiler=gpt_item_profiler,
                        stage_images_after_analysis=stage_images_after_analysis,
                        job_id=job_id,
                        attempt=attempt,
                        raise_on_error=True,
                        pipeline_snapshot=pipeline_snapshot,
                    ),
                    timeout=max(30, int(attempt_timeout_s or ANALYSIS_JOB_ATTEMPT_TIMEOUT_S)),
                )
            )
            break
        except StalePipelineResult as exc:
            stale_db = Database(settings.database_url)
            try:
                if job_id:
                    stale_db.update_listing_analysis_job(job_id=job_id, owner_subject=owner_subject,
                        status='superseded', stage='superseded', error=str(exc), completed=True)
            finally:
                stale_db.close()
            return
        except asyncio.TimeoutError:
            last_error = f"Analysis timed out after {attempt_timeout_s}s"
        except Exception as exc:
            last_error = str(exc) or exc.__class__.__name__

        retrying = attempt < max_attempts
        log_json(
            "listing_analysis_job_attempt_failed",
            listing_id=listing_id,
            actor=owner_subject,
            job_id=job_id,
            attempt=attempt,
            max_attempts=max_attempts,
            retrying=retrying,
            error=last_error,
        )
        job_db = Database(settings.database_url)
        if job_id:
            completed_job = recover_analysis_success(job_db, job_id, owner_subject)
            if completed_job and completed_job.get("status") == "succeeded":
                log_json("listing_analysis_success_preserved", job_id=job_id, listing_id=listing_id, error=last_error)
                break
        if job_id:
            job_db.update_listing_analysis_job(
                job_id=job_id,
                owner_subject=owner_subject,
                status="retrying" if retrying else "failed",
                stage="retry_wait" if retrying else "failed",
                attempts=attempt,
                error=last_error[:1000],
                completed=not retrying,
            )
        if retrying:
            time.sleep(min(2 * attempt, 6))
            continue
        current = next((r for r in job_db.list_owner_listings(owner_subject, limit=500) if r["listing_id"] == listing_id), None)
        if pipeline_snapshot:
            mark_pricing_failure(job_db, pipeline_snapshot)
        else:
            _mark_listing_analysis_failed(job_db, current, owner_subject)
        _record_analysis_failure_incident(
            job_db,
            listing_id=listing_id,
            item_id=str((current or {}).get("source_item_id") or "") or None,
            job_id=job_id,
            error=last_error,
            attempt=attempt,
        )
        return

    # Optional presentation work has its own timeout/retries. It must never
    # turn committed pricing into a failed job or run item analysis again.
    if not stage_images_after_analysis:
        log_json("listing_image_staging_skipped", listing_id=listing_id, actor=owner_subject, reason="not_new_upload")
        return
    for stage_attempt in range(1, 3):
        try:
            asyncio.run(asyncio.wait_for(_run_listing_image_staging_job(
                listing_id=listing_id, owner_subject=owner_subject, files=files, settings=settings,
            ), timeout=max(30, int(attempt_timeout_s))))
            return
        except Exception as exc:
            log_json("listing_image_staging_attempt_failed", listing_id=listing_id, job_id=job_id,
                     attempt=stage_attempt, error=str(exc) or type(exc).__name__, analysis_preserved=True)


@guard_analysis_job(resume_components=True)
def _run_listing_analysis_for_existing_listing_job(
    *,
    listing_id: str,
    owner_subject: str,
    category: str | None,
    item_size: str | None,
    user_condition: str | None,
    item_description: str | None,
    debug: bool,
    settings: Settings,
    valuation_service: ValuationService,
    gpt_item_profiler,
    stage_images_after_analysis: bool = False,
    job_id: str | None = None,
    brand_override: str | None = None,
    force_fresh_analysis: bool = False,
) -> None:
    if job_id:
        from .listing_pipeline import run_listing_pipeline
        return run_listing_pipeline(listing_id=listing_id, owner_subject=owner_subject,
            category=category, item_size=item_size, user_condition=user_condition,
            item_description=item_description, debug=debug, settings=settings,
            valuation_service=valuation_service, gpt_item_profiler=gpt_item_profiler,
            stage_images_after_analysis=stage_images_after_analysis, job_id=job_id,
            brand_override=brand_override, force_fresh_analysis=force_fresh_analysis)
    job_db = Database(settings.database_url)
    current = next((r for r in job_db.list_owner_listings(owner_subject, limit=500) if r["listing_id"] == listing_id), None)
    if current is None:
        log_json("listing_analysis_job_missing_listing", listing_id=listing_id, actor=owner_subject)
        return

    # Photo changes set this flag when the edit is queued (also carried through
    # SQS). The source item can still point at the old uploads, so its cached
    # hashes must not be used for an edited photo set.
    reused_payload = None if brand_override or force_fresh_analysis else _reuse_recent_analysis_for_listing(
        db=job_db,
        listing_id=listing_id,
        owner_subject=owner_subject,
        current=current,
    )
    if reused_payload:
        if job_id:
            job_db.update_listing_analysis_job(
                job_id=job_id,
                owner_subject=owner_subject,
                status="succeeded",
                stage="reused",
                attempts=0,
                error="",
                result_item_id=str(reused_payload.get("item_id") or ""),
                completed=True,
            )
        log_json("listing_analysis_reused_in_background", listing_id=listing_id, actor=owner_subject)
        return

    files = _collect_listing_analysis_files(db=job_db, settings=settings, listing=current)
    if not files:
        if job_id:
            job_db.update_listing_analysis_job(
                job_id=job_id,
                owner_subject=owner_subject,
                status="failed",
                stage="failed",
                attempts=0,
                error="No readable images uploaded",
                completed=True,
            )
        _record_analysis_failure_incident(
            job_db,
            listing_id=listing_id,
            item_id=str(current.get("source_item_id") or "") or None,
            job_id=job_id,
            error="No readable images uploaded",
            attempt=0,
        )
        _mark_listing_analysis_failed(job_db, current, owner_subject)
        log_json("listing_analysis_auto_queue_no_files", listing_id=listing_id, actor=owner_subject)
        return

    log_json(
        "listing_analysis_auto_queue_files_collected",
        listing_id=listing_id,
        actor=owner_subject,
        image_count=len(files),
    )
    _run_listing_analysis_job_threaded(
        listing_id=listing_id,
        owner_subject=owner_subject,
        files=files,
        category=category,
        item_size=item_size,
        user_condition=user_condition,
        item_description=item_description,
        brand_override=brand_override,
        debug=debug,
        settings=settings,
        valuation_service=valuation_service,
        gpt_item_profiler=gpt_item_profiler,
        stage_images_after_analysis=stage_images_after_analysis,
        job_id=job_id,
    )


@app.post("/v1/listings/{listing_id}/analysis-jobs")
async def queue_listing_analysis(
    listing_id: str,
    background_tasks: BackgroundTasks,
    images: Annotated[list[UploadFile] | None, File()] = None,
    image_urls_json: Annotated[str | None, Form()] = None,
    refresh_pricing: Annotated[bool, Form()] = False,
    category: Annotated[str | None, Form()] = None,
    item_size: Annotated[str | None, Form()] = None,
    user_condition: Annotated[str | None, Form()] = None,
    item_description: Annotated[str | None, Form()] = None,
    debug: Annotated[bool, Form()] = False,
    settings: Settings = Depends(get_settings),
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    valuation_service: ValuationService = Depends(get_valuation_service),
    gpt_item_profiler=Depends(get_gpt_item_profiler),
) -> dict[str, str]:
    current = next((r for r in db.list_owner_listings(principal.subject, limit=500) if r["listing_id"] == listing_id), None)
    if current is None:
        raise HTTPException(status_code=404, detail="listing not found")

    files: list[dict[str, object]] = []
    uploaded_file_count = 0
    for file in images or []:
        raw = await file.read()
        if raw:
            uploaded_file_count += 1
            files.append({
                "filename": file.filename or "upload.jpg",
                "content_type": file.content_type or "image/jpeg",
                "data": raw,
            })
    image_urls: list[str] = []
    if image_urls_json:
        try:
            parsed_urls = json.loads(image_urls_json)
            if isinstance(parsed_urls, list):
                image_urls = [str(url).strip() for url in parsed_urls if str(url).strip()]
        except Exception:
            raise HTTPException(status_code=400, detail="image_urls_json must be a JSON array")
    current_analysis = current.get("analysis") if isinstance(current.get("analysis"), dict) else {}
    synthetic_urls = {
        str(asset.get("image_url") or "").strip()
        for asset in (current_analysis.get("generated_assets") or [])
        if isinstance(asset, dict) and asset.get("synthetic") and str(asset.get("image_url") or "").strip()
    }
    image_urls = [url for url in image_urls if url not in synthetic_urls]
    source_item_id = str(current.get("source_item_id") or "").strip() or None
    for idx, image_url in enumerate(image_urls):
        try:
            resolved = _image_file_from_listing_url(
                db=db,
                settings=settings,
                url=image_url,
                index=idx,
                source_item_id=source_item_id,
            )
        except Exception:
            resolved = None
        if resolved:
            files.append(resolved)
    deduped_files: list[dict[str, object]] = []
    seen_signatures: set[tuple[str, str]] = set()
    for entry in files:
        data = entry.get("data")
        if not isinstance(data, bytes):
            continue
        signature = (str(entry.get('source_url') or entry.get('filename') or ''), _image_content_hash(data))
        if signature in seen_signatures:
            continue
        seen_signatures.add(signature)
        deduped_files.append(entry)
    files = _canonicalize_analysis_file_entries(deduped_files)[: settings.max_images_per_request]
    if not files:
        _mark_listing_analysis_failed(db, current, principal.subject)
        log_json("listing_analysis_queue_no_files", listing_id=listing_id, actor=principal.subject)
        raise HTTPException(status_code=400, detail="No readable images uploaded")

    analysis_job = _create_listing_analysis_job(db, listing_id=listing_id, owner_subject=principal.subject)
    from .listing_pipeline import run_listing_pipeline
    background_tasks.add_task(
        run_listing_pipeline,
        listing_id=listing_id,
        owner_subject=principal.subject,
        files=files,
        category=category,
        item_size=item_size,
        user_condition=user_condition,
        item_description=item_description,
        debug=debug,
        settings=settings,
        valuation_service=valuation_service,
        gpt_item_profiler=gpt_item_profiler,
        stage_images_after_analysis=uploaded_file_count > 0,
        job_id=str(analysis_job.get("job_id") or ""),
        force_fresh_analysis=refresh_pricing,
    )
    return {"status": "queued", "job_id": str(analysis_job.get("job_id") or "")}


@app.get("/v1/listings/{listing_id}/analysis-jobs/latest")
def get_latest_listing_analysis_job(
    listing_id: str,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
) -> dict:
    current = next((r for r in db.list_owner_listings(principal.subject, limit=500) if r["listing_id"] == listing_id), None)
    if current is None:
        raise HTTPException(status_code=404, detail="listing not found")
    return _analysis_job_public_payload(db.get_latest_listing_analysis_job(listing_id, principal.subject), db)


@app.get("/v1/analysis-jobs/{job_id}")
def get_listing_analysis_job(
    job_id: str,
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
) -> dict:
    job = db.get_listing_analysis_job(job_id, principal.subject)
    if not job:
        raise HTTPException(status_code=404, detail="analysis job not found")
    return _analysis_job_public_payload(job, db)


@app.post("/v1/analyze", response_model=AnalyzeResponse)
async def analyze(
    background_tasks: BackgroundTasks,
    images: Annotated[list[UploadFile], File(...)],
    item_id: Annotated[str | None, Form()] = None,
    category: Annotated[str | None, Form()] = None,
    item_size: Annotated[str | None, Form()] = None,
    user_condition: Annotated[str | None, Form()] = None,
    item_description: Annotated[str | None, Form()] = None,
    purchase_year: Annotated[int | None, Form()] = None,
    identity_brand_override: Annotated[str | None, Form()] = None,
    refresh_pricing: Annotated[bool, Form()] = False,
    analysis_listing_id: Annotated[str | None, Form()] = None,
    debug: Annotated[bool, Form()] = False,
    settings: Settings = Depends(get_settings),
    principal: AuthPrincipal = Depends(get_request_principal),
    db: Database = Depends(get_db),
    storage: Storage = Depends(get_storage),
    valuation_service: ValuationService = Depends(get_valuation_service),
    gpt_item_profiler=Depends(get_gpt_item_profiler),
) -> AnalyzeResponse:
    if analysis_listing_id:
        identity_listing = db.get_listing_by_id(analysis_listing_id)
        if not identity_listing or identity_listing.get('owner_subject') != principal.subject:
            raise HTTPException(status_code=404, detail='listing not found')
    item_id = (item_id or "").strip() or f"item-{uuid.uuid4()}"
    category = normalize_category(category)
    item_size = normalize_item_size(item_size)
    user_condition_grade = normalize_condition_grade(user_condition)
    if purchase_year is not None and (purchase_year < 1980 or purchase_year > 2100):
        raise HTTPException(status_code=400, detail="purchase_year out of expected range")
    if not images:
        raise HTTPException(status_code=400, detail="At least one image is required")
    if len(images) > settings.max_images_per_request:
        raise HTTPException(status_code=400, detail=f"Maximum {settings.max_images_per_request} images")

    t0 = time.perf_counter()
    db.insert_item(item_id)

    image_inputs: list[ImageInput] = []
    uploaded_refs: list[dict] = []
    uploaded_images_out: list[UploadedImageOut] = []
    for idx, file in enumerate(images):
        raw = await file.read()
        if not raw:
            continue
        prepared_raw, prepared_content_type, stage_debug = _prepare_uploaded_image_for_storage(raw, file.content_type or "image/jpeg")
        image_uuid = str(uuid.uuid4())
        ext = ".jpg" if prepared_content_type == "image/jpeg" else (os.path.splitext(file.filename or "")[1] or ".jpg")
        filename = f"{image_uuid}{ext}"
        role_hint = "full_item" if idx == 0 else "close_up"
        storage_uri = storage.save_upload(
            item_id=item_id,
            filename=filename,
            content_type=prepared_content_type,
            data=prepared_raw,
        )
        storage.save_debug_artifact(
            item_id=item_id,
            filename=f"{image_uuid}_original.bin",
            data=raw,
        )
        db.insert_image(
            PersistedImage(
                image_id=image_uuid,
                item_id=item_id,
                storage_uri=storage_uri,
                filename=file.filename or filename,
                role_hint=role_hint,
                content_hash=_image_content_hash(prepared_raw),
            )
        )
        image_inputs.append(
            ImageInput(
                image_id=image_uuid,
                filename=file.filename or filename,
                content_type=prepared_content_type,
                bytes_data=prepared_raw,
                role_hint=role_hint,
            )
        )
        uploaded_refs.append(
            {
                "image_id": image_uuid,
                "storage_uri": storage_uri,
                "role_hint": role_hint,
                "staging": stage_debug,
                "analysis_source": "original_upload",
            }
        )
        uploaded_images_out.append(
            UploadedImageOut(
                image_id=image_uuid,
                role_hint=role_hint,
                storage_uri=storage_uri,
                image_url=f"/v1/images/{image_uuid}",
            )
        )

    if not image_inputs:
        raise HTTPException(status_code=400, detail="No readable images uploaded")

    image_inputs = _canonicalize_image_inputs_for_analysis(image_inputs)

    requested_photos: list[str] = []
    brand_debug: dict[str, object] = {"source": "gemini_only"}
    cond_debug: dict[str, object] = {"source": "gemini_only"}
    category_out = category or "clothes"
    condition_out = ConditionOut(
        grade=user_condition_grade or "LikeNew",
        confidence=1.0 if user_condition_grade is not None else 0.35,
        issues=[],
    )
    warnings = []
    if user_condition_grade is None:
        warnings.append("Condition set to LikeNew by default. Select condition to improve pricing accuracy.")
    valuation_condition_grade = user_condition_grade or condition_out.grade
    valuation_condition_confidence = condition_out.confidence
    t_brand = 0.0
    t_cond = 0.0

    valuation_payload = None
    valuation_debug = None
    valuation_request: ValuationRequest | None = None
    item_profile_payload = None
    item_profile_debug: dict[str, object] = {
        "enabled": settings.gpt_item_profile_enabled,
        "called": False,
        "error": None,
    }
    sync_valuation_service = valuation_service
    valuation_providers = [p.strip() for p in settings.valuation_providers.split(",") if p.strip()]
    firecrawl_agent_enabled = "firecrawl_agent" in valuation_providers
    sync_providers = [p for p in valuation_providers if p != "firecrawl_agent"]
    if firecrawl_agent_enabled and sync_providers:
        sync_valuation_service = build_valuation_service(settings, sync_providers)
    t_profile_0 = time.perf_counter()
    if settings.gpt_item_profile_enabled:
        profile_result = await asyncio.to_thread(
            gpt_item_profiler.profile_item,
            images=image_inputs,
            brand_name=identity_brand_override or "unknown",
            category=category_out,
            item_size=item_size,
            condition_grade=valuation_condition_grade,
            condition_source="user_input" if user_condition_grade is not None else "model",
            item_description=item_description,
            refresh_pricing=refresh_pricing,
            listing_id=analysis_listing_id,
            owner_subject=principal.subject,
        )
        item_profile_debug = {
            "enabled": profile_result.enabled,
            "called": profile_result.called,
            "error": profile_result.error,
        }
        item_profile_payload = profile_result.profile
        if isinstance(item_profile_payload, dict):
            from .pricing_evidence import POLICY_VERSION
            if not item_profile_payload.get("pricing_evidence_policy"):
                item_profile_payload["pricing_evidence_policy"] = {
                    "version": POLICY_VERSION, "status": "needs_review",
                    "reason": "provider_did_not_supply_validated_exact_model_evidence"}
            grounding_metadata = item_profile_payload.pop("_grounding_metadata", None)
            if grounding_metadata is not None:
                item_profile_debug["groundingMetadata"] = grounding_metadata
            workflow_debug = item_profile_payload.pop("_workflow", None)
            if workflow_debug is not None:
                item_profile_debug["workflow"] = workflow_debug
                apply_gemini_grounded_retail_reference(item_profile_payload, workflow_debug, item_profile_debug)
        inferred_profile_category = infer_category_from_item_profile(item_profile_payload)
        if (
            inferred_profile_category
            and inferred_profile_category in VALID_CATEGORIES
            and inferred_profile_category != category_out
        ):
            item_profile_debug["category_reconciled"] = {
                "from": category_out,
                "to": inferred_profile_category,
                "source": "gpt_item_profile",
            }
            category_out = inferred_profile_category
    else:
        raise HTTPException(status_code=503, detail="Gemini item profiler is required and currently disabled")
    t_profile = time.perf_counter() - t_profile_0

    inferred_profile_brand, inferred_profile_brand_conf, inferred_brand_source = infer_brand_from_item_profile(item_profile_payload)
    if inferred_profile_brand:
        brand_out = BrandOut(
            name=inferred_profile_brand,
            confidence=inferred_profile_brand_conf if inferred_profile_brand_conf is not None else 0.5,
            evidence=inferred_brand_source or "gpt_item_profile",
        )
        item_profile_debug["brand_reconciled"] = {
            "from": "unknown",
            "to": brand_out.name,
            "source": inferred_brand_source or "gpt_item_profile",
        }
    else:
        brand_out = BrandOut(name="unknown", confidence=0.0, evidence="insufficient_evidence")

    auth_doc_warning = build_auth_doc_warning(item_profile_payload, image_inputs, brand_name=brand_out.name)
    if auth_doc_warning and auth_doc_warning not in warnings:
        warnings.append(auth_doc_warning)
        requested_photos.append("authenticity_receipt")
        requested_photos = list(dict.fromkeys(requested_photos))

    if settings.valuation_enabled and brand_out.name != "unknown":
        if valuation_condition_grade == "New":
            await retry_new_condition_pricing(item_profile_payload, gpt_item_profiler, item_profile_debug)
        valuation_payload = valuation_from_gpt_item_profile(
            item_profile_payload,
            default_currency=settings.valuation_currency,
            condition_grade=valuation_condition_grade,
        )
        if debug and valuation_payload is not None:
            valuation_debug = {
                "pricing_source": "gpt_primary",
                "pricing_fallback_used": False,
                "condition_alignment": valuation_payload.get("condition_alignment"),
            }
        if (valuation_payload is None and settings.valuation_comps_enabled
                and not (item_profile_payload or {}).get("pricing_evidence_policy")):
            valuation_request = ValuationRequest(
                item_id=item_id,
                brand=brand_out.name,
                brand_confidence=brand_out.confidence,
                category=category_out,
                condition_grade=valuation_condition_grade,
                condition_confidence=valuation_condition_confidence,
                issues=[issue.model_dump() for issue in condition_out.issues],
                item_description=item_description,
                size=item_size,
                purchase_year=purchase_year,
            )
            valuation_result = await asyncio.to_thread(sync_valuation_service.evaluate, valuation_request, debug=debug)
            valuation_payload = valuation_service.serialize(valuation_result)
            valuation_debug = valuation_payload.pop("_debug", None)
            if debug:
                valuation_debug = valuation_debug or {}
                valuation_debug["pricing_source"] = "crawler_fallback"
                valuation_debug["pricing_fallback_used"] = True
                if firecrawl_agent_enabled:
                    valuation_debug["agent_enrichment"] = {
                        "status": "queued",
                        "provider": "firecrawl_agent",
                    }
        elif valuation_payload is None and debug:
            valuation_debug = {
                "pricing_source": "none",
                "pricing_fallback_used": False,
                "comps_fallback_skipped": True,
                "reason": ("supported_same_brand_evidence_required" if (item_profile_payload or {}).get("pricing_evidence_policy")
                           else "valuation_comps_disabled"),
            }
        if debug:
            valuation_debug = valuation_debug or {}
            valuation_debug["condition_source"] = "user_input" if user_condition_grade is not None else "model"
            valuation_debug["condition_grade_used"] = valuation_condition_grade

    debug_payload = None
    if debug:
        debug_payload = {
            "uploads": uploaded_refs,
            "brand": brand_debug or {},
            "condition": cond_debug or {},
            "thresholds": {
                "BRAND_ACCEPT_SCORE": settings.brand_accept_score,
                "BRAND_ACCEPT_SCORE_LOW": settings.brand_accept_score_low,
                "BRAND_GAP_MIN": settings.brand_gap_min,
            },
            "valuation": valuation_debug or {},
            "enrichment": {"gpt_item_profile": item_profile_debug},
            "input_hints": {
                "user_condition": user_condition_grade,
                "item_size": item_size,
                "item_description": item_description,
                "purchase_year": purchase_year,
            },
        }
        storage.save_debug_artifact(
            item_id=item_id,
            filename=f"{uuid.uuid4()}_debug.json",
            data=json.dumps(debug_payload, indent=2).encode("utf-8"),
        )

    response = AnalyzeResponse(
        item_id=item_id,
        category=category_out,  # type: ignore[arg-type]
        brand=brand_out,
        condition=condition_out,
        user_condition=user_condition_grade,
        valuation=valuation_payload,
        item_profile=item_profile_payload,
        requested_photos=requested_photos,
        warnings=warnings,
        uploaded_images=uploaded_images_out,
        debug=debug_payload,
    )

    analysis_id = str(uuid.uuid4())
    response_payload = response.model_dump()
    response_payload['_original_photo_hashes'] = sorted(_image_content_hash(image.bytes_data) for image in image_inputs)
    response_payload['_analysis_input_context'] = {'item_description': item_description,
        'item_size': item_size, 'user_condition': user_condition_grade, 'category': category,
        'brand_override': identity_brand_override}
    db.insert_analysis(analysis_id, item_id, response_payload)
    db.execute(f"INSERT INTO analysis_value_owners (analysis_id,owner_subject) VALUES ({db.param},{db.param}) ON CONFLICT(analysis_id) DO NOTHING", (analysis_id,principal.subject))
    db.commit()
    if user_condition_grade is not None:
        db.insert_condition_feedback(
            str(uuid.uuid4()),
            item_id,
            user_condition_grade,
            condition_out.grade,
            warnings,
            response_payload,
        )
    if (
        settings.valuation_enabled
        and firecrawl_agent_enabled
        and brand_out.name != "unknown"
        and valuation_payload is not None
        and valuation_request is not None
    ):
        background_tasks.add_task(
            enrich_analysis_with_firecrawl_agent,
            analysis_id=analysis_id,
            response_payload=response_payload,
            valuation_request=valuation_request,
            settings=settings,
            db=db,
        )
    total = time.perf_counter() - t0
    log_json(
        "analysis_complete",
        item_id=item_id,
        auth_type=principal.auth_type,
        actor=principal.subject,
        user_condition=user_condition_grade,
        timings={
            "total_ms": round(total * 1000, 2),
            "brand_ms": round(t_brand * 1000, 2),
            "condition_ms": round(t_cond * 1000, 2),
            "gpt_profile_ms": round(t_profile * 1000, 2),
        },
        category=response.category,
        brand=response.brand.model_dump(),
        condition={"grade": response.condition.grade, "confidence": response.condition.confidence},
        valuation=response.valuation,
        item_profile_included=bool(response.item_profile),
        requested_photos=response.requested_photos,
        warnings=warnings,
        thresholds={
            "accept": settings.brand_accept_score,
            "accept_low": settings.brand_accept_score_low,
            "gap_min": settings.brand_gap_min,
        },
    )
    return response


from .shipping_admin import router_for as shipping_admin_router
app.include_router(shipping_admin_router(get_shipping_db, get_settings, require_admin_user))
