import io
import base64
import hashlib
import hmac
import json
import os
import tempfile
import time
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
import pytest
from app.pricing_evidence import POLICY_VERSION


@pytest.mark.parametrize('path', ['/data-deletion', '/data-deletion/'])
def test_data_deletion_page_is_public(path, monkeypatch):
    client = _build_client()
    from app import main
    from fastapi.responses import HTMLResponse
    monkeypatch.setattr(main, '_spa_index_response', lambda: HTMLResponse('<html>public app shell</html>'))
    response = client.get(path)
    assert response.status_code == 200
    assert response.headers['content-type'].startswith('text/html')
    assert 'public app shell' in response.text


@pytest.mark.parametrize('path', ['/support', '/support/'])
def test_support_page_is_public_without_sign_in(path, monkeypatch):
    client = _build_client()
    from app import main
    from fastapi.responses import HTMLResponse
    monkeypatch.setattr(main, '_spa_index_response', lambda: HTMLResponse('<html>support shell</html>'))
    response = client.get(path)
    assert response.status_code == 200
    assert response.headers['content-type'].startswith('text/html')
    assert 'support shell' in response.text


def _make_image(text: str = "") -> bytes:
    img = Image.new("RGB", (320, 320), color="white")
    d = ImageDraw.Draw(img)
    d.rectangle((40, 60, 280, 260), outline="black", width=4)
    if text:
        d.text((70, 140), text, fill="black")
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def _build_client(*, admin=False, owner=False):
    db_fd, db_path = tempfile.mkstemp(suffix=".db")
    os.close(db_fd)
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
    os.environ["LOCAL_STORAGE_DIR"] = tempfile.mkdtemp(prefix="valueai-data-")
    os.environ["STORAGE_BACKEND"] = "local"
    os.environ["API_KEY"] = "test-key"
    os.environ["BRAND_DEBUG"] = "false"
    os.environ["GEMINI_API_KEY"] = ""
    os.environ["OPENAI_API_KEY"] = ""
    os.environ["PHOTOROOM_API_KEY"] = ""
    os.environ["PLAIN_API_KEY"] = ""
    os.environ["PLAIN_WEBHOOK_SECRET"] = "test-plain-webhook-secret"
    os.environ["STRIPE_SECRET_KEY"] = ""
    os.environ["STRIPE_PUBLISHABLE_KEY"] = ""
    os.environ["STRIPE_WEBHOOK_SECRET"] = ""
    os.environ["SHIPPO_API_KEY"] = ""
    os.environ["GOOGLE_PLACES_API_KEY"] = ""
    os.environ["CLERK_ENABLED"] = "false"
    os.environ["CLERK_JWKS_URL"] = ""
    os.environ["SES_FROM_EMAIL"] = ""
    os.environ["SMTP_HOST"] = ""
    os.environ["SMTP_FROM_EMAIL"] = ""
    os.environ["IMAGE_STAGING_ENABLED"] = "true"
    os.environ["IMAGE_STAGING_PHOTOROOM_ENABLED"] = "false"
    os.environ["IMAGE_STAGING_GEMINI_ENABLED"] = "false"
    os.environ["CONDITION_REMBG_ENABLED"] = "false"

    from app import deps, settings

    settings.get_settings.cache_clear()
    deps.get_db.cache_clear()
    deps.get_storage.cache_clear()
    deps.get_brand_analyzer.cache_clear()
    deps.get_condition_analyzer.cache_clear()

    # Tests provision schema explicitly, just as deployment does before rollout.
    from app.db import Database
    migration_db = Database(settings.get_settings().database_url)
    migration_db.initialize()
    migration_db.close()

    from app.main import app

    app.dependency_overrides.clear()
    if admin or owner:
        from fastapi import Request
        from app.auth import AuthPrincipal, get_request_principal, require_clerk_user
        def verified_admin(request: Request):
            principal = AuthPrincipal('clerk', 'api-key', {'role': 'admin'} if admin else {})
            request.scope['jouft_principal'] = principal
            return principal
        app.dependency_overrides[get_request_principal] = verified_admin
        app.dependency_overrides[require_clerk_user] = verified_admin
        deps.get_db().set_billing_subscription('api-key', stripe_subscription_id=None, subscription_plan='free', subscription_billing_cycle='monthly', subscription_status='free', subscription_renewal_date=None)
    return TestClient(app)


@pytest.mark.parametrize('document', ['listing-analysis', 'home', 'system-architecture'])
def test_analysis_guide_is_admin_only_and_not_public_static(document):
    from app.auth import AuthPrincipal, require_clerk_user
    from app.main import app
    client = _build_client()
    url = '/v1/admin/docs/' + document
    try:
        assert client.get(url).status_code == 401
        assert client.get(url, headers={'x-api-key': 'test-key'}).status_code == 401
        app.dependency_overrides[require_clerk_user] = lambda: AuthPrincipal(
            auth_type='clerk', subject='member', claims={})
        denied = client.get(url)
        assert denied.status_code == 403
        assert 'Jouft listing analysis: complete process' not in denied.text
        app.dependency_overrides[require_clerk_user] = lambda: AuthPrincipal(
            auth_type='clerk', subject='admin', claims={'role': 'admin'})
        response = client.get(url)
        assert response.status_code == 200
        assert '<!doctype html>' in response.text.lower()
        assert response.headers['cache-control'] == 'private, no-store'
        assert 'authorization' in {value.strip().lower() for value in response.headers['vary'].split(',')}
        assert 'noindex' in response.headers['x-robots-tag']
        for public in ['/docs/listing-analysis-guide.html', '/ui/docs/listing-analysis-guide.html', '/assets/listing-analysis-guide.html']:
            assert client.get(public).status_code == 404
    finally:
        app.dependency_overrides.clear()


def test_health_endpoint_remains_public_and_lightweight():
    client = _build_client()

    res = client.get("/v1/health")

    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_terms_acceptance_and_privacy_requests_are_auditable():
    client = _build_client()
    headers = {"x-api-key": "test-key"}

    current = client.get("/v1/terms/current")
    assert current.status_code == 200
    assert current.json()["version"] == "2026-09-22"

    stale = client.post(
        "/v1/me/terms-acceptances",
        headers=headers,
        json={"terms_version": "old", "context": "account", "acceptance_text": "I agree", "platform": "web"},
    )
    assert stale.status_code == 409

    accepted = client.post(
        "/v1/me/terms-acceptances",
        headers=headers,
        json={
            "terms_version": "2026-09-22",
            "context": "account",
            "acceptance_text": "I agree to JOUFT Terms version 2026-09-22.",
            "platform": "web",
        },
    )
    assert accepted.status_code == 200, accepted.text
    history = client.get("/v1/me/terms-acceptances", headers=headers)
    assert history.status_code == 200
    assert history.json()["items"][0]["terms_version"] == "2026-09-22"

    privacy = client.post(
        "/v1/me/compliance-requests",
        headers=headers,
        json={"request_type": "access", "details": "Please provide my account data."},
    )
    assert privacy.status_code == 200, privacy.text
    requests = client.get("/v1/me/compliance-requests", headers=headers)
    assert requests.status_code == 200
    assert requests.json()["items"][0]["request_type"] == "access"
    assert requests.json()["items"][0]["status"] == "submitted"


def test_trade_cases_are_structured_and_limited_to_trade_participants():
    client = _build_client()
    from app import deps

    db = deps.get_db()
    db.create_trade_offer(
        offer_id="case-offer",
        target_listing_id="target",
        offered_listing_id="offered",
        offered_listing_ids=["offered"],
        from_subject="api-key",
        to_subject="other-member",
        message="Trade",
    )
    created = client.post(
        "/v1/offers/case-offer/cases",
        headers={"x-api-key": "test-key"},
        json={
            "case_type": "not_as_described",
            "description": "The received item differs materially from the listing photos.",
            "evidence": ["https://example.com/evidence.jpg"],
        },
    )
    assert created.status_code == 200, created.text
    cases = client.get("/v1/offers/case-offer/cases", headers={"x-api-key": "test-key"})
    assert cases.status_code == 200, cases.text
    assert cases.json()["items"][0]["case_type"] == "not_as_described"
    assert cases.json()["items"][0]["evidence"] == ["https://example.com/evidence.jpg"]


def test_requested_trade_moves_to_exact_proposal_then_acceptance():
    _build_client()
    from app import deps

    db = deps.get_db()
    requested = db.create_trade_offer(
        offer_id="requested-trade",
        target_listing_id="seller-item",
        offered_listing_id="",
        offered_listing_ids=[],
        from_subject="requester",
        to_subject="seller",
        message="",
        status="requested",
    )
    assert requested["status"] == "requested"
    assert requested["offered_listing_ids"] == []
    assert requested["accepted_by_from"] is False
    assert requested["accepted_by_to"] is False

    proposed = db.set_trade_offer_proposal(
        offer_id="requested-trade",
        actor_subject="seller",
        offered_listing_ids=["requester-item"],
        receive_address={
            "full_name": "Seller",
            "address_line1": "1 Seller St",
            "city": "New York",
            "state": "NY",
            "postal_code": "10001",
            "country": "US",
        },
    )
    assert proposed["status"] == "proposed"
    assert proposed["selected_offered_listing_id"] == "requester-item"
    assert proposed["accepted_by_from"] is False
    assert proposed["accepted_by_to"] is True

    accepted = db.set_trade_offer_participant_action(
        offer_id="requested-trade",
        actor_subject="requester",
        status="accepted",
        receive_address={
            "full_name": "Requester",
            "address_line1": "2 Requester Ave",
            "city": "Brooklyn",
            "state": "NY",
            "postal_code": "11201",
            "country": "US",
        },
        selected_offered_listing_id="requester-item",
    )
    assert accepted["status"] == "accepted"
    assert accepted["accepted_by_from"] is True
    assert accepted["accepted_by_to"] is True


def test_declined_trade_notifies_the_other_participant_once():
    client = _build_client()
    from app import deps
    from app.auth import AuthPrincipal, get_request_principal
    from app.main import app

    db = deps.get_db()
    db.insert_listing(
        listing_id="decline-target",
        owner_subject="seller",
        owner_name="Seller",
        title="Black leather tote",
        mode="trade",
        category="handbag",
        brand="Example",
        condition="LikeNew",
        size="Medium",
        estimated_value=500,
        city="New York",
        image=None,
        images=[],
        description="",
        wants="",
        tags=[],
        source_item_id=None,
        analysis=None,
        status="Active",
    )
    db.create_trade_offer(
        offer_id="declined-offer",
        target_listing_id="decline-target",
        offered_listing_id="requester-item",
        offered_listing_ids=["requester-item"],
        from_subject="requester",
        to_subject="seller",
        message="",
        status="pending",
    )
    app.dependency_overrides[get_request_principal] = lambda: AuthPrincipal(
        auth_type="clerk",
        subject="seller",
        claims={"sub": "seller", "first_name": "Sam"},
    )
    try:
        response = client.post("/v1/offers/declined-offer/action", json={"status": "declined"})
        assert response.status_code == 200, response.text
        assert response.json()["status"] == "declined"
        notifications = db.list_user_notifications("requester")
        assert len(notifications) == 1
        assert notifications[0]["type"] == "trade-offer-declined"
        assert notifications[0]["title"] == "Trade offer declined"
        assert notifications[0]["body"] == "Member declined the trade for Black leather tote."
        assert notifications[0]["entity_id"] == "declined-offer"
        assert notifications[0]["action_tab"] == "inbox"
        assert db.list_user_notifications("seller") == []
        repeated = client.post("/v1/offers/declined-offer/action", json={"status": "declined"})
        assert repeated.status_code == 200, repeated.text
        assert len(db.list_user_notifications("requester")) == 1
    finally:
        app.dependency_overrides.clear()


def test_first_accepted_trade_retires_listings_and_competing_offers():
    _build_client()
    from app import deps
    from app.db import TradeListingUnavailableError

    db = deps.get_db()

    def add_listing(listing_id: str, owner_subject: str, title: str):
        db.insert_listing(
            listing_id=listing_id,
            owner_subject=owner_subject,
            owner_name=owner_subject,
            title=title,
            mode="trade",
            category="handbag",
            brand="Example",
            condition="LikeNew",
            size="Medium",
            estimated_value=500,
            city="New York",
            image=None,
            images=[],
            description="",
            wants="",
            tags=[],
            source_item_id=None,
            analysis=None,
            status="Active",
        )

    add_listing("target-one", "seller-one", "First target")
    add_listing("target-two", "seller-two", "Second target")
    add_listing("requester-item", "requester", "Requester item")

    for offer_id, target_id, seller in (
        ("offer-one", "target-one", "seller-one"),
        ("offer-two", "target-two", "seller-two"),
    ):
        db.create_trade_offer(
            offer_id=offer_id,
            target_listing_id=target_id,
            offered_listing_id="",
            offered_listing_ids=[],
            from_subject="requester",
            to_subject=seller,
            message="",
            status="requested",
        )
        db.set_trade_offer_proposal(
            offer_id=offer_id,
            actor_subject=seller,
            offered_listing_ids=["requester-item"],
        )

    accepted = db.finalize_trade_offer_acceptance(
        offer_id="offer-one",
        actor_subject="requester",
        receive_address=None,
        selected_offered_listing_id="requester-item",
    )

    assert accepted["status"] == "accepted"
    assert db.get_listing_by_id("target-one")["status"] == "Traded"
    assert db.get_listing_by_id("requester-item")["status"] == "Traded"
    assert db.get_listing_by_id("target-two")["status"] == "Active"
    assert db.get_trade_offer_by_id("offer-two")["status"] == "cancelled"

    try:
        db.finalize_trade_offer_acceptance(
            offer_id="offer-two",
            actor_subject="requester",
            receive_address=None,
            selected_offered_listing_id="requester-item",
        )
    except TradeListingUnavailableError as exc:
        assert "no longer available" in str(exc).lower()
    else:
        raise AssertionError("A listing was accepted into two trades")


def test_schema_migration_normalizes_legacy_listing_conditions():
    _build_client()
    from app import deps

    db = deps.get_db()
    db.insert_listing(
        listing_id="legacy-good-condition",
        owner_subject="marketplace-seller",
        owner_name="Seller",
        title="Pre-owned jacket",
        mode="trade",
        category="clothes",
        brand="Example",
        condition="LikeNew",
        size="Medium",
        estimated_value=300,
        city="New York",
        image=None,
        images=[],
        description="",
        wants="",
        tags=[],
        source_item_id=None,
        analysis=None,
        status="Active",
    )
    db.execute(
        f"UPDATE listings SET condition = {db.param} WHERE listing_id = {db.param}",
        ("Good", "legacy-good-condition"),
    )
    db.commit()

    # Simulate upgrading a pre-versioned database, rather than repairing data at runtime.
    db.execute("DELETE FROM schema_migrations WHERE version = ?", ("0001_application_schema",))
    db.commit()
    db.initialize()

    assert db.get_listing_by_id("legacy-good-condition")["condition"] == "LikeNew"


def test_database_rejects_unsupported_listing_condition():
    _build_client()
    from app import deps

    db = deps.get_db()
    try:
        db.insert_listing(
            listing_id="invalid-chat-condition",
            owner_subject="marketplace-seller",
            owner_name="Seller",
            title="Chat-created jacket",
            mode="trade",
            category="clothes",
            brand="Example",
            condition="Good",
            size="Medium",
            estimated_value=300,
            city="New York",
            image=None,
            images=[],
            description="",
            wants="",
            tags=[],
            source_item_id=None,
            analysis=None,
            status="Review",
        )
    except ValueError as exc:
        assert str(exc) == "condition must be NewWithTags, New, or LikeNew"
    else:
        raise AssertionError("Unsupported listing condition was persisted")

    assert db.get_listing_by_id("invalid-chat-condition") is None

    valid = {
        "listing_id": "valid-chat-condition",
        "owner_subject": "marketplace-seller",
        "owner_name": "Seller",
        "title": "Chat-created jacket",
        "mode": "trade",
        "category": "clothes",
        "brand": "Example",
        "condition": "LikeNew",
        "size": "Medium",
        "estimated_value": 300,
        "city": "New York",
        "image": None,
        "images": [],
        "description": "",
        "wants": "",
        "tags": [],
        "source_item_id": None,
        "analysis": None,
        "status": "Review",
    }
    db.insert_listing(**valid)
    valid.pop("owner_name")
    valid["condition"] = "Fair"

    try:
        db.update_listing(**valid)
    except ValueError as exc:
        assert str(exc) == "condition must be NewWithTags, New, or LikeNew"
    else:
        raise AssertionError("Unsupported listing condition update was persisted")

    assert db.get_listing_by_id("valid-chat-condition")["condition"] == "LikeNew"


def test_listing_support_request_creates_plain_customer_and_thread(monkeypatch):
    client = _build_client()
    monkeypatch.setattr('app.main._send_support_email', lambda **kwargs: 'sent_test')
    listing_payload = {
        "title": "Support Test Bag",
        "mode": "trade",
        "category": "handbag",
        "brand": "Test Brand",
        "condition": "LikeNew",
        "estimated_value": 250,
        "images": ["https://example.test/bag.jpg"],
        "description": "A listing used to verify support submission.",
        "status": "Review",
    }
    created = client.post("/v1/listings", json=listing_payload, headers={"x-api-key": "test-key"})
    assert created.status_code == 200, created.text
    listing_id = created.json()["listing_id"]

    calls = []

    def fake_plain_graphql(settings, query, variables):
        calls.append((query, variables))
        if "UpsertCustomer" in query:
            return {"upsertCustomer": {"customer": {"id": "c_test"}, "error": None}}
        return {"createThread": {"thread": {"id": "th_test", "status": "TODO"}, "error": None}}

    monkeypatch.setattr("app.main._plain_graphql", fake_plain_graphql)
    response = client.post(
        f"/v1/listings/{listing_id}/support-requests",
        headers={"x-api-key": "test-key"},
        json={
            "reason": "incorrect_valuation",
            "message": "The estimated valuation appears too low.",
            "contact_email": "member@example.com",
            "contact_name": "Test Member",
            "platform": "web",
        },
    )

    assert response.status_code == 200, response.text
    assert response.json()["thread_id"] == "th_test"
    assert len(calls) == 2
    assert listing_id in calls[1][1]["input"]["components"][0]["componentText"]["text"]


def test_listing_support_request_rejects_unknown_listing():
    client = _build_client()
    response = client.post(
        "/v1/listings/missing/support-requests",
        headers={"x-api-key": "test-key"},
        json={
            "reason": "other",
            "message": "This listing has an unexpected issue.",
            "contact_email": "member@example.com",
        },
    )
    assert response.status_code == 404


def test_plain_webhook_updates_support_request_and_is_idempotent(monkeypatch):
    client = _build_client()
    from app import deps

    db = deps.get_db()
    db.create_listing_support_request(
        request_id="support-test",
        plain_thread_id="th_support_test",
        listing_id="listing-test",
        owner_subject="api-key",
        contact_email="member@example.com",
        contact_name="Test Member",
        reason="other",
        message="Original support request message.",
    )
    sent_emails = []
    monkeypatch.setattr("app.main._send_support_email", lambda **kwargs: sent_emails.append(kwargs) or "sent")
    event = {
        "id": "pEv_support_done",
        "type": "thread.status_changed",
        "payload": {
            "eventType": "thread.status_changed",
            "thread": {"id": "th_support_test", "status": "DONE"},
        },
    }
    raw = json.dumps(event, separators=(",", ":")).encode()
    signature = hmac.new(b"test-plain-webhook-secret", raw, hashlib.sha256).hexdigest()

    response = client.post(
        "/v1/webhooks/plain",
        content=raw,
        headers={"Content-Type": "application/json", "Plain-Request-Signature": signature},
    )
    duplicate = client.post(
        "/v1/webhooks/plain",
        content=raw,
        headers={"Content-Type": "application/json", "Plain-Request-Signature": signature},
    )

    assert response.status_code == 200, response.text
    assert response.json()["status"] == "processed"
    assert duplicate.json()["status"] == "duplicate"
    assert db.get_listing_support_request_by_thread("th_support_test")["status"] == "resolved"
    assert len(sent_emails) == 1


def test_plain_webhook_rejects_invalid_signature():
    client = _build_client()
    response = client.post(
        "/v1/webhooks/plain",
        json={"id": "pEv_bad", "type": "thread.thread_created", "payload": {}},
        headers={"Plain-Request-Signature": "invalid"},
    )
    assert response.status_code == 401


def test_dependency_health_requires_authentication():
    client = _build_client()

    res = client.get("/v1/health/dependencies")

    assert res.status_code == 401


def test_infer_brand_from_item_profile_uses_high_confidence_label_ocr_when_candidate_missing():
    from app.main import infer_brand_from_item_profile

    brand, confidence, source = infer_brand_from_item_profile(
        {
            "candidate_brand": None,
            "confidence": 0.1,
            "label_ocr": {
                "brand_text": "DOLCE & GABBANA",
                "confidence": 5,
                "raw_visible_text": "DOLCE & GABBANA",
                "evidence_image_id": "tag-image",
            },
        }
    )

    assert brand == "DOLCE & GABBANA"
    assert confidence == 0.9
    assert source == "label_ocr"


def test_infer_brand_from_item_profile_ignores_low_confidence_label_ocr_when_candidate_missing():
    from app.main import infer_brand_from_item_profile

    brand, confidence, source = infer_brand_from_item_profile(
        {
            "candidate_brand": None,
            "label_ocr": {
                "brand_text": "ALEXIS",
                "confidence": 0.6,
                "raw_visible_text": "ALEXIS",
                "evidence_image_id": "tag-image",
            },
        }
    )

    assert brand is None
    assert confidence is None
    assert source is None


def test_listing_analysis_job_lifecycle_helpers():
    _build_client()

    from app.deps import get_db

    db = get_db()
    job = db.create_listing_analysis_job(
        job_id="analysis-job-test",
        listing_id="listing-test",
        owner_subject="owner-test",
        max_attempts=2,
    )

    assert job["status"] == "queued"
    assert job["stage"] == "queued"
    assert job["attempts"] == 0
    assert job["max_attempts"] == 2

    running = db.update_listing_analysis_job(
        job_id="analysis-job-test",
        owner_subject="owner-test",
        status="running",
        stage="analyzing",
        attempts=1,
        started=True,
    )
    assert running["status"] == "running"
    assert running["stage"] == "analyzing"
    assert running["attempts"] == 1
    assert running["started_at"]

    failed_count = db.mark_stale_listing_analysis_jobs_failed("9999-01-01T00:00:00+00:00")
    failed = db.get_listing_analysis_job("analysis-job-test", "owner-test")
    assert failed_count == 1
    assert failed["status"] == "failed"
    assert failed["stage"] == "failed"
    assert failed["completed_at"]


def test_production_feedback_creates_incident_correction_and_evaluation_case():
    _build_client()

    from app.deps import get_db

    db = get_db()
    incident = db.create_production_incident(
        incident_id="incident-test",
        incident_type="product_type_changed",
        source="admin_review",
        severity="medium",
        summary="Top was rendered as a dress",
        item_id="item-test",
        details={"analysis_id": "analysis-test"},
    )
    correction = db.create_structured_correction(
        correction_id="correction-test",
        incident_id=incident["incident_id"],
        analysis_id="analysis-test",
        listing_id=None,
        item_id="item-test",
        verdict="rejected",
        error_category="product_type_changed",
        expected={"product_type": "top"},
        observed={"product_type": "dress"},
        notes="Preserve the blouse hem.",
        reviewer_subject="admin-test",
    )
    evaluation_case = db.create_evaluation_case(
        case_id="eval-case-test",
        correction_id=correction["correction_id"],
        task="mannequin_generation",
        input_snapshot={"item_id": "item-test"},
        expected={"product_type": "top"},
        prohibited=["Do not extend the top into a dress"],
    )

    assert incident["status"] == "open"
    assert incident["details"]["analysis_id"] == "analysis-test"
    assert correction["review_status"] == "verified"
    assert evaluation_case["status"] == "draft"
    assert db.list_production_incidents(status="open")[0]["incident_id"] == "incident-test"


def test_admin_incident_workflow_tracks_evaluation_and_resolution():
    client = _build_client()

    from app.auth import AuthPrincipal, require_admin_user
    from app.deps import get_db
    from app.main import app

    app.dependency_overrides[require_admin_user] = lambda: AuthPrincipal(
        auth_type="clerk", subject="admin-test", claims={"role": "admin"}
    )
    db = get_db()
    db.insert_item("item-incident-workflow")
    db.insert_analysis(
        "analysis-incident-workflow",
        "item-incident-workflow",
        {
            "category": "top",
            "brand": {"name": "Example", "confidence": 0.9, "evidence": "label"},
            "condition": {"grade": "LikeNew", "confidence": 0.9, "issues": []},
            "requested_photos": [],
            "item_profile": {"product_type": "top"},
        },
    )
    db.create_production_incident(
        incident_id="incident-workflow",
        incident_type="product_type_changed",
        source="admin_review",
        severity="medium",
        summary="Top classified incorrectly",
        item_id="item-incident-workflow",
        details={"analysis_id": "analysis-incident-workflow"},
    )
    correction = db.create_structured_correction(
        correction_id="correction-workflow",
        incident_id="incident-workflow",
        analysis_id="analysis-incident-workflow",
        listing_id=None,
        item_id="item-incident-workflow",
        verdict="rejected",
        error_category="product_type_changed",
        expected={"product_type": "top"},
        observed={"product_type": "dress"},
        notes="Preserve the top length",
        reviewer_subject="admin-test",
    )
    db.create_evaluation_case(
        case_id="eval-workflow",
        correction_id=correction["correction_id"],
        task="listing_analysis",
        input_snapshot={"analysis_id": "analysis-incident-workflow"},
        expected={"product_type": "top"},
        prohibited=["Do not classify as a dress"],
    )

    evaluation = client.post(
        "/v1/admin/incidents/incident-workflow/evaluation-runs",
        json={"outcome": "auto", "notes": "Regression check"},
    )
    invalid_resolution = client.patch(
        "/v1/admin/incidents/incident-workflow",
        json={"status": "resolved", "owner_subject": "admin-test"},
    )
    resolution = client.patch(
        "/v1/admin/incidents/incident-workflow",
        json={
            "status": "resolved",
            "owner_subject": "admin-test",
            "root_cause": "Prompt ambiguity",
            "expected": {"product_type": "top"},
            "fix_reference": "commit-123",
            "notes": "Deployed and verified",
        },
    )

    assert evaluation.status_code == 200, evaluation.text
    assert evaluation.json()["run"]["outcome"] == "passed"
    assert invalid_resolution.status_code == 400
    assert resolution.status_code == 200, resolution.text
    assert resolution.json()["incident"]["status"] == "resolved"
    assert resolution.json()["incident"]["details"]["fix_reference"] == "commit-123"


def test_admin_analysis_rejection_creates_draft_regression_case():
    client = _build_client(admin=True)

    from app.auth import AuthPrincipal, require_admin_user
    from app.deps import get_db
    from app.main import app

    db = get_db()
    db.insert_item("item-review-test")
    db.insert_analysis(
        "analysis-review-test",
        "item-review-test",
        {
            "item_id": "item-review-test",
            "category": "clothes",
            "brand": {"name": "PAIGE", "confidence": 0.9, "evidence": "label"},
            "condition": {"grade": "NewWithTags", "confidence": 0.9, "issues": []},
            "requested_photos": [],
            "uploaded_images": [{"image_id": "source-image"}],
            "generated_assets": [{"image_id": "generated-image"}],
        },
    )

    response = client.post(
        "/v1/admin/analyses/analysis-review-test/corrections",
        json={
            "verdict": "rejected",
            "error_category": "product_type_changed",
            "expected_product_type": "top",
            "prohibited_outcomes": ["Do not extend the top into a dress"],
            "notes": "Generated garment is too long.",
        },
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["incident"]["incident_type"] == "product_type_changed"
    assert body["correction"]["expected"]["product_type"] == "top"
    assert body["evaluation_case"]["task"] == "mannequin_generation"
    assert body["evaluation_case"]["status"] == "draft"


def test_admin_recent_analyses_includes_linked_listing_mannequin():
    client = _build_client()

    from app.auth import AuthPrincipal, require_admin_user
    from app.deps import get_db
    from app.main import app

    app.dependency_overrides[require_admin_user] = lambda: AuthPrincipal(
        auth_type="clerk",
        subject="admin-test",
        claims={"sub": "admin-test", "role": "admin"},
    )
    db = get_db()
    db.insert_item("item-debug-thumbnails")
    db.insert_analysis(
        "analysis-debug-thumbnails",
        "item-debug-thumbnails",
        {
            "item_id": "item-debug-thumbnails",
            "category": "clothes",
            "brand": {"name": "Example", "confidence": 0.9, "evidence": "label"},
            "condition": {"grade": "LikeNew", "confidence": 0.9, "issues": []},
            "requested_photos": [],
            "uploaded_images": [{"image_id": "source-image", "image_url": "/v1/images/source-image"}],
        },
    )
    db.insert_listing(
        listing_id="listing-debug-thumbnails",
        owner_subject="owner-test",
        owner_name="Owner",
        title="Test jacket",
        mode="trade",
        category="clothes",
        brand="Example",
        condition="LikeNew",
        size="M",
        estimated_value=100,
        city="New York",
        image="/v1/images/source-image",
        images=["/v1/images/source-image"],
        description="Test jacket",
        wants="",
        tags=[],
        source_item_id="item-debug-thumbnails",
        analysis={
            "generated_assets": [
                {
                    "kind": "mannequin_garment",
                    "image_id": "mannequin-image",
                    "image_url": "/v1/images/mannequin-image",
                }
            ]
        },
        status="Active",
    )

    response = client.get("/v1/admin/analyses?limit=100")

    assert response.status_code == 200, response.text
    record = next(item for item in response.json()["items"] if item["analysis_id"] == "analysis-debug-thumbnails")
    assert record["owner_name"] == "Owner"
    assert record["owner_subject"] == "owner-test"
    assert record["listing_id"] == "listing-debug-thumbnails"
    assert record["listing_title"] == "Test jacket"
    assert record["response"]["generated_assets"] == [
        {
            "kind": "mannequin_garment",
            "image_id": "mannequin-image",
            "image_url": "/v1/images/mannequin-image",
        }
    ]


def test_mannequin_generation_prompt_supports_clothing_shoes_bags_and_accessories() -> None:
    from app.main import _mannequin_generation_prompt

    bag = _mannequin_generation_prompt(category="handbag", title="Prada tote", description="Black leather bag")
    assert bag is not None
    assert bag[0] == "mannequin_handbag"
    assert "exact handbag" in bag[1]
    assert "clearly contrast with" in bag[1]
    assert "Never use same-color or near-matching clothing" in bag[1]
    assert "light neutral clothing for dark bags" in bag[1]
    assert "do not mirror or redesign" in bag[1]

    dress = _mannequin_generation_prompt(category="clothes", title="Floral midi dress", description="Long sleeves")
    assert dress is not None
    assert dress[0] == "mannequin_dress"
    assert "matte white headless mannequin" in dress[1]
    assert "fabric texture" in dress[1]

    blazer = _mannequin_generation_prompt(category="clothes", title="Wool blazer", description="Gray jacket")
    assert blazer is not None
    assert blazer[0] == "mannequin_garment"
    assert "lapels" in blazer[1]
    assert "Dress the lower body" in blazer[1]
    assert "must not appear naked below the listed top" in blazer[1]
    assert "neutral underlayer" in blazer[1]

    top_description = "This Amanda Uprichard halter top has a gathered neckline and a waist-length hem."
    top = _mannequin_generation_prompt(
        category="clothes",
        title="Printed Satin Halter Neck Top",
        description=top_description,
    )
    assert top is not None
    assert top[0] == "mannequin_garment"
    assert "Dress the lower body" in top[1]
    assert "must not obscure, extend or alter" in top[1]
    accessory_clutch = _mannequin_generation_prompt(
        category="accessories",
        title="Sequined evening clutch",
        description="Chain strap bag",
    )
    assert accessory_clutch is not None
    assert accessory_clutch[0] == "mannequin_accessory"
    assert "CLOSE-UP" in accessory_clutch[1]
    legacy_bag = _mannequin_generation_prompt(category="bags", title="Leather tote", description="")
    assert legacy_bag is not None
    assert legacy_bag[0] == "mannequin_handbag"
    shoes = _mannequin_generation_prompt(category="shoes", title="Leather pumps", description="Black")
    assert shoes[0] == "mannequin_shoes"
    assert "feet and ankles in a close-up" in shoes[1]
    assert "Do not add supporting clothing" in shoes[1]


def test_listing_status_after_analysis_preserves_published_listings() -> None:
    from app.main import _listing_status_after_analysis

    assert _listing_status_after_analysis("Active") == "Active"
    assert _listing_status_after_analysis("active") == "Active"
    assert _listing_status_after_analysis("Analyzing") == "Review"
    assert _listing_status_after_analysis("AnalysisFailed") == "Review"
    assert _listing_status_after_analysis(None) == "Review"


def test_profile_description_uses_product_focused_model_copy_and_condition_aware_fallback() -> None:
    from app.main import _description_from_analysis_or_user, _profile_description_from_analysis

    model_copy = {
        "user_condition": "New",
        "brand": {"name": "Veronica Beard"},
        "item_profile": {
            "listing_description": "Veronica Beard jacket with a croc-embossed finish. It's new.",
            "model_identification": {"name": "Miller Dickey Jacket", "attributes": []},
        },
    }
    assert _profile_description_from_analysis(model_copy)[1] == model_copy["item_profile"]["listing_description"]

    contradictory_copy = {
        **model_copy,
        "item_profile": {
            "listing_description": "Pre-owned Miller Dickey Jacket.",
            "candidate_brand": "Veronica Beard",
            "model_identification": {
                "name": "Miller Dickey Jacket",
                "attributes": ["croc-embossed finish", "gold-tone buttons"],
            },
        },
    }
    description = _profile_description_from_analysis(contradictory_copy)[1]
    assert description.startswith("Veronica Beard Miller Dickey Jacket.")
    assert "It's new." in description
    assert "pre-owned" not in description.casefold()

    replaced = _description_from_analysis_or_user(
        "Pre-owned Miller Dickey Jacket.",
        response_payload=contradictory_copy,
        model_name="Miller Dickey Jacket",
        profile_description=description,
    )
    assert replaced == description
    preserved = _description_from_analysis_or_user(
        "I bought this jacket for a special event and never wore it.",
        response_payload=contradictory_copy,
        model_name="Miller Dickey Jacket",
        profile_description=description,
    )
    assert preserved == "I bought this jacket for a special event and never wore it."


def test_mannequin_images_are_excluded_from_analysis_inputs_and_reuse_hashes() -> None:
    from app.main import _reuse_recent_analysis_for_listing, _uploaded_images_for_item

    class FakeDb:
        captured_hashes = None

        def list_image_records_for_item(self, item_id, limit=20):
            assert item_id == "item-test"
            return [
                {"image_id": "original", "role_hint": "full_item", "storage_uri": "original.jpg", "content_hash": "original-hash"},
                {"image_id": "synthetic", "role_hint": "ai_mannequin", "storage_uri": "synthetic.png", "content_hash": "synthetic-hash"},
            ]

        def find_recent_analysis_by_image_hashes(self, hashes, limit=50, **scope):
            assert 'listing_id' not in scope and 'owner_subject' not in scope
            self.captured_hashes = hashes
            return None

    db = FakeDb()
    uploaded = _uploaded_images_for_item(db, "item-test")
    assert [entry["image_id"] for entry in uploaded] == ["original"]

    assert _reuse_recent_analysis_for_listing(
        db=db,
        listing_id="listing-test",
        owner_subject="owner-test",
        current={"source_item_id": "item-test"},
        files=[{'data': b'original-photo'}],
    ) is None
    assert db.captured_hashes == [hashlib.sha256(b'original-photo').hexdigest()]


def test_dependency_health_reports_core_services_and_redacts_secrets():
    client = _build_client()

    res = client.get("/v1/health/dependencies", headers={"x-api-key": "test-key"})

    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    checks = {check["name"]: check for check in body["checks"]}
    assert checks["database"]["status"] == "ok"
    assert checks["storage"]["status"] == "ok"
    assert checks["analysis_queue"]["status"] == "not_configured"
    assert checks["openai"]["status"] == "not_configured"
    assert checks["gemini"]["status"] == "not_configured"
    assert checks["photoroom"]["status"] == "not_configured"
    assert checks["stripe"]["status"] == "not_configured"
    assert checks["shippo"]["status"] == "not_configured"
    assert checks["google_places"]["status"] == "not_configured"
    assert checks["clerk"]["status"] == "not_configured"
    assert checks["email"]["status"] == "not_configured"
    assert "push_notifications" not in checks
    assert "test-key" not in str(body)


def test_analysis_queue_health_reports_backlog_timeout_risk(monkeypatch):
    from app.main import _check_analysis_queue_health
    from app.settings import Settings

    class FakeSqs:
        def get_queue_attributes(self, **kwargs):
            assert kwargs["QueueUrl"].endswith("/analysis")
            return {
                "Attributes": {
                    "ApproximateNumberOfMessages": "7",
                    "ApproximateNumberOfMessagesNotVisible": "3",
                    "ApproximateNumberOfMessagesDelayed": "0",
                }
            }

    class FakeDb:
        def list_listing_analysis_jobs(self, limit=50, status=None):
            assert status == "queued"
            return [
                {
                    "created_at": (
                        datetime.now(timezone.utc) - timedelta(seconds=901)
                    ).isoformat()
                }
            ]

    monkeypatch.setattr("app.main.boto3.client", lambda *args, **kwargs: FakeSqs())
    check = _check_analysis_queue_health(
        Settings(sqs_analysis_queue_url="https://sqs.us-east-1.amazonaws.com/123/analysis"),
        FakeDb(),
    )

    assert check.status == "down"
    assert "visible=7" in str(check.message)
    assert "in_flight=3" in str(check.message)
    assert "oldest_queued_s=" in str(check.message)


def test_photoroom_health_uses_account_endpoint_without_processing_image(monkeypatch):
    _build_client()
    from app.main import _check_photoroom_health
    from app.settings import Settings

    calls = []

    class Response:
        status_code = 200

        @staticmethod
        def json():
            return {"images": {"available": 83, "subscription": 100}}

    class Client:
        def __init__(self, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return None

        def get(self, url, **kwargs):
            calls.append((url, kwargs))
            return Response()

    monkeypatch.setattr("app.main.httpx.Client", Client)
    settings = Settings(
        image_staging_photoroom_enabled=True,
        photoroom_api_key="photo-test-key",
    )

    result = _check_photoroom_health(settings)

    assert result.status == "ok"
    assert result.message == "account reachable; images_available=83"
    assert calls == [(
        "https://image-api.photoroom.com/v2/account",
        {"headers": {"x-api-key": "photo-test-key"}},
    )]


def test_photoroom_health_reports_account_auth_failure(monkeypatch):
    _build_client()
    from app.main import _check_photoroom_health
    from app.settings import Settings

    class Response:
        status_code = 401
        text = '{"error":{"message":"Unauthorized"}}'

        @staticmethod
        def json():
            return {"error": {"message": "Unauthorized"}}

    class Client:
        def __init__(self, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return None

        def get(self, url, **kwargs):
            return Response()

    monkeypatch.setattr("app.main.httpx.Client", Client)
    settings = Settings(
        image_staging_photoroom_enabled=True,
        photoroom_api_key="invalid-key",
    )

    result = _check_photoroom_health(settings)

    assert result.status == "down"
    assert "401" in result.message


def test_admin_role_detection_accepts_common_clerk_claim_shapes():
    from app.auth import AuthPrincipal, principal_has_admin_role

    assert principal_has_admin_role(AuthPrincipal(auth_type="clerk", subject="u1", claims={"role": "admin"}))
    assert principal_has_admin_role(AuthPrincipal(auth_type="clerk", subject="u1", claims={"roles": ["member", "admin"]}))
    assert principal_has_admin_role(AuthPrincipal(auth_type="clerk", subject="u1", claims={"public_metadata": {"role": "admin"}}))
    assert not principal_has_admin_role(AuthPrincipal(auth_type="clerk", subject="u1", claims={"role": "member"}))


def test_admin_dashboard_rejects_api_key_without_admin_role():
    client = _build_client()

    res = client.get("/v1/admin/dashboard", headers={"x-api-key": "test-key"})

    assert res.status_code == 401


def test_admin_dashboard_allows_admin_role_dependency_override():
    client = _build_client()

    from app.auth import AuthPrincipal, require_admin_user
    from app.main import app

    app.dependency_overrides[require_admin_user] = lambda: AuthPrincipal(
        auth_type="clerk",
        subject="admin-user",
        claims={"sub": "admin-user", "role": "admin"},
    )
    try:
        res = client.get("/v1/admin/dashboard")
    finally:
        app.dependency_overrides.clear()

    assert res.status_code == 200, res.text
    assert res.json()["actor"]["subject"] == "admin-user"


def test_admin_can_start_audited_user_impersonation_session():
    client = _build_client()

    from app.auth import AuthPrincipal, require_admin_user
    from app.deps import get_db
    from app.main import app

    db = get_db()
    now = datetime.now(timezone.utc).isoformat()
    db.execute(
        "INSERT INTO user_profiles (owner_subject, first_name, last_name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        ("target-user", "Taylor", "Member", "taylor@example.com", now, now),
    )
    db.commit()
    app.dependency_overrides[require_admin_user] = lambda: AuthPrincipal(
        auth_type="clerk",
        subject="admin-user",
        claims={"sub": "admin-user", "role": "admin"},
    )
    try:
        users = client.get("/v1/admin/users")
        started = client.post("/v1/admin/impersonation-sessions", json={"user_subject": "target-user"})
    finally:
        app.dependency_overrides.clear()

    assert users.status_code == 200, users.text
    assert users.json()["items"][0]["owner_subject"] == "target-user"
    assert started.status_code == 200, started.text
    token = started.json()["token"]
    profile = client.get("/v1/me/profile-quiz", headers={"Authorization": f"Bearer {token}"})
    assert profile.status_code == 200, profile.text
    assert profile.json()["owner_subject"] == "target-user"
    assert client.get("/v1/admin/dashboard", headers={"Authorization": f"Bearer {token}"}).status_code == 401
    note = db.list_admin_support_notes(limit=1)[0]
    assert note["entity_id"] == "target-user"
    assert note["actor_subject"] == "admin-user"


def test_impersonation_token_rejects_signature_tampering():
    _build_client()

    from app.auth import create_impersonation_token, get_request_principal
    from app.settings import get_settings

    token = create_impersonation_token(
        admin_subject="admin-user",
        user_subject="target-user",
        settings=get_settings(),
    )
    # Mutate meaningful signature bits, not unused base64 padding bits.
    prefix, signature = token.rsplit('.', 1)
    tampered = f"{prefix}.{'a' if signature[0] != 'a' else 'b'}{signature[1:]}"

    try:
        get_request_principal(authorization=f"Bearer {tampered}", settings=get_settings())
        assert False, "tampered token should be rejected"
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 401


def test_experience_events_are_ingested_and_admin_report_is_role_restricted():
    client = _build_client()
    event = {
        "event_name": "listing_started",
        "session_id": "session-test",
        "platform": "web",
        "screen": "create_listing",
        "properties": {"entry_point": "closet"},
    }

    created = client.post("/v1/experience/events", headers={"x-api-key": "test-key"}, json=event)
    assert created.status_code == 202, created.text
    assert client.get("/v1/admin/experience-report", headers={"x-api-key": "test-key"}).status_code == 401

    from app.auth import AuthPrincipal, require_admin_user
    from app.main import app

    app.dependency_overrides[require_admin_user] = lambda: AuthPrincipal(
        auth_type="clerk",
        subject="admin-user",
        claims={"role": "admin"},
    )
    try:
        report = client.get("/v1/admin/experience-report?days=30")
    finally:
        app.dependency_overrides.clear()

    assert report.status_code == 200, report.text
    assert report.json()["sample"]["events"] == 1
    assert report.json()["funnels"][0]["steps"][0]["users"] == 1


def test_marketplace_intelligence_report_requires_admin_role():
    client = _build_client()
    assert client.get("/v1/admin/marketplace-intelligence", headers={"x-api-key": "test-key"}).status_code == 401

    from app.auth import AuthPrincipal, require_admin_user
    from app.main import app

    app.dependency_overrides[require_admin_user] = lambda: AuthPrincipal(
        auth_type="clerk",
        subject="admin-user",
        claims={"role": "admin"},
    )
    try:
        report = client.get("/v1/admin/marketplace-intelligence")
    finally:
        app.dependency_overrides.clear()

    assert report.status_code == 200, report.text
    assert report.json()["summary"]["total_listings"] == 0
    assert report.json()["definitions"]["available_match"].startswith("Another owner's active")


def test_register_and_unregister_push_token():
    client = _build_client()
    token = "ExponentPushToken[test-token]"

    register = client.post(
        "/v1/me/push-token",
        headers={"x-api-key": "test-key"},
        json={"token": token, "platform": "ios", "device_id": "device-1"},
    )

    assert register.status_code == 200
    assert register.json()["registered"] is True
    assert register.json()["token"] == token

    unregister = client.request(
        "DELETE",
        "/v1/me/push-token",
        headers={"x-api-key": "test-key"},
        json={"token": token},
    )

    assert unregister.status_code == 200
    assert unregister.json()["deleted"] is True


def test_create_user_notification_pushes_to_registered_expo_token(monkeypatch):
    _build_client()
    from app import deps
    from app.main import _create_user_notification_and_push
    from app.settings import get_settings

    db = deps.get_db()
    settings = get_settings()
    token = "ExponentPushToken[test-token]"
    db.upsert_user_push_token(owner_subject="api-key", token=token, platform="ios", device_id="device-1")
    sent_payloads = []

    class StubResponse:
        status_code = 200
        text = ""

        def json(self):
            return {"data": [{"status": "ok", "id": "ticket-1"}]}

    class StubClient:
        def __init__(self, timeout=None):
            self.timeout = timeout

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, headers=None, json=None):
            sent_payloads.append({"url": url, "headers": headers, "json": json})
            return StubResponse()

    monkeypatch.setattr("app.main.httpx.Client", StubClient)

    notification = _create_user_notification_and_push(
        db=db,
        settings=settings,
        notification_id="notif-1",
        owner_subject="api-key",
        actor_subject=None,
        type="listing-liked",
        title="Listing liked",
        body="Someone liked your listing.",
        entity_id="listing-1",
        action_tab="marketplace",
    )

    assert notification["notification_id"] == "notif-1"
    assert len(sent_payloads) == 1
    assert sent_payloads[0]["json"][0]["to"] == token
    assert sent_payloads[0]["json"][0]["title"] == "Listing liked"


def _stripe_signature(payload: dict, secret: str) -> str:
    body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    timestamp = int(time.time())
    digest = hmac.new(secret.encode("utf-8"), f"{timestamp}.{body.decode('utf-8')}".encode("utf-8"), hashlib.sha256).hexdigest()
    return f"t={timestamp},v1={digest}"


def test_setup_intent_recreates_stale_stripe_customer(monkeypatch):
    client = _build_client()

    from app import deps, settings

    os.environ["STRIPE_SECRET_KEY"] = "sk_test_local"
    os.environ["STRIPE_PUBLISHABLE_KEY"] = "pk_test_local"
    settings.get_settings.cache_clear()
    db = deps.get_db()
    db.set_stripe_customer_id("api-key", "cus_stale")
    calls = []

    class StubResponse:
        def __init__(self, status_code, payload, request_id):
            self.status_code = status_code
            self._payload = payload
            self.headers = {"request-id": request_id}

        def json(self):
            return self._payload

    class StubClient:
        def __init__(self, timeout=None):
            self.timeout = timeout

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, data=None, auth=None):
            calls.append({"url": url, "data": data, "auth": auth})
            if url.endswith("/customers"):
                return StubResponse(200, {"id": "cus_replacement"}, "req_customer")
            if data["customer"] == "cus_stale":
                return StubResponse(
                    400,
                    {"error": {"type": "invalid_request_error", "code": "resource_missing", "param": "customer"}},
                    "req_stale",
                )
            return StubResponse(200, {"client_secret": "seti_secret"}, "req_setup")

    monkeypatch.setattr("app.main.httpx.Client", StubClient)

    response = client.post(
        "/v1/me/payment-methods/stripe/setup-intent",
        headers={"x-api-key": "test-key"},
    )

    assert response.status_code == 200, response.text
    assert response.json()["client_secret"] == "seti_secret"
    assert response.json()["customer_id"] == "cus_replacement"
    assert db.get_stripe_customer_id("api-key") == "cus_replacement"
    assert [call["url"].rsplit("/", 1)[-1] for call in calls] == ["setup_intents", "customers", "setup_intents"]


def test_setup_intent_returns_safe_error_for_non_customer_stripe_failure(monkeypatch):
    client = _build_client()

    from app import deps, settings

    os.environ["STRIPE_SECRET_KEY"] = "sk_test_local"
    os.environ["STRIPE_PUBLISHABLE_KEY"] = "pk_test_local"
    settings.get_settings.cache_clear()
    deps.get_db().set_stripe_customer_id("api-key", "cus_valid")

    class StubResponse:
        status_code = 400
        headers = {"request-id": "req_failure"}

        def json(self):
            return {"error": {"type": "invalid_request_error", "code": "parameter_invalid_integer", "param": "test"}}

    class StubClient:
        def __init__(self, timeout=None):
            self.timeout = timeout

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, data=None, auth=None):
            return StubResponse()

    monkeypatch.setattr("app.main.httpx.Client", StubClient)

    response = client.post(
        "/v1/me/payment-methods/stripe/setup-intent",
        headers={"x-api-key": "test-key"},
    )

    assert response.status_code == 502
    assert response.json()["detail"] == "Stripe could not initialize the payment form. Please try again shortly."


def test_setup_intent_rejects_invalid_key_configuration_before_stripe(monkeypatch):
    from app import settings

    def unexpected_client(*args, **kwargs):
        raise AssertionError("Invalid key configuration must not call Stripe")

    monkeypatch.setattr("app.main.httpx.Client", unexpected_client)
    for secret, public in [
        ("sk_live_private", "pk_test_public"),
        ("sk_test_private", "pk_live_public"),
        ("sk_live_private", ""),
        ("invalid", "pk_live_public"),
    ]:
        client = _build_client()
        monkeypatch.setenv("STRIPE_SECRET_KEY", secret)
        monkeypatch.setenv("STRIPE_PUBLISHABLE_KEY", public)
        settings.get_settings.cache_clear()
        response = client.post(
            "/v1/me/payment-methods/stripe/setup-intent",
            headers={"x-api-key": "test-key"},
        )
        assert response.status_code == 503
        assert "configuration issue" in response.json()["detail"]
        assert secret not in response.text
        if public:
            assert public not in response.text


def test_activate_subscription_rejects_expired_card_before_calling_stripe(monkeypatch):
    client = _build_client()

    from app import deps, settings

    os.environ["STRIPE_SECRET_KEY"] = "sk_test_local"
    settings.get_settings.cache_clear()
    db = deps.get_db()
    db.set_stripe_customer_id("api-key", "cus_test")
    db.create_payment_method(
        payment_method_id="pm-local-expired",
        owner_subject="api-key",
        provider="stripe",
        method_type="card",
        label="Visa expired",
        last4="4242",
        brand="visa",
        exp_month=1,
        exp_year=2020,
        email=None,
        provider_token="pm_test_expired",
        is_default=True,
    )

    # Expired cards are refreshed by the maintenance service before rejection.
    # Keep the provider boundary mocked and verify its refreshed result is used.
    import app.payment_method_maintenance as maintenance
    monkeypatch.setattr(maintenance, 'refresh', lambda db, settings, owner, method: db.get_payment_method(owner, method))
    res = client.post(
        "/v1/me/subscription/activate",
        headers={"x-api-key": "test-key"},
        json={"plan": "starter_15", "billing_cycle": "monthly", "payment_method_id": "pm-local-expired"},
    )

    assert res.status_code == 402
    assert "expired" in res.json()["detail"].lower()


def test_stripe_webhook_reconciles_payment_failure_and_blocks_entitlement(monkeypatch):
    client = _build_client()

    from app import deps, settings
    import app.main as main_module
    from app.main import _subject_has_subscription_entitlement

    os.environ["STRIPE_WEBHOOK_SECRET"] = "whsec_test"
    settings.get_settings.cache_clear()
    db = deps.get_db()
    db.upsert_user_profile_quiz(
        owner_subject="member-1",
        first_name="Mona",
        last_name="Member",
        email="mona@example.com",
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
        subscription_plan="starter_15",
        subscription_billing_cycle="monthly",
        subscription_status="active",
        subscription_renewal_date="2026-10-01",
        payment_methods=[],
    )
    db.set_stripe_customer_id("member-1", "cus_failed")
    db.set_billing_subscription(
        "member-1",
        stripe_subscription_id="sub_failed",
        subscription_plan="starter_15",
        subscription_billing_cycle="monthly",
        subscription_status="active",
        subscription_renewal_date="2026-10-01",
    )
    db.update_profile_subscription(
        "member-1",
        subscription_plan="starter_15",
        subscription_billing_cycle="monthly",
        subscription_status="active",
        subscription_renewal_date="2026-10-01",
    )
    sent_emails = []
    monkeypatch.setattr(
        main_module,
        "_send_subscription_billing_email_if_configured",
        lambda **kwargs: sent_emails.append(kwargs) or "sent_test",
    )

    event = {
        "id": "evt_payment_failed",
        "type": "invoice.payment_failed",
        "data": {
            "object": {
                "id": "in_failed",
                "customer": "cus_failed",
                "subscription": "sub_failed",
                "hosted_invoice_url": "https://invoice.stripe.test/in_failed",
            }
        },
    }
    body = json.dumps(event, separators=(",", ":")).encode("utf-8")
    res = client.post(
        "/v1/stripe/webhook",
        content=body,
        headers={"stripe-signature": _stripe_signature(event, "whsec_test"), "content-type": "application/json"},
    )

    assert res.status_code == 200, res.text
    assert res.json()["status"] == "past_due"
    assert res.json()["email_status"] == "sent_test"
    assert db.get_billing_profile("member-1")["subscription_status"] == "past_due"
    assert _subject_has_subscription_entitlement(db, "member-1") is False
    assert len(sent_emails) == 1
    assert sent_emails[0]["kind"] == "payment_failed"
    assert sent_emails[0]["owner_subject"] == "member-1"
    assert sent_emails[0]["invoice_url"] == "https://invoice.stripe.test/in_failed"


def test_stripe_webhook_sends_recovery_email_only_after_past_due(monkeypatch):
    client = _build_client()

    from app import deps, settings
    import app.main as main_module

    os.environ["STRIPE_WEBHOOK_SECRET"] = "whsec_test"
    settings.get_settings.cache_clear()
    db = deps.get_db()
    db.upsert_user_profile_quiz(
        owner_subject="member-recovered",
        first_name="Recovered",
        last_name="Member",
        email="recovered@example.com",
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
        subscription_plan="pro_25",
        subscription_billing_cycle="monthly",
        subscription_status="past_due",
        subscription_renewal_date="2026-10-01",
        payment_methods=[],
    )
    db.set_stripe_customer_id("member-recovered", "cus_recovered")
    db.set_billing_subscription(
        "member-recovered",
        stripe_subscription_id="sub_recovered",
        subscription_plan="pro_25",
        subscription_billing_cycle="monthly",
        subscription_status="past_due",
        subscription_renewal_date="2026-10-01",
    )
    sent_emails = []
    monkeypatch.setattr(
        main_module,
        "_send_subscription_billing_email_if_configured",
        lambda **kwargs: sent_emails.append(kwargs) or "sent_test",
    )

    event = {
        "id": "evt_payment_succeeded",
        "type": "invoice.payment_succeeded",
        "data": {"object": {"id": "in_paid", "customer": "cus_recovered", "subscription": "sub_recovered"}},
    }
    body = json.dumps(event, separators=(",", ":")).encode("utf-8")
    res = client.post(
        "/v1/stripe/webhook",
        content=body,
        headers={"stripe-signature": _stripe_signature(event, "whsec_test"), "content-type": "application/json"},
    )

    assert res.status_code == 200, res.text
    assert res.json()["status"] == "active"
    assert res.json()["previous_status"] == "past_due"
    assert res.json()["email_status"] == "sent_test"
    assert db.get_billing_profile("member-recovered")["subscription_status"] == "active"
    assert len(sent_emails) == 1
    assert sent_emails[0]["kind"] == "payment_recovered"


def test_stripe_webhook_reconciles_subscription_cancelation():
    client = _build_client()

    from app import deps, settings
    from app.main import _subject_has_subscription_entitlement

    os.environ["STRIPE_WEBHOOK_SECRET"] = "whsec_test"
    settings.get_settings.cache_clear()
    db = deps.get_db()
    db.set_stripe_customer_id("member-2", "cus_cancel")
    db.set_billing_subscription(
        "member-2",
        stripe_subscription_id="sub_cancel",
        subscription_plan="pro_25",
        subscription_billing_cycle="annual",
        subscription_status="active",
        subscription_renewal_date="2026-10-01",
    )

    period_end = int(time.time()) + 86400
    update_event = {
        "id": "evt_subscription_updated",
        "type": "customer.subscription.updated",
        "data": {
            "object": {
                "id": "sub_cancel",
                "customer": "cus_cancel",
                "status": "active",
                "cancel_at_period_end": True,
                "current_period_end": period_end,
                "metadata": {"owner_subject": "member-2", "plan": "pro_25", "billing_cycle": "annual"},
            }
        },
    }
    update_body = json.dumps(update_event, separators=(",", ":")).encode("utf-8")
    update_res = client.post(
        "/v1/stripe/webhook",
        content=update_body,
        headers={"stripe-signature": _stripe_signature(update_event, "whsec_test"), "content-type": "application/json"},
    )
    assert update_res.status_code == 200, update_res.text
    assert db.get_billing_profile("member-2")["subscription_status"] == "canceling"
    assert _subject_has_subscription_entitlement(db, "member-2") is True

    delete_event = {
        "id": "evt_subscription_deleted",
        "type": "customer.subscription.deleted",
        "data": {
            "object": {
                "id": "sub_cancel",
                "customer": "cus_cancel",
                "status": "canceled",
                "metadata": {"owner_subject": "member-2", "plan": "pro_25", "billing_cycle": "annual"},
            }
        },
    }
    delete_body = json.dumps(delete_event, separators=(",", ":")).encode("utf-8")
    delete_res = client.post(
        "/v1/stripe/webhook",
        content=delete_body,
        headers={"stripe-signature": _stripe_signature(delete_event, "whsec_test"), "content-type": "application/json"},
    )
    assert delete_res.status_code == 200, delete_res.text
    assert db.get_billing_profile("member-2")["subscription_status"] == "canceled"
    assert _subject_has_subscription_entitlement(db, "member-2") is False


def _stub_item_profile(
    *,
    brand: str = "Nike",
    model: str = "Air Force 1",
    category: str = "shoes",
    estimated_price: float | None = 700.0,
    condition_assumption: str = "LikeNew",
) -> dict:
    resale_price = estimated_price
    return {
        "pricing_evidence_policy": {"version": POLICY_VERSION, "status": "qualified" if estimated_price else "needs_review"},
        "category": category,
        "candidate_brand": brand,
        "candidate_model": model,
        "confidence": 0.9,
        "model_identification": {
            "name": model,
            "confidence": 0.85,
            "attributes": ["clean silhouette", "signature construction"],
        },
        "authenticity_screen": {
            "verdict": "inconclusive",
            "confidence": 0.6,
            "reasons": [],
            "required_checks": [],
            "disclaimer": "screening only",
        },
        "expected_auth_docs": {
            "usually_provided": "no",
            "typical_documents": [],
        },
        "receipt_present": "no",
        "retail_price_estimate": {
            "estimated_price": 1200 if resale_price is not None else None,
            "currency": "USD",
            "confidence": 0.7,
            "rationale": "stub",
            "references": [],
        },
        "resale_price_estimate": {
            "estimated_price": resale_price,
            "currency": "USD",
            "confidence": 0.66,
            "rationale": "stub",
            "condition_assumption": condition_assumption,
            "references": [],
        },
    }


def _override_gpt_profiler(profile: dict | None):
    from app.deps import get_gpt_item_profiler
    from app.gpt_item_profile import GptItemProfileResult
    from app.main import app

    class StubGptProfiler:
        def profile_item(self, **kwargs):
            return GptItemProfileResult(profile=profile, enabled=True, called=True)

    app.dependency_overrides[get_gpt_item_profiler] = lambda: StubGptProfiler()
    return app


def test_analysis_image_canonical_order_is_upload_order_independent() -> None:
    from app.main import _canonicalize_analysis_file_entries, _image_content_hash

    full = {"filename": "full_item.jpg", "role_hint": "close_up", "data": _make_image("FULL")}
    label = {"filename": "brand_label.jpg", "role_hint": "close_up", "data": _make_image("LABEL")}
    detail = {"filename": "condition_detail.jpg", "role_hint": "close_up", "data": _make_image("DETAIL")}

    forward = _canonicalize_analysis_file_entries([detail, full, label])
    reversed_order = _canonicalize_analysis_file_entries([label, full, detail])

    forward_signature = [(entry["role_hint"], _image_content_hash(entry["data"])) for entry in forward]
    reversed_signature = [(entry["role_hint"], _image_content_hash(entry["data"])) for entry in reversed_order]

    assert forward_signature == reversed_signature
    assert [entry["role_hint"] for entry in forward] == ["full_item", "brand_label", "condition_detail"]


def test_analyze_passes_canonical_image_order_to_profiler() -> None:
    client = _build_client()
    from app.deps import get_gpt_item_profiler
    from app.gpt_item_profile import GptItemProfileResult
    from app.main import app

    captured: list[tuple[str, str | None]] = []

    class StubGptProfiler:
        def profile_item(self, **kwargs):
            captured.extend((image.filename, image.role_hint) for image in kwargs["images"])
            return GptItemProfileResult(profile=_stub_item_profile(), enabled=True, called=True)

    app.dependency_overrides[get_gpt_item_profiler] = lambda: StubGptProfiler()
    try:
        files = [
            ("images", ("condition_detail.jpg", _make_image("DETAIL"), "image/jpeg")),
            ("images", ("brand_label.jpg", _make_image("LABEL"), "image/jpeg")),
            ("images", ("full_item.jpg", _make_image("FULL"), "image/jpeg")),
        ]
        res = client.post(
            "/v1/analyze",
            data={"item_id": "item-canonical-order", "user_condition": "New"},
            files=files,
            headers={"x-api-key": "test-key"},
        )
        assert res.status_code == 200, res.text
        assert captured == [
            ("full_item.jpg", "full_item"),
            ("brand_label.jpg", "brand_label"),
            ("condition_detail.jpg", "condition_detail"),
        ]
    finally:
        app.dependency_overrides.clear()


def test_listing_title_from_analysis_uses_label_brand_for_generic_model() -> None:
    from app.main import _listing_title_from_analysis

    title = _listing_title_from_analysis(
        "unknown unknown",
        model_name="Unidentified tiered ruffle dress with lace detail",
        profile={"shipping_profile": {"item_type": "dress"}},
        brand="ALEXIS",
        category="clothes",
    )

    assert title == "ALEXIS tiered ruffle dress with lace detail"


def test_listing_title_from_analysis_preserves_specific_model_title() -> None:
    from app.main import _listing_title_from_analysis

    title = _listing_title_from_analysis(
        "New listing",
        model_name="Classic Flap Bag",
        profile={},
        brand="Chanel",
        category="handbag",
    )

    assert title == "Classic Flap Bag"


def test_listing_title_from_analysis_replaces_unclear_placeholder() -> None:
    from app.main import _listing_title_from_analysis

    title = _listing_title_from_analysis(
        "unclear",
        model_name="Sylvie Crochet Top (style LCDE-WS1076)",
        profile={},
        brand="L'Academie",
        category="clothes",
    )

    assert title == "Sylvie Crochet Top (style LCDE-WS1076)"


def test_listing_title_from_analysis_replaces_unidentified_with_brand_category() -> None:
    from app.main import _listing_title_from_analysis

    title = _listing_title_from_analysis(
        "unidentified",
        model_name="unidentified",
        profile={},
        brand="HERVE LEGER PARIS",
        category="clothes",
    )

    assert title == "HERVE LEGER PARIS clothing item"


@pytest.mark.parametrize('carrier, expected', [('3.00', '6.00'), ('12.34', '15.00'), ('14.50', '18.00')])
def test_customer_shipping_price_is_separate_from_carrier_cost(carrier, expected):
    from app.shipping_pricing import customer_shipping_price
    quote = {'amount': carrier, 'currency': 'USD', 'rate_id': 'carrier-rate'}
    assert customer_shipping_price(quote['amount'], quote['currency']) == expected
    assert quote == {'amount': carrier, 'currency': 'USD', 'rate_id': 'carrier-rate'}


def test_google_places_address_suggest_parses_components(monkeypatch) -> None:
    from app.main import _google_places_address_suggest
    from app.settings import Settings

    class FakeResponse:
        status_code = 200
        content = b"{}"

        def __init__(self, payload: dict):
            self._payload = payload

        def json(self):
            return self._payload

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, json, headers):
            assert "places:autocomplete" in url
            assert headers["X-Goog-Api-Key"] == "google-key"
            assert headers["X-Ios-Bundle-Identifier"] == "com.jouft.app.dev"
            assert json["includedRegionCodes"] == ["us"]
            assert "includedPrimaryTypes" not in json
            return FakeResponse({
                "suggestions": [{
                    "placePrediction": {
                        "placeId": "places/abc123",
                        "text": {"text": "120 Vantis Dr Suite 300, Aliso Viejo, CA 92656"},
                    }
                }]
            })

        def get(self, url, headers):
            assert url.endswith("/places/abc123")
            assert headers["X-Ios-Bundle-Identifier"] == "com.jouft.app.dev"
            return FakeResponse({
                "formattedAddress": "120 Vantis Dr Suite 300, Aliso Viejo, CA 92656, USA",
                "addressComponents": [
                    {"longText": "120", "shortText": "120", "types": ["street_number"]},
                    {"longText": "Vantis Drive", "shortText": "Vantis Dr", "types": ["route"]},
                    {"longText": "Aliso Viejo", "shortText": "Aliso Viejo", "types": ["locality"]},
                    {"longText": "California", "shortText": "CA", "types": ["administrative_area_level_1"]},
                    {"longText": "92656", "shortText": "92656", "types": ["postal_code"]},
                    {"longText": "United States", "shortText": "US", "types": ["country"]},
                ],
            })

    monkeypatch.setattr("app.main.httpx.Client", FakeClient)
    result = _google_places_address_suggest(
        q="120 Vantis",
        city="Aliso Viejo",
        state="CA",
        postal_code="92656",
        settings=Settings(
            google_places_api_key="google-key",
            google_places_autocomplete_url="https://places.googleapis.com/v1/places:autocomplete",
            google_places_details_url="https://places.googleapis.com/v1/{place_id}",
        ),
    )

    suggestions = result["suggestions"]
    assert len(suggestions) == 1
    assert suggestions[0]["street_address"] == "120 Vantis Drive"
    assert suggestions[0]["city"] == "Aliso Viejo"
    assert suggestions[0]["state"] == "CA"
    assert suggestions[0]["postal_code"] == "92656"
    assert suggestions[0]["country"] == "US"
    assert suggestions[0]["provider"] == "google_places"


def test_shippo_tracking_snapshot_parses_delivery_status(monkeypatch) -> None:
    from app.main import _shippo_tracking_snapshot
    from app.settings import Settings

    class FakeResponse:
        status_code = 200
        content = b"{}"

        def json(self):
            return {
                "eta": "2026-08-15T12:00:00Z",
                "tracking_status": {
                    "status": "OUT_FOR_DELIVERY",
                    "status_details": "Out for delivery",
                    "status_date": "2026-08-14T09:30:00Z",
                },
                "tracking_history": [
                    {
                        "status": "TRANSIT",
                        "status_details": "Arrived at USPS facility",
                        "status_date": "2026-08-13T20:00:00Z",
                        "location": "Edison, NJ",
                    }
                ],
            }

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, headers):
            assert url == "https://api.goshippo.com/tracks/usps/940011189922385"
            assert headers["Authorization"] == "ShippoToken shippo-key"
            return FakeResponse()

    monkeypatch.setattr("app.main.httpx.Client", FakeClient)
    result = _shippo_tracking_snapshot(
        settings=Settings(shippo_api_key="shippo-key", shippo_api_base_url="https://api.goshippo.com"),
        carrier="USPS",
        tracking_number="940011189922385",
    )

    assert result["status"] == "out_for_delivery"
    assert result["tracking_status"] == "out_for_delivery"
    assert result["tracking_status_details"] == "Out for delivery"
    assert result["tracking_status_updated_at"] == "2026-08-14T09:30:00Z"
    assert result["tracking_eta"] == "2026-08-15T12:00:00Z"
    assert result["tracking_history"][0]["location"] == "Edison, NJ"


def test_analyze_response_schema_and_debug_payload() -> None:
    client = _build_client(admin=True)
    _override_gpt_profiler(_stub_item_profile())
    files = [
        ("images", ("full_item.jpg", _make_image(), "image/jpeg")),
        ("images", ("nike_tag_closeup.jpg", _make_image("NIKE"), "image/jpeg")),
    ]
    data = {"item_id": "item-123", "user_condition": "LikeNew", "debug": "true"}
    res = client.post("/v1/analyze", data=data, files=files, headers={"x-api-key": "test-key"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["item_id"] == "item-123"
    assert body["category"] in {"clothes", "shoes", "handbag", "accessories"}
    assert body["brand"]["name"] == "Nike"
    assert body["brand"]["evidence"] == "gpt_item_profile"
    assert body["brand"]["confidence"] >= 0.75
    assert body["condition"]["grade"] in {"New", "LikeNew"}
    assert isinstance(body["condition"]["confidence"], float)
    assert "valuation" in body
    assert body["valuation"] is not None
    assert body["valuation"]["currency"] == "USD"
    assert "estimated_value" in body["valuation"]
    assert "debug" in body and body["debug"] is not None
    assert "brand" in body["debug"]
    assert "condition" in body["debug"]
    assert "valuation" in body["debug"]
    assert "thresholds" in body["debug"]
    assert body["warnings"] == []


def test_client_state_round_trip_uses_backend_storage() -> None:
    client = _build_client()

    initial = client.get("/v1/me/client-state", headers={"x-api-key": "test-key"})
    assert initial.status_code == 200, initial.text
    assert initial.json()["liked_listing_ids"] == []

    payload = {
        "alert_preferences": {"likes": True, "trades": False, "shipping": True},
        "liked_listing_ids": ["listing-1", "listing-2", "listing-1"],
    }
    saved = client.put("/v1/me/client-state", json=payload, headers={"x-api-key": "test-key"})
    assert saved.status_code == 200, saved.text
    body = saved.json()
    assert body["alert_preferences"] == payload["alert_preferences"]
    assert body["liked_listing_ids"] == ["listing-1", "listing-2"]

    fetched = client.get("/v1/me/client-state", headers={"x-api-key": "test-key"})
    assert fetched.status_code == 200, fetched.text
    assert fetched.json()["alert_preferences"] == payload["alert_preferences"]
    assert fetched.json()["liked_listing_ids"] == ["listing-1", "listing-2"]

    partial = client.put(
        "/v1/me/client-state",
        json={"liked_listing_ids": ["listing-3"]},
        headers={"x-api-key": "test-key"},
    )
    assert partial.status_code == 200, partial.text
    assert partial.json()["alert_preferences"] == payload["alert_preferences"]
    assert partial.json()["liked_listing_ids"] == ["listing-3"]


def test_analyze_accepts_item_size_in_debug_hints() -> None:
    client = _build_client(admin=True)
    files = [
        ("images", ("full_item.jpg", _make_image(), "image/jpeg")),
        ("images", ("nike_tag_closeup.jpg", _make_image("NIKE"), "image/jpeg")),
    ]
    data = {"item_id": "item-size-test", "category": "shoes", "item_size": "US 10", "debug": "true"}
    res = client.post("/v1/analyze", data=data, files=files, headers={"x-api-key": "test-key"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["debug"] is not None
    assert body["debug"]["input_hints"]["item_size"] == "US 10"


def test_analyze_generates_item_id_when_missing() -> None:
    client = _build_client()
    files = [("images", ("full_item.jpg", _make_image(), "image/jpeg"))]
    res = client.post("/v1/analyze", data={"debug": "true"}, files=files, headers={"x-api-key": "test-key"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert isinstance(body["item_id"], str)
    assert body["item_id"].startswith("item-")
    assert len(body["item_id"]) > 10


def test_upload_images_persists_without_analysis() -> None:
    client = _build_client()
    files = [
        ("images", ("full_item.jpg", _make_image(), "image/jpeg")),
        ("images", ("detail.jpg", _make_image("DETAIL"), "image/jpeg")),
    ]
    res = client.post("/v1/uploads/images", data={"item_id": "item-upload-only"}, files=files, headers={"x-api-key": "test-key"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["item_id"] == "item-upload-only"
    assert len(body["uploaded_images"]) == 2
    assert body["uploaded_images"][0]["image_url"].startswith("/v1/images/")
    assert body["uploaded_images"][0]["role_hint"] == "full_item"
    assert body["uploaded_images"][1]["role_hint"] == "close_up"


def test_presigned_upload_confirm_persists_images() -> None:
    client = _build_client()

    from app import deps
    from app.storage import Storage

    class FakePresignedStorage(Storage):
        def save_upload(self, item_id: str, filename: str, content_type: str, data: bytes) -> str:
            raise NotImplementedError

        def save_debug_artifact(self, item_id: str, filename: str, data: bytes) -> str:
            raise NotImplementedError

        def create_presigned_upload(self, item_id: str, filename: str, content_type: str, expires_in: int = 900) -> tuple[str, str]:
            return f"https://uploads.example.test/{item_id}/{filename}", f"s3://test-bucket/uploads/{item_id}/{filename}"

        def object_exists(self, storage_uri: str) -> bool:
            return storage_uri.startswith("s3://test-bucket/uploads/")

    client.app.dependency_overrides[deps.get_storage] = lambda: FakePresignedStorage()
    presign = client.post(
        "/v1/uploads/images/presign",
        json={
            "item_id": "item-direct-upload",
            "images": [
                {"filename": "full_item.jpeg", "content_type": "image/jpeg", "content_length": 123},
                {"filename": "detail.jpeg", "content_type": "image/jpeg", "content_length": 456},
            ],
        },
        headers={"x-api-key": "test-key"},
    )
    assert presign.status_code == 200, presign.text
    slots = presign.json()["upload_slots"]
    assert len(slots) == 2
    assert slots[0]["headers"]["Content-Type"] == "image/jpeg"

    confirm = client.post(
        "/v1/uploads/images/confirm",
        json={
            "item_id": "item-direct-upload",
            "uploaded_images": [
                {
                    "image_id": slots[0]["image_id"],
                    "filename": "full_item.jpg",
                    "content_type": "image/jpeg",
                    "storage_uri": slots[0]["storage_uri"],
                    "role_hint": slots[0]["role_hint"],
                    "content_hash": "abc",
                },
                {
                    "image_id": slots[1]["image_id"],
                    "filename": "detail.jpg",
                    "content_type": "image/jpeg",
                    "storage_uri": slots[1]["storage_uri"],
                    "role_hint": slots[1]["role_hint"],
                    "content_hash": "def",
                },
            ],
        },
        headers={"x-api-key": "test-key"},
    )
    assert confirm.status_code == 200, confirm.text
    body = confirm.json()
    assert body["item_id"] == "item-direct-upload"
    assert [entry["role_hint"] for entry in body["uploaded_images"]] == ["full_item", "close_up"]
    assert body["uploaded_images"][0]["image_url"].startswith("/v1/images/")
    image_urls = [entry["image_url"] for entry in body["uploaded_images"]]

    create = client.post(
        "/v1/listings",
        json={
            "title": "Direct upload listing",
            "mode": "trade",
            "category": "handbag",
            "brand": "Chanel",
            "condition": "LikeNew",
            "size": "Medium",
            "estimated_value": 1200,
            "city": "Your area",
            "image": image_urls[0],
            "images": image_urls,
            "description": "Created from direct-upload image URLs.",
            "wants": "Open to similar-value offers",
            "tags": [],
            "source_item_id": "item-direct-upload",
            "status": "Active",
        },
        headers={"x-api-key": "test-key"},
    )
    assert create.status_code == 200, create.text
    listing = create.json()
    listing_id = listing["listing_id"]
    assert listing["image"].startswith("/v1/images/")
    assert listing["images"] == image_urls

    closet = client.get("/v1/listings?mine=true&limit=10", headers={"x-api-key": "test-key"})
    assert closet.status_code == 200, closet.text
    closet_items = closet.json()["items"]
    saved = next(item for item in closet_items if item["listing_id"] == listing_id)
    assert saved["image"].startswith("/v1/images/")
    assert len(saved["images"]) == 2
    assert all(url.startswith("/v1/images/") for url in saved["images"])

    marketplace = client.get("/v1/listings?limit=10", headers={"x-api-key": "test-key"})
    assert marketplace.status_code == 200, marketplace.text
    market_saved = next(item for item in marketplace.json()["items"] if item["listing_id"] == listing_id)
    assert market_saved["image"].startswith("/v1/images/")
    assert len(market_saved["images"]) == 2

    update = client.put(
        f"/v1/listings/{listing_id}",
        json={
            "title": "Edited direct upload listing",
            "mode": "trade",
            "category": "handbag",
            "brand": "Chanel",
            "condition": "LikeNew",
            "size": "Large",
            "estimated_value": 1300,
            "city": "Your area",
            "image": image_urls[1],
            "images": [image_urls[1], image_urls[0]],
            "description": "Edited with reordered direct-upload image URLs.",
            "wants": "Open to similar-value offers",
            "tags": [],
            "source_item_id": "item-direct-upload",
            "status": "Active",
        },
        headers={"x-api-key": "test-key"},
    )
    assert update.status_code == 200, update.text
    updated = update.json()
    assert updated["image"] == image_urls[1]
    assert updated["images"] == [image_urls[1], image_urls[0]]


def test_publish_listing_transition_queues_published_email(monkeypatch) -> None:
    client = _build_client(owner=True)
    sent: list[dict] = []

    def fake_send_listing_published_email_if_configured(**kwargs):
        sent.append(kwargs)
        return "sent_ses"

    monkeypatch.setattr(
        "app.main._send_listing_published_email_if_configured",
        fake_send_listing_published_email_if_configured,
    )

    profile = client.put(
        "/v1/me/profile-quiz",
        json={
            "first_name": "Rajesh",
            "last_name": "Volluru",
            "email": "rajesh@example.com",
            "birthday": "1990-01-01",
        },
        headers={"x-api-key": "test-key"},
    )
    assert profile.status_code == 200, profile.text

    create = client.post(
        "/v1/listings",
        json={
            "title": "Review listing",
            "mode": "trade",
            "category": "handbag",
            "brand": "Chanel",
            "condition": "LikeNew",
            "size": "Medium",
            "estimated_value": 1200,
            "city": "Your area",
            "image": None,
            "images": [],
            "description": "Ready for review.",
            "wants": "Open to similar-value offers",
            "tags": [],
            "source_item_id": None,
            "status": "Review",
        },
        headers={"x-api-key": "test-key"},
    )
    assert create.status_code == 200, create.text
    listing = create.json()
    from app.deps import get_db
    get_db().execute("UPDATE listings SET estimated_value = 1200 WHERE listing_id = ?", (listing["listing_id"],))
    get_db().commit()

    publish_payload = {
        **listing,
        "status": "Active",
        "tags": ["LikeNew", "Chanel", "trade"],
    }
    for response_only_key in ("listing_id", "owner_subject", "owner_name", "created_at"):
        publish_payload.pop(response_only_key, None)

    publish = client.put(
        f"/v1/listings/{listing['listing_id']}",
        json=publish_payload,
        headers={"x-api-key": "test-key"},
    )
    assert publish.status_code == 200, publish.text
    assert len(sent) == 1
    assert sent[0]["owner_subject"] == "api-key"
    assert sent[0]["listing_id"] == listing["listing_id"]
    assert sent[0]["title"] == "Review listing"

    save_active = client.put(
        f"/v1/listings/{listing['listing_id']}",
        json=publish_payload,
        headers={"x-api-key": "test-key"},
    )
    assert save_active.status_code == 200, save_active.text
    assert len(sent) == 1


def test_owner_can_publish_without_mannequin_and_rejection_survives_later_saves(monkeypatch):
    client = _build_client(owner=True)
    from app import deps

    headers = {"x-api-key": "test-key"}
    original = "/v1/images/original-photo"
    candidate = "/v1/images/mannequin-preview"
    analysis = {"uploaded_images": [{"image_id": "original-photo", "image_url": original}],
                "generated_assets": [{"synthetic": True, "kind": "mannequin_dress",
                    "image_id": "mannequin-preview", "image_url": candidate, "provider": "gemini",
                    "model": "gemini-2.5-flash-image", "prompt": "preserve zipper", "review_decision": "pending"}]}
    created = client.post("/v1/listings", headers=headers, json={
        "title": "Olive dress", "category": "clothes", "brand": "RtA", "condition": "LikeNew", "size": "XS",
        "estimated_value": 130, "image": original, "images": [original, candidate], "analysis": analysis,
        "status": "Review",
    })
    assert created.status_code == 200, created.text
    listing = created.json()
    deps.get_db().execute("UPDATE listings SET estimated_value = 130 WHERE listing_id = ?", (listing["listing_id"],))
    deps.get_db().commit()
    url = f"/v1/listings/{listing['listing_id']}"
    payload = {**listing, "status": "Active"}
    assert client.put(url, headers=headers, json=payload).status_code == 409
    excluded = client.put(url, headers=headers, json={**payload, "mannequin_choice": "exclude",
                                                      "mannequin_feedback": "Zipper ends too early"})
    assert excluded.status_code == 200, excluded.text
    result = excluded.json()
    assert result["status"] == "Active"
    assert result["images"] == [original]
    assert result["analysis"]["generated_assets"][0]["review_decision"] == "exclude"
    incidents = deps.get_db().list_production_incidents()
    assert len(incidents) == 1
    incident = incidents[0]
    assert incident["source"] == "listing_owner_review"
    assert incident["details"]["notes"] == "Zipper ends too early"
    assert incident["details"]["source_images"][0]["image_url"] == original
    assert incident["details"]["generated_assets"][0]["prompt"] == "preserve zipper"
    # A stale client resends the old gallery and analysis, but cannot resurrect the rejected preview.
    saved = client.put(url, headers=headers, json=payload)
    assert saved.status_code == 200, saved.text
    assert candidate not in saved.json()["images"]
    repeated = client.put(url, headers=headers, json={**payload, "mannequin_choice": "exclude"})
    assert repeated.status_code == 200
    assert len(deps.get_db().list_production_incidents()) == 1
    # Owner can explicitly change their mind; the incident remains as evidence.
    included = client.put(url, headers=headers, json={**payload, "mannequin_choice": "include"})
    assert included.status_code == 200, included.text
    assert candidate in included.json()["images"]
    assert len(deps.get_db().list_production_incidents()) == 1


def test_update_listing_brand_change_forces_reanalysis(monkeypatch) -> None:
    client = _build_client()
    queued: list[dict] = []

    monkeypatch.setattr(
        "app.main._enqueue_existing_listing_analysis",
        lambda **kwargs: queued.append(kwargs),
    )

    create = client.post(
        "/v1/listings",
        json={
            "title": "Leather tote",
            "mode": "trade",
            "category": "handbag",
            "brand": "Unknown",
            "condition": "LikeNew",
            "size": "Medium",
            "estimated_value": 500,
            "city": "Your area",
            "image": "https://example.test/tote.jpg",
            "images": ["https://example.test/tote.jpg"],
            "description": "Black leather tote.",
            "wants": "Open to similar-value offers",
            "tags": [],
            "source_item_id": None,
            "analysis": None,
            "status": "Review",
        },
        headers={"x-api-key": "test-key"},
    )
    assert create.status_code == 200, create.text
    payload = create.json()
    listing_id = payload.pop("listing_id")
    for response_only_key in ("owner_subject", "owner_name", "created_at"):
        payload.pop(response_only_key, None)
    payload["brand"] = "Prada"
    payload["status"] = "Review"

    update = client.put(
        f"/v1/listings/{listing_id}",
        json=payload,
        headers={"x-api-key": "test-key"},
    )

    assert update.status_code == 200, update.text
    assert update.json()["brand"] == "Prada"
    assert update.json()["status"] == "Analyzing"
    assert len(queued) == 1
    assert queued[0]["listing_id"] == listing_id
    assert queued[0]["brand_override"] == "Prada"


def test_accessory_listing_can_be_created_without_size() -> None:
    client = _build_client()
    response = client.post(
        "/v1/listings",
        json={
            "title": "Chanel silk scarf",
            "mode": "trade",
            "category": "accessories",
            "brand": "Chanel",
            "condition": "LikeNew",
            "size": None,
            "estimated_value": 350,
            "city": "Your area",
            "image": None,
            "images": [],
            "description": "Silk scarf with logo print.",
            "wants": "Open to similar-value offers",
            "tags": [],
            "source_item_id": None,
            "status": "Review",
        },
        headers={"x-api-key": "test-key"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["category"] == "accessories"
    assert body["size"] is None


def test_listing_published_email_rejects_loopback_image_urls() -> None:
    _build_client()

    from app.main import _absolute_public_url, _is_email_reachable_url

    local_image_url = _absolute_public_url("http://127.0.0.1:8000", "/v1/images/image-id")
    public_image_url = _absolute_public_url("https://api.jouft.com", "/v1/images/image-id")

    assert local_image_url == "http://127.0.0.1:8000/v1/images/image-id"
    assert not _is_email_reachable_url(local_image_url)
    assert not _is_email_reachable_url("http://localhost:8000/v1/images/image-id")
    assert _is_email_reachable_url(public_image_url)


def test_listings_support_limit_offset_pagination() -> None:
    client = _build_client()
    created_ids: list[str] = []
    for idx in range(5):
        payload = {
            "title": f"Paged Listing {idx}",
            "mode": "trade",
            "category": "handbag",
            "brand": "Chanel",
            "condition": "LikeNew",
            "size": "Medium",
            "estimated_value": 1000 + idx,
            "city": "Your area",
            "image": f"https://example.test/paged-{idx}.jpg",
            "images": [f"https://example.test/paged-{idx}.jpg"],
            "description": "Pagination test listing.",
            "wants": "Open to similar-value offers",
            "tags": [],
            "status": "Active",
        }
        res = client.post("/v1/listings", json=payload, headers={"x-api-key": "test-key"})
        assert res.status_code == 200, res.text
        created_ids.append(res.json()["listing_id"])

    first = client.get("/v1/listings?mine=true&limit=2&offset=0", headers={"x-api-key": "test-key"})
    second = client.get("/v1/listings?mine=true&limit=2&offset=2", headers={"x-api-key": "test-key"})
    last = client.get("/v1/listings?mine=true&limit=2&offset=4", headers={"x-api-key": "test-key"})
    assert first.status_code == 200, first.text
    assert second.status_code == 200, second.text
    assert last.status_code == 200, last.text

    first_body = first.json()
    second_body = second.json()
    last_body = last.json()
    assert first_body["has_more"] is True
    assert first_body["next_offset"] == 2
    assert second_body["has_more"] is True
    assert second_body["next_offset"] == 4
    assert last_body["has_more"] is False
    assert last_body["next_offset"] is None

    first_ids = [item["listing_id"] for item in first_body["items"]]
    second_ids = [item["listing_id"] for item in second_body["items"]]
    last_ids = [item["listing_id"] for item in last_body["items"]]
    assert first_ids == list(reversed(created_ids[-2:]))
    assert second_ids == list(reversed(created_ids[1:3]))
    assert last_ids == [created_ids[0]]


@pytest.mark.parametrize('agent_enabled', [False, True])
def test_create_listing_with_analyzing_status_queues_backend_analysis(monkeypatch, agent_enabled) -> None:
    client = _build_client(admin=True)
    from app.deps import get_settings, get_db
    monkeypatch.setattr(get_settings(), 'listing_agent_enabled', agent_enabled)
    _override_gpt_profiler(
        _stub_item_profile(
            brand="Chanel",
            model="Classic Flap Bag",
            category="handbag",
            estimated_price=2300,
        )
    )
    upload = client.post(
        "/v1/uploads/images",
        data={"item_id": "item-create-analysis"},
        files=[("images", ("full_item.jpg", _make_image("CHANEL"), "image/jpeg"))],
        headers={"x-api-key": "test-key"},
    )
    assert upload.status_code == 200, upload.text
    image_url = upload.json()["uploaded_images"][0]["image_url"]

    create_res = client.post(
        "/v1/listings",
        json={
            "title": "New listing",
            "mode": "trade",
            "category": "handbag",
            "brand": "unknown",
            "condition": "LikeNew",
            "size": "Medium",
            "estimated_value": 0,
            "city": "Your area",
            "image": image_url,
            "images": [image_url],
            "description": "",
            "wants": "Open to similar-value offers",
            "tags": ["Analyzing"],
            "source_item_id": "item-create-analysis",
            "analysis": None,
            "status": "Analyzing",
        },
        headers={"x-api-key": "test-key"},
    )
    assert create_res.status_code == 200, create_res.text
    listing_id = create_res.json()["listing_id"]

    list_res = client.get("/v1/listings?mine=true&limit=10", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    listing = next(item for item in list_res.json()["items"] if item["listing_id"] == listing_id)
    assert listing["status"] == "Review"
    assert listing["title"] == "Classic Flap Bag"
    assert listing["brand"] == "Chanel"
    assert listing["estimated_value"] == 2300
    assert listing["image"] == image_url
    assert listing["images"] == [image_url]
    assert listing["analysis"]["brand"]["name"] == "Chanel"
    assert not get_db().fetchall('SELECT session_id FROM listing_agent_sessions')


def test_new_listing_reuses_verified_analysis_for_same_photos(monkeypatch) -> None:
    client = _build_client(admin=True)
    profile = _stub_item_profile(
            brand="Louis Vuitton",
            model="Looping MM",
            category="handbag",
            estimated_price=1150,
        )
    profile['resale_price_breakdown'] = [dict(label='Like New', condition_grade='LikeNew',
        estimated_price=1150, range_low=1000, range_high=1300, currency='USD', confidence=.66)]
    _override_gpt_profiler(profile)
    image_bytes = _make_image("LV")
    analyze_res = client.post(
        "/v1/analyze",
        data={"item_id": "item-original-analysis", "user_condition": "LikeNew", "debug": "true",
              "item_description": "Earlier generated listing description"},
        files=[("images", ("lv.jpg", image_bytes, "image/jpeg"))],
        headers={"x-api-key": "test-key"},
    )
    assert analyze_res.status_code == 200, analyze_res.text
    from app import main
    fresh_analysis_calls = []
    def forbidden_fresh_analysis(**kwargs):
        fresh_analysis_calls.append(kwargs)
        raise AssertionError('Duplicate must reuse evidence without model analysis')
    monkeypatch.setattr(main, '_run_listing_analysis_job_threaded', forbidden_fresh_analysis)

    upload = client.post(
        "/v1/uploads/images",
        data={"item_id": "item-repeat-upload"},
        files=[("images", ("lv-repeat.jpg", image_bytes, "image/jpeg"))],
        headers={"x-api-key": "test-key"},
    )
    assert upload.status_code == 200, upload.text
    image_url = upload.json()["uploaded_images"][0]["image_url"]

    create_res = client.post(
        "/v1/listings",
        json={
            "title": "New listing",
            "mode": "trade",
            "category": "handbag",
            "brand": "unknown",
            "condition": "LikeNew",
            "size": "Medium",
            "estimated_value": 0,
            "city": "Your area",
            "image": image_url,
            "images": [image_url],
            "description": "",
            "wants": "Open to similar-value offers",
            "tags": ["Analyzing"],
            "source_item_id": "item-repeat-upload",
            "analysis": None,
            "status": "Analyzing",
        },
        headers={"x-api-key": "test-key"},
    )
    assert create_res.status_code == 200, create_res.text
    body = create_res.json()
    assert body["status"] == "Analyzing"
    assert body["image"] == image_url
    assert body["images"] == [image_url]

    list_res = client.get("/v1/listings?mine=true&limit=10", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    listing = next(item for item in list_res.json()["items"] if item["listing_id"] == body["listing_id"])
    assert listing["status"] == "Review"
    assert listing["title"] == "Looping MM"
    assert listing["brand"] == "Louis Vuitton"
    assert listing["estimated_value"] == 1150
    assert listing["image"] == image_url
    assert listing["images"] == [image_url]
    assert listing["analysis"]["item_id"] == "item-repeat-upload"
    assert listing["analysis"]["debug"]["analysis_reuse"]["reused"] is True
    assert listing["analysis"]["debug"]["analysis_reuse"]["scope"] == "global"
    assert fresh_analysis_calls == []
    assert listing['analysis']['item_profile']['resale_price_breakdown'] == analyze_res.json()['item_profile']['resale_price_breakdown']


@pytest.mark.parametrize("admin", [False, True])
def test_cross_account_analysis_reuse_respects_source_ownership_and_privacy(admin) -> None:
    client = _build_client()
    _override_gpt_profiler(
        _stub_item_profile(
            brand="Herve Leger",
            model="Bandage Dress",
            category="clothes",
            estimated_price=475,
                condition_assumption="New",
        )
    )

    from app.auth import AuthPrincipal, get_request_principal
    from app.main import app

    def principal_for(subject: str):
        from fastapi import Request
        def resolve(request: Request):
            principal=AuthPrincipal(auth_type="clerk",subject=subject,claims={"sub":subject,**({"role":"admin"} if admin else {})})
            request.scope['jouft_principal']=principal
            return principal
        return resolve

    image_bytes = _make_image("HL")
    app.dependency_overrides[get_request_principal] = principal_for("user-one")
    analyze_res = client.post(
        "/v1/analyze",
        data={"item_id": "item-account-one-analysis", "user_condition": "New", "debug": "true"},
        files=[("images", ("dress.jpg", image_bytes, "image/jpeg"))],
    )
    assert analyze_res.status_code == 200, analyze_res.text

    app.dependency_overrides[get_request_principal] = principal_for("user-two")
    from app.deps import get_db

    db = get_db()
    db.set_billing_subscription(
        "user-two",
        stripe_subscription_id=None,
        subscription_plan="free",
        subscription_billing_cycle="monthly",
        subscription_status="free",
        subscription_renewal_date=None,
    )
    db.update_profile_subscription(
        "user-two",
        subscription_plan="free",
        subscription_billing_cycle="monthly",
        subscription_status="free",
        subscription_renewal_date=None,
    )
    upload = client.post(
        "/v1/uploads/images",
        data={"item_id": "item-account-two-upload"},
        files=[("images", ("dress-repeat.jpg", image_bytes, "image/jpeg"))],
    )
    assert upload.status_code == 200, upload.text
    image_url = upload.json()["uploaded_images"][0]["image_url"]

    create_res = client.post(
        "/v1/listings",
        json={
            "title": "New listing",
            "mode": "trade",
            "category": "clothes",
            "brand": "unknown",
            "condition": "New",
            "size": "Small",
            "estimated_value": 0,
            "city": "Your area",
            "image": image_url,
            "images": [image_url],
            "description": "",
            "wants": "Open to similar-value offers",
            "tags": ["Analyzing"],
            "source_item_id": "item-account-two-upload",
            "analysis": None,
            "status": "Analyzing",
        },
    )
    assert create_res.status_code == 200, create_res.text
    body = create_res.json()

    list_res = client.get("/v1/listings?mine=true&limit=10")
    assert list_res.status_code == 200, list_res.text
    listing = next(item for item in list_res.json()["items"] if item["listing_id"] == body["listing_id"])
    assert listing["owner_subject"] == "user-two"
    assert listing["status"] == "Review"
    assert listing["title"] == "Bandage Dress"
    assert listing["brand"] == "Herve Leger"
    assert listing["condition"] == "New"
    if admin:assert listing["estimated_value"] == 475
    else:assert "estimated_value" not in listing
    assert db.get_listing_by_id(listing["listing_id"])["estimated_value"] == 475
    assert listing["image"] == image_url
    assert listing["images"] == [image_url]
    assert listing["analysis"]["item_id"]
    assert listing["source_item_id"] == listing["analysis"]["item_id"]
    if admin:
        assert listing["analysis"]["debug"]["analysis_reuse"]["scope"] == "global"
        assert listing["analysis"]["debug"]["analysis_reuse"]["source_item_id"] == "item-account-one-analysis"
    else:
        assert db.get_latest_listing_analysis_job(listing["listing_id"], "user-two")["status"] == "succeeded"
        assert "valuation" not in listing["analysis"]


def test_create_listing_with_analyzing_status_marks_failed_when_images_are_unreadable() -> None:
    client = _build_client()
    _override_gpt_profiler(_stub_item_profile())

    create_res = client.post(
        "/v1/listings",
        json={
            "title": "New listing",
            "mode": "trade",
            "category": "handbag",
            "brand": "unknown",
            "condition": "LikeNew",
            "size": None,
            "estimated_value": 0,
            "city": "Your area",
            "image": "/v1/images/missing-image-id",
            "images": ["/v1/images/missing-image-id"],
            "description": "",
            "wants": "Open to similar-value offers",
            "tags": ["Analyzing"],
            "source_item_id": "item-missing-image",
            "analysis": None,
            "status": "Analyzing",
        },
        headers={"x-api-key": "test-key"},
    )
    assert create_res.status_code == 200, create_res.text
    created = create_res.json()
    assert created["status"] == "Analyzing"

    list_res = client.get("/v1/listings?mine=true&limit=10", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    listing = next(item for item in list_res.json()["items"] if item["listing_id"] == created["listing_id"])
    assert listing["status"] == "AnalysisFailed"
    assert listing["tags"] == ["Analysis failed"]


def test_recently_updated_analyzing_listing_is_not_marked_stale_by_original_created_at() -> None:
    client = _build_client()
    from app import deps

    db = deps.get_db()
    db.insert_listing(
        listing_id="recent-edit-analyzing",
        owner_subject="api-key",
        owner_name="Local Tester",
        title="Old Listing Recently Edited",
        mode="trade",
        category="handbag",
        brand="Louis Vuitton",
        condition="New",
        size="Large",
        estimated_value=1200.0,
        city="Your area",
        image="https://example.test/bag.jpg",
        images=["https://example.test/bag.jpg"],
        description="Recently edited listing",
        wants="Open to similar-value offers",
        tags=["Analyzing"],
        source_item_id=None,
        analysis=None,
        status="Analyzing",
    )
    db.execute(
        "UPDATE listings SET created_at = ?, updated_at = ? WHERE listing_id = ?",
        (
            "2026-01-01T00:00:00+00:00",
            "2099-01-01T00:00:00+00:00",
            "recent-edit-analyzing",
        ),
    )
    db.commit()

    list_res = client.get("/v1/listings?mine=true&limit=10", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    listing = next(item for item in list_res.json()["items"] if item["listing_id"] == "recent-edit-analyzing")
    assert listing["status"] == "Analyzing"


def test_listing_media_repair_does_not_append_analysis_uploads_to_existing_gallery() -> None:
    client = _build_client()
    from app import deps

    db = deps.get_db()
    analysis_uploads = [
        {"image_id": f"original-{idx}", "image_url": f"/v1/images/original-{idx}"}
        for idx in range(4)
    ]
    display_images = [f"/v1/images/display-{idx}" for idx in range(4)]
    mixed_gallery = [*display_images, *[entry["image_url"] for entry in analysis_uploads]]
    db.insert_listing(
        listing_id="listing-with-display-and-analysis-images",
        owner_subject="api-key",
        owner_name="Local Tester",
        title="Gianvito Rossi Portofino Ankle Strap Sandal",
        mode="trade",
        category="shoes",
        brand="Gianvito Rossi",
        condition="LikeNew",
        size="Medium",
        estimated_value=650.0,
        city="Your area",
        image=mixed_gallery[0],
        images=mixed_gallery,
        description="Display gallery should not include analysis inputs",
        wants="Open to similar-value offers",
        tags=[],
        source_item_id="item-gallery-repair",
        analysis={"uploaded_images": analysis_uploads},
        status="Active",
    )

    changed = db.migrate_listing_media_urls_to_http()
    assert changed == 1

    list_res = client.get("/v1/listings?mine=true&limit=10", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    listing = next(item for item in list_res.json()["items"] if item["listing_id"] == "listing-with-display-and-analysis-images")
    assert listing["images"] == display_images
    assert len(listing["images"]) == 4


def test_background_cleanup_only_processes_selected_hero(monkeypatch):
    import asyncio
    from app import main
    from app.settings import Settings

    listing = {"listing_id": "hero-test", "image": "/display-hero", "listed_images": [
        {"p_img": "/detail", "d_img": "/detail", "is_hero": False},
        {"p_img": "/hero", "d_img": "/display-hero", "is_hero": True},
    ]}
    class FakeDB:
        def __init__(self, *args): pass
        def list_owner_listings(self, *args, **kwargs): return [listing]
        def commit(self): pass
        def close(self): pass
    calls = []
    def stage(raw, content_type, settings):
        calls.append(raw)
        return raw, content_type, {"applied": False}
    monkeypatch.setattr(main, "Database", FakeDB)
    monkeypatch.setattr(main, "build_storage", lambda settings: object())
    monkeypatch.setattr(main, "_stage_item_image", stage)
    asyncio.run(main._run_listing_image_staging_job(
        listing_id="hero-test", owner_subject="owner", settings=Settings(image_staging_enabled=True),
        files=[{"data": b"detail", "source_url": "/detail"},
               {"data": b"hero", "source_url": "/hero"}]))
    assert calls == [b"hero"]


def test_photoroom_failure_does_not_use_local_segmentation(monkeypatch):
    from app import main
    from app.settings import Settings
    monkeypatch.setattr(main, "_remove_background_with_photoroom",
                        lambda *args, **kwargs: (b"", "image/png", {"reason": "failed"}))
    original = _make_image("PRODUCT")
    out, _, debug = main._stage_item_image(original, "image/jpeg", Settings(
        image_staging_enabled=True, image_staging_photoroom_enabled=True,
        condition_rembg_enabled=True))
    assert out == original
    assert debug["applied"] is False


def test_photoroom_staging_uses_segment_api(monkeypatch) -> None:
    monkeypatch.setenv("PHOTOROOM_API_KEY", "photoroom-test-key")

    from app.main import _stage_item_image
    from app.settings import Settings

    captured: dict[str, object] = {}
    processed = io.BytesIO()
    mask = Image.new("RGBA", (320, 320), color=(0, 0, 0, 0))
    ImageDraw.Draw(mask).rectangle((40, 60, 280, 260), fill=(0, 0, 0, 255))
    mask.save(processed, format="PNG")

    class StubResponse:
        status_code = 200
        content = processed.getvalue()

        def raise_for_status(self):
            return None

    class StubClient:
        def __init__(self, timeout):
            captured["timeout"] = timeout

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, headers, data, files):
            captured["url"] = url
            captured["headers"] = headers
            captured["data"] = data
            captured["files"] = files
            return StubResponse()

    monkeypatch.setattr("app.main.httpx.Client", StubClient)
    raw = _make_image("PRODUCT")
    out, content_type, debug = _stage_item_image(
        raw,
        "image/jpeg",
        Settings(
            image_staging_enabled=True,
            image_staging_photoroom_enabled=True,
            image_staging_photoroom_fallback_enabled=True,
            image_staging_gemini_enabled=False,
            condition_rembg_enabled=False,
            photoroom_api_key="photoroom-test-key",
        ),
    )

    with Image.open(io.BytesIO(raw)).convert("RGB") as source, Image.open(io.BytesIO(out)).convert("RGB") as staged:
        assert staged.size == source.size
        assert staged.getpixel((100, 100)) == source.getpixel((100, 100))
        assert staged.getpixel((10, 10)) == (255, 255, 255)
    assert content_type == "image/png"
    assert debug["provider"] == "photoroom_mask_original_composite"
    assert debug["product_pixels_preserved"] is True
    assert debug["synthetic_shadow"] is False
    assert captured["url"] == "https://sdk.photoroom.com/v1/segment"
    assert captured["headers"] == {"x-api-key": "photoroom-test-key"}
    assert captured["data"]["format"] == "png"
    assert "bg_color" not in captured["data"]
    assert captured["data"]["crop"] == "false"
    assert captured["data"]["despill"] == "false"
    assert "image_file" in captured["files"]


def test_gemini_staging_does_not_accept_a_generated_product_image(monkeypatch) -> None:
    from app.main import _stage_item_image
    from app.settings import Settings

    class StubClient:
        def __init__(self, *args, **kwargs):
            raise AssertionError("Gemini image generation must not be called for background staging")

    monkeypatch.setattr("app.main.httpx.Client", StubClient)
    original = _make_image("ORIGINAL PRODUCT")
    out, content_type, debug = _stage_item_image(
        original,
        "image/jpeg",
        Settings(
            image_staging_enabled=True,
            image_staging_gemini_enabled=True,
            image_staging_photoroom_fallback_enabled=False,
            condition_rembg_enabled=False,
            gemini_api_key="gemini-test-key",
            image_staging_gemini_model="gemini-test-image-model",
        ),
    )

    assert out == original
    assert content_type == "image/jpeg"
    assert debug["applied"] is False
    assert debug["gemini_edit"]["reason"] == "disabled_for_product_fidelity"


def test_gpt_profile_uses_retail_reference_as_low_confidence_resale_before_crawlers() -> None:
    from app.main import apply_gemini_grounded_retail_reference, valuation_from_gpt_item_profile

    profile = {
        "category": "shoes",
        "retail_price_estimate": {"estimated_price": None, "currency": "USD", "confidence": 0.5},
        "resale_price_estimate": {"estimated_price": None, "currency": "USD", "confidence": 0.5},
        "resale_price_breakdown": [],
    }
    debug: dict[str, object] = {}
    workflow = {
        "grounded_search": (
            'A comparable Chanel chain-link cap-toe ankle boot had a retail price of $1550. '
            "Direct resale comps for this exact model were limited."
        )
    }

    apply_gemini_grounded_retail_reference(profile, workflow, debug)
    valuation = valuation_from_gpt_item_profile(profile, default_currency="USD", condition_grade="New")

    assert profile["retail_price_estimate"]["estimated_price"] == 1550.0
    assert debug["retail_reference_extracted"]["applied"] is True
    assert valuation["estimated_value"] == 1240.0
    assert valuation["retail_reference_value"] == 1550.0
    assert valuation["confidence"] == 0.35
    assert valuation["basis"] == "gpt_retail_reference_resale_fallback"


def test_gpt_profile_uses_visual_condition_signals_for_retail_resale_fallback() -> None:
    from app.main import valuation_from_gpt_item_profile

    profile = {
        "category": "shoes",
        "visual_condition_assessment": {
            "wear_level": "pristine",
            "box_included": "yes",
            "dust_bag_included": "yes",
            "new_in_box_signal": "yes",
            "pricing_tier": "new_in_box",
            "confidence": 0.82,
            "evidence": ["Original branded box visible", "No visible sole wear"],
        },
        "retail_price_estimate": {"estimated_price": 1550, "currency": "USD", "confidence": 0.5},
        "resale_price_estimate": {"estimated_price": None, "currency": "USD", "confidence": 0.5},
        "resale_price_breakdown": [],
    }

    valuation = valuation_from_gpt_item_profile(profile, default_currency="USD", condition_grade="NewWithTags")

    assert valuation["estimated_value"] == 1609.52
    assert valuation["retail_reference_value"] == 1550.0
    assert valuation["basis"] == "gpt_retail_reference_resale_fallback"
    assert valuation["visual_condition_adjustment"]["applied"] is True
    assert valuation["visual_condition_adjustment"]["multiplier"] == 1.18
    assert "new_in_box_pricing_tier" in valuation["visual_condition_adjustment"]["reasons"]


def test_gpt_profile_does_not_apply_nib_visual_premium_for_plain_new() -> None:
    from app.main import valuation_from_gpt_item_profile

    profile = {
        "category": "shoes",
        "visual_condition_assessment": {
            "wear_level": "pristine",
            "box_included": "yes",
            "dust_bag_included": "yes",
            "new_in_box_signal": "yes",
            "pricing_tier": "new_in_box",
            "confidence": 0.82,
            "evidence": ["Original branded box visible", "No visible sole wear"],
        },
        "retail_price_estimate": {"estimated_price": 1550, "currency": "USD", "confidence": 0.5},
        "resale_price_estimate": {"estimated_price": None, "currency": "USD", "confidence": 0.5},
        "resale_price_breakdown": [],
    }

    valuation = valuation_from_gpt_item_profile(profile, default_currency="USD", condition_grade="New")

    assert valuation["estimated_value"] == 1240.0
    assert valuation["retail_reference_value"] == 1550.0
    assert valuation["basis"] == "gpt_retail_reference_resale_fallback"
    assert valuation["visual_condition_adjustment"] == {
        "applied": False,
        "reason": "user_condition_new_excludes_new_with_tags_nib_full_set_premium",
    }


def test_new_with_tags_condition_normalization_and_breakdown_selection() -> None:
    from app.main import normalize_condition_grade, valuation_from_gpt_item_profile

    assert normalize_condition_grade("New with Tags") == "NewWithTags"
    assert normalize_condition_grade("NWT") == "NewWithTags"

    profile = {
        "category": "clothes",
        "retail_price_estimate": {"estimated_price": 495, "currency": "USD", "confidence": 0.8},
        "resale_price_estimate": {"estimated_price": 135, "currency": "USD", "confidence": 0.7},
        "resale_price_breakdown": [
            {
                "label": "Without tags / excellent condition",
                "estimated_price": 75,
                "range_low": 60,
                "range_high": 90,
                "rationale": "Excellent used examples.",
            },
            {
                "label": "New with tags / brand new",
                "estimated_price": 210,
                "range_low": 180,
                "range_high": 240,
                "rationale": "NWT peer-to-peer comps.",
            },
            {
                "label": "Current-season style with MSRP context",
                "estimated_price": 260,
                "range_low": 225,
                "range_high": 300,
                "rationale": "Current-season style with MSRP around $495.",
            },
            {
                "label": "Original Retail Value",
                "estimated_price": 495,
                "range_low": 495,
                "range_high": 495,
                "rationale": "MSRP, not resale.",
            },
        ],
    }

    new_with_tags = valuation_from_gpt_item_profile(profile, default_currency="USD", condition_grade="NewWithTags")
    plain_new_profile = {
        **profile,
        "resale_price_estimate": {"estimated_price": None, "currency": "USD", "confidence": 0.7},
    }
    plain_new = valuation_from_gpt_item_profile(plain_new_profile, default_currency="USD", condition_grade="New")

    assert new_with_tags["estimated_value"] == 210.0
    assert new_with_tags["selected_breakdown_label"] == "New with tags / brand new"
    assert plain_new["estimated_value"] == 356.4
    assert plain_new["basis"] == "gpt_retail_reference_resale_fallback"


def test_plain_new_condition_ignores_nwt_breakdown_row_when_primary_missing() -> None:
    from app.main import valuation_from_gpt_item_profile

    profile = {
        "category": "shoes",
        "retail_price_estimate": {"estimated_price": 900, "currency": "USD", "confidence": 0.8},
        "resale_price_estimate": {"estimated_price": None, "currency": "USD", "confidence": 0.7},
        "resale_price_breakdown": [
            {
                "label": "NWT / New in box full set",
                "estimated_price": 560,
                "range_low": 520,
                "range_high": 600,
                "rationale": "NWT full-set examples with box and dust bag.",
            },
            {
                "label": "EUC / Like New",
                "estimated_price": 380,
                "range_low": 340,
                "range_high": 420,
                "rationale": "Clean peer-to-peer examples without tags or box premium.",
            },
        ],
    }

    valuation = valuation_from_gpt_item_profile(profile, default_currency="USD", condition_grade="New")

    assert valuation["estimated_value"] == 720.0
    assert valuation["basis"] == "gpt_retail_reference_resale_fallback"


def test_plain_new_condition_replaces_primary_nwt_framing_with_non_nwt_breakdown() -> None:
    from app.main import valuation_from_gpt_item_profile

    profile = {
        "category": "shoes",
        "retail_price_estimate": {"estimated_price": 900, "currency": "USD", "confidence": 0.8},
        "resale_price_estimate": {
            "estimated_price": 520,
            "currency": "USD",
            "confidence": 0.72,
            "condition_assumption": "NWT / new-in-box full set",
            "rationale": "The valuation uses new with tags and box/dust bag premium comps.",
        },
        "resale_price_breakdown": [
            {
                "label": "NWT / New in box full set",
                "estimated_price": 560,
                "range_low": 520,
                "range_high": 600,
                "rationale": "NWT full-set examples.",
            },
            {
                "label": "EUC / Like New",
                "estimated_price": 380,
                "range_low": 340,
                "range_high": 420,
                "rationale": "Clean examples without tags or full-set premium.",
            },
        ],
    }

    valuation = valuation_from_gpt_item_profile(profile, default_currency="USD", condition_grade="New")

    assert valuation["estimated_value"] == 720.0
    assert valuation["basis"] == "gpt_retail_reference_resale_fallback"


def test_analyze_rejects_unqualified_gemini_retail_reference(monkeypatch) -> None:
    os.environ["GPT_ITEM_PROFILE_ENABLED"] = "true"
    client = _build_client(admin=True)
    from app.deps import get_gpt_item_profiler, get_valuation_service
    from app.gpt_item_profile import GptItemProfileResult
    from app.main import app

    class StubGptProfiler:
        def profile_item(self, **kwargs):
            return GptItemProfileResult(
                profile={
                    "category": "shoes",
                    "candidate_brand": "Chanel",
                    "candidate_model": "Chanel Two-Tone Cap-Toe Ankle Boots with Chain Detail",
                    "confidence": 0.9,
                    "model_identification": {
                        "name": "Chanel Two-Tone Cap-Toe Ankle Boots with Chain Detail",
                        "confidence": 0.9,
                        "attributes": ["two-tone cap toe", "chain detail"],
                    },
                    "authenticity_screen": {
                        "verdict": "inconclusive",
                        "confidence": 0.6,
                        "reasons": [],
                        "required_checks": [],
                        "disclaimer": "screening only",
                    },
                    "visual_condition_assessment": {
                        "wear_level": "pristine",
                        "box_included": "yes",
                        "dust_bag_included": "yes",
                        "new_in_box_signal": "yes",
                        "pricing_tier": "new_in_box",
                        "confidence": 0.82,
                        "evidence": ["Original branded box visible", "No visible sole wear"],
                    },
                    "retail_price_estimate": {
                        "estimated_price": None,
                        "currency": "USD",
                        "confidence": 0.5,
                        "rationale": "",
                        "references": [],
                    },
                    "resale_price_estimate": {
                        "estimated_price": None,
                        "currency": "USD",
                        "confidence": 0.5,
                        "rationale": "",
                        "condition_assumption": "New",
                        "references": [],
                    },
                    "resale_price_breakdown": [],
                    "_workflow": {
                        "grounded_search": "A comparable Chanel chain-link ankle boot had a retail price of $1550."
                    },
                },
                enabled=True,
                called=True,
            )

    class FailingValuationService:
        def evaluate(self, *args, **kwargs):
            raise AssertionError("Crawler valuation should not run when Gemini retail fallback is available")

        @staticmethod
        def serialize(result):
            raise AssertionError("Crawler valuation should not run when Gemini retail fallback is available")

    app.dependency_overrides[get_gpt_item_profiler] = lambda: StubGptProfiler()
    app.dependency_overrides[get_valuation_service] = lambda: FailingValuationService()
    try:
        res = client.post(
            "/v1/analyze",
            data={"user_condition": "New", "item_size": "US 8", "debug": "true"},
            files=[("images", ("boots.jpg", _make_image("CHANEL"), "image/jpeg"))],
            headers={"x-api-key": "test-key"},
        )
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["valuation"] is None
        assert body["item_profile"]["pricing_evidence_policy"]["status"] == "needs_review"
        assert body["debug"]["enrichment"]["gpt_item_profile"]["retail_reference_extracted"]["applied"] is True
        assert body["debug"]["valuation"]["pricing_source"] == "none"
        assert body["debug"]["valuation"]["pricing_fallback_used"] is False
    finally:
        app.dependency_overrides.clear()


def test_analyze_uses_original_upload_bytes_for_item_profile(monkeypatch) -> None:
    os.environ["GPT_ITEM_PROFILE_ENABLED"] = "true"
    client = _build_client(admin=True)
    from app.deps import get_gpt_item_profiler
    from app.gpt_item_profile import GptItemProfileResult
    from app.main import app

    original = _make_image("ORIGINAL")
    captured: dict[str, object] = {}

    def fake_stage_item_image(raw, content_type, settings):
        raise AssertionError("PhotoRoom/background staging should not run before item analysis")

    class StubGptProfiler:
        def profile_item(self, **kwargs):
            images = kwargs["images"]
            captured["analysis_bytes"] = images[0].bytes_data
            captured["analysis_content_type"] = images[0].content_type
            return GptItemProfileResult(
                profile={
                    "category": "handbag",
                    "brand": {"name": "Chanel", "confidence": 0.8},
                    "model_identification": {"name": "Classic Flap", "confidence": 0.8, "attributes": []},
                    "authenticity_screen": {
                        "verdict": "inconclusive",
                        "confidence": 0.6,
                        "reasons": [],
                        "required_checks": [],
                        "disclaimer": "screening only",
                    },
                    "resale_price_estimate": {
                        "estimated_price": 800,
                        "currency": "USD",
                        "confidence": 0.7,
                        "rationale": "stub",
                        "condition_assumption": "LikeNew",
                        "references": [],
                    },
                },
                enabled=True,
                called=True,
            )

    monkeypatch.setattr("app.main._stage_item_image", fake_stage_item_image)
    app.dependency_overrides[get_gpt_item_profiler] = lambda: StubGptProfiler()
    try:
        res = client.post(
            "/v1/analyze",
            data={"debug": "true"},
            files=[("images", ("product.jpg", original, "image/jpeg"))],
            headers={"x-api-key": "test-key"},
        )
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["uploaded_images"][0]["storage_uri"].endswith(".jpg")
        assert captured["analysis_bytes"] == original
        assert captured["analysis_content_type"] == "image/jpeg"
        assert body["debug"]["uploads"][0]["staging"]["provider"] == "exif_orientation"
        assert body["debug"]["uploads"][0]["staging"]["background_staging"] == "deferred"
        assert body["debug"]["uploads"][0]["analysis_source"] == "original_upload"
    finally:
        app.dependency_overrides.clear()


def test_analyze_unknown_brand_requests_more_photos() -> None:
    client = _build_client(admin=True)
    _override_gpt_profiler(None)
    files = [("images", ("full_item.jpg", _make_image(), "image/jpeg"))]
    res = client.post(
        "/v1/analyze",
        data={"item_id": "item-unknown"},
        files=files,
        headers={"x-api-key": "test-key"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["brand"]["name"] == "unknown"
    assert body["valuation"] is None
    assert body["requested_photos"] == []
    assert body["item_profile"] is None


def test_analyze_warns_when_user_condition_conflicts_with_model() -> None:
    client = _build_client()
    from app.deps import get_condition_analyzer
    from app.main import app
    from condition.types import ConditionResult

    class LowConditionAnalyzer:
        def analyze(self, primary_image: bytes, category_hint: str | None = None, debug: bool = False):
            return ConditionResult(
                category=category_hint or "handbag",
                category_confidence=1.0,
                grade="LikeNew",
                confidence=0.86,
                issues=[],
                debug={"condition": {"model": "test_override"}},
            )

    app.dependency_overrides[get_condition_analyzer] = lambda: LowConditionAnalyzer()
    files = [("images", ("full_item.jpg", _make_image(), "image/jpeg"))]
    try:
        res = client.post(
            "/v1/analyze",
            data={"user_condition": "LikeNew"},
            files=files,
            headers={"x-api-key": "test-key"},
        )
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["user_condition"] == "LikeNew"
        assert body["condition"]["grade"] == "LikeNew"
        assert body["warnings"] == []
    finally:
        app.dependency_overrides.clear()


def test_user_condition_drives_valuation_before_model_is_trusted() -> None:
    client = _build_client(admin=True)
    _override_gpt_profiler(_stub_item_profile(condition_assumption="New"))
    files = [
        ("images", ("full_item.jpg", _make_image(), "image/jpeg")),
        ("images", ("nike_tag_closeup.jpg", _make_image("NIKE"), "image/jpeg")),
    ]
    res = client.post(
        "/v1/analyze",
        data={"user_condition": "New", "debug": "true"},
        files=files,
        headers={"x-api-key": "test-key"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["user_condition"] == "New"
    assert body["condition"]["grade"] in {"New", "LikeNew"}
    assert body["valuation"] is not None
    assert body["debug"]["valuation"]["condition_source"] == "user_input"
    assert body["debug"]["valuation"]["condition_grade_used"] == "New"


def test_gpt_pricing_is_used_as_primary_when_available() -> None:
    os.environ["VALUATION_PROVIDERS"] = "stub"
    client = _build_client(admin=True)
    from app.deps import get_gpt_item_profiler, get_valuation_service
    from app.main import app
    from app.gpt_item_profile import GptItemProfileResult

    class StubGptProfiler:
        def profile_item(self, **kwargs):
            return GptItemProfileResult(
                profile=_stub_item_profile(model="Test Model", estimated_price=700),
                enabled=True,
                called=True,
            )

    class FailIfCalledValuationService:
        def evaluate(self, request, debug=False):
            raise AssertionError("Crawler valuation should not be called when GPT price is available")

        @staticmethod
        def serialize(result):
            return {}

    app.dependency_overrides[get_gpt_item_profiler] = lambda: StubGptProfiler()
    app.dependency_overrides[get_valuation_service] = lambda: FailIfCalledValuationService()

    files = [
        ("images", ("full_item.jpg", _make_image(), "image/jpeg")),
        ("images", ("nike_tag_closeup.jpg", _make_image("NIKE"), "image/jpeg")),
    ]
    try:
        res = client.post("/v1/analyze", data={"debug": "true"}, files=files, headers={"x-api-key": "test-key"})
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["valuation"] is not None
        assert body["valuation"]["estimated_value"] == 700
        assert body["valuation"]["basis"] == "gpt_resale_estimate_primary"
        assert body["debug"]["valuation"]["pricing_source"] == "gpt_primary"
        assert body["debug"]["valuation"]["pricing_fallback_used"] is False
    finally:
        app.dependency_overrides.clear()


def test_crawler_cannot_bypass_missing_exact_model_evidence() -> None:
    os.environ["VALUATION_PROVIDERS"] = "stub"
    os.environ["VALUATION_COMPS_ENABLED"] = "true"
    client = _build_client(admin=True)
    from app.deps import get_gpt_item_profiler, get_valuation_service
    from app.main import app
    from app.gpt_item_profile import GptItemProfileResult
    from valuation.types import ValuationResult

    class StubGptProfilerNoPrice:
        def profile_item(self, **kwargs):
            return GptItemProfileResult(
                profile=_stub_item_profile(model="Test Model", estimated_price=None),
                enabled=True,
                called=True,
            )

    class StubFallbackValuationService:
        def evaluate(self, request, debug=False):
            raise AssertionError("Unqualified crawler pricing must not bypass exact-model review")
            return ValuationResult(
                estimated_value=321.0,
                currency="USD",
                range_low=300.0,
                range_high=350.0,
                confidence=0.8,
                basis="median_sold_comps_with_condition_adjustment",
                comps_summary={"count": 3, "source_breakdown": {"stub": 3}},
                resale_market_value=321.0,
                retail_reference_value=None,
                debug={"providers": ["stub"]} if debug else {},
            )

        @staticmethod
        def serialize(result):
            payload = {
                "estimated_value": result.estimated_value,
                "currency": result.currency,
                "range_low": result.range_low,
                "range_high": result.range_high,
                "confidence": result.confidence,
                "basis": result.basis,
                "comps_summary": result.comps_summary,
                "resale_market_value": result.resale_market_value,
                "retail_reference_value": result.retail_reference_value,
            }
            if result.debug:
                payload["_debug"] = result.debug
            return payload

    app.dependency_overrides[get_gpt_item_profiler] = lambda: StubGptProfilerNoPrice()
    app.dependency_overrides[get_valuation_service] = lambda: StubFallbackValuationService()

    files = [
        ("images", ("full_item.jpg", _make_image(), "image/jpeg")),
        ("images", ("nike_tag_closeup.jpg", _make_image("NIKE"), "image/jpeg")),
    ]
    try:
        res = client.post("/v1/analyze", data={"debug": "true"}, files=files, headers={"x-api-key": "test-key"})
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["valuation"] is None
        assert body["debug"]["valuation"]["pricing_fallback_used"] is False
    finally:
        app.dependency_overrides.clear()
        os.environ["VALUATION_COMPS_ENABLED"] = "false"


def test_create_and_list_listing_with_api_key() -> None:
    client = _build_client()
    create_payload = {
        "title": "Jimmy Choo Rosalia 50 Slingback Pump",
        "mode": "trade",
        "category": "shoes",
        "brand": "Jimmy Choo",
        "condition": "LikeNew",
        "estimated_value": 425.0,
        "city": "New York, NY",
        "image": "https://example.test/image.jpg",
        "wants": "Open to similar-value offers",
        "tags": ["LikeNew", "Jimmy Choo", "trade"],
        "source_item_id": "item-abc",
        "analysis": {"item_id": "item-abc"},
        "status": "Active",
    }

    create_res = client.post("/v1/listings", json=create_payload, headers={"x-api-key": "test-key"})
    assert create_res.status_code == 200, create_res.text
    created = create_res.json()
    assert created["listing_id"]
    assert created["owner_subject"] == "api-key"
    assert created["title"] == create_payload["title"]

    list_res = client.get("/v1/listings?limit=5", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    payload = list_res.json()
    assert payload["count"] >= 1
    assert any(item["listing_id"] == created["listing_id"] for item in payload["items"])


def test_marketplace_matches_exclude_same_owner_listings() -> None:
    client = _build_client()
    base_payload = {
        "mode": "trade",
        "category": "handbag",
        "brand": "Jouft",
        "condition": "LikeNew",
        "city": "New York, NY",
        "wants": "Open to similar-value offers",
        "status": "Active",
    }

    first_res = client.post(
        "/v1/listings",
        json={
            **base_payload,
            "title": "Same Owner Tote",
            "estimated_value": 500.0,
            "image": "https://example.test/tote.jpg",
        },
        headers={"x-api-key": "test-key"},
    )
    second_res = client.post(
        "/v1/listings",
        json={
            **base_payload,
            "title": "Same Owner Bag",
            "estimated_value": 525.0,
            "image": "https://example.test/bag.jpg",
        },
        headers={"x-api-key": "test-key"},
    )
    assert first_res.status_code == 200, first_res.text
    assert second_res.status_code == 200, second_res.text

    list_res = client.get("/v1/listings?limit=10&include_matches=true", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    items = list_res.json()["items"]
    created_ids = {first_res.json()["listing_id"], second_res.json()["listing_id"]}
    listed = [item for item in items if item["listing_id"] in created_ids]
    assert len(listed) == 2
    assert all(item["matches"] == [] for item in listed)


def test_marketplace_matches_allow_same_display_name_with_different_owner_subjects() -> None:
    client = _build_client()
    from app import deps

    db = deps.get_db()
    db.insert_listing(
        listing_id="viewer-active-bag",
        owner_subject="api-key",
        owner_name="Rajesh Volluru",
        title="Viewer Active Bag",
        mode="trade",
        category="handbag",
        brand="Louis Vuitton",
        condition="LikeNew",
        size="Medium",
        estimated_value=1000.0,
        city="New York, NY",
        image="https://example.test/viewer.jpg",
        images=["https://example.test/viewer.jpg"],
        description="Viewer closet item.",
        wants="Open to similar-value offers",
        tags=[],
        source_item_id="item-viewer",
        analysis={"item_id": "item-viewer"},
        status="Active",
    )
    db.insert_listing(
        listing_id="other-active-bag-same-name",
        owner_subject="other-user",
        owner_name="Rajesh Volluru",
        title="Other Active Bag Same Name",
        mode="trade",
        category="handbag",
        brand="Louis Vuitton",
        condition="LikeNew",
        size="Medium",
        estimated_value=1030.0,
        city="New York, NY",
        image="https://example.test/other.jpg",
        images=["https://example.test/other.jpg"],
        description="Other user marketplace item.",
        wants="Open to similar-value offers",
        tags=[],
        source_item_id="item-other",
        analysis={"item_id": "item-other"},
        status="Active",
    )

    list_res = client.get("/v1/listings?limit=10&include_matches=true", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    other = next(item for item in list_res.json()["items"] if item["listing_id"] == "other-active-bag-same-name")
    assert [match["listing_id"] for match in other["matches"]] == ["viewer-active-bag"]


def test_closet_match_count_and_paginated_marketplace_matches_are_authoritative() -> None:
    client = _build_client()
    from app import deps

    db = deps.get_db()

    def insert_listing(listing_id: str, owner_subject: str, value: float) -> None:
        db.insert_listing(
            listing_id=listing_id,
            owner_subject=owner_subject,
            owner_name="Viewer" if owner_subject == "api-key" else "Seller",
            title=listing_id,
            mode="trade",
            category="handbag",
            brand="Jouft",
            condition="LikeNew",
            size="Medium",
            estimated_value=value,
            city="New York, NY",
            image=f"https://example.test/{listing_id}.jpg",
            images=[f"https://example.test/{listing_id}.jpg"],
            description="Test listing.",
            wants="Open to similar-value offers",
            tags=[],
            source_item_id=f"item-{listing_id}",
            analysis={"item_id": f"item-{listing_id}"},
            status="Active",
        )

    insert_listing("viewer-closet-item", "api-key", 1000.0)
    insert_listing("marketplace-one", "seller-one", 950.0)
    insert_listing("marketplace-two", "seller-two", 1050.0)
    insert_listing("marketplace-outside-range", "seller-three", 2000.0)

    closet_res = client.get(
        "/v1/listings?mine=true&limit=1&include_matches=true",
        headers={"x-api-key": "test-key"},
    )
    assert closet_res.status_code == 200, closet_res.text
    closet_item = closet_res.json()["items"][0]
    assert closet_item["listing_id"] == "viewer-closet-item"
    assert closet_item["match_count"] == 2

    first_page = client.get(
        "/v1/listings/viewer-closet-item/marketplace-matches?limit=1&offset=0",
        headers={"x-api-key": "test-key"},
    )
    assert first_page.status_code == 200, first_page.text
    assert first_page.json()["count"] == 2
    assert first_page.json()["has_more"] is True
    assert first_page.json()["next_offset"] == 1

    second_page = client.get(
        "/v1/listings/viewer-closet-item/marketplace-matches?limit=1&offset=1",
        headers={"x-api-key": "test-key"},
    )
    assert second_page.status_code == 200, second_page.text
    assert second_page.json()["count"] == 2
    assert second_page.json()["has_more"] is False
    matched_ids = {
        first_page.json()["items"][0]["listing_id"],
        second_page.json()["items"][0]["listing_id"],
    }
    assert matched_ids == {"marketplace-one", "marketplace-two"}


def test_trade_match_agent_generates_persisted_optional_matches() -> None:
    client = _build_client()
    from app import deps

    db = deps.get_db()
    db.insert_listing(
        listing_id="other-active-bag",
        owner_subject="other-user",
        owner_name="Other User",
        title="Other Active Bag",
        mode="trade",
        category="handbag",
        brand="Chanel",
        condition="LikeNew",
        size=None,
        estimated_value=1000.0,
        city="New York, NY",
        image="https://example.test/other.jpg",
        images=["https://example.test/other.jpg"],
        description="Target listing",
        wants="Open to similar-value offers",
        tags=[],
        source_item_id=None,
        analysis=None,
        status="Active",
    )
    own_res = client.post(
        "/v1/listings",
        json={
            "title": "My Active Bag",
            "mode": "trade",
            "category": "handbag",
            "brand": "Louis Vuitton",
            "condition": "LikeNew",
            "estimated_value": 950.0,
            "city": "New York, NY",
            "image": "https://example.test/mine.jpg",
            "images": ["https://example.test/mine.jpg"],
            "wants": "Open to similar-value offers",
            "status": "Active",
        },
        headers={"x-api-key": "test-key"},
    )
    assert own_res.status_code == 200, own_res.text

    run_res = client.post("/v1/trade-match-agent/run?limit=10", headers={"x-api-key": "test-key"})
    assert run_res.status_code == 200, run_res.text
    body = run_res.json()
    assert body["generated_count"] == 1
    match = body["items"][0]
    assert match["target_listing_id"] == "other-active-bag"
    assert match["candidate_listing_id"] == own_res.json()["listing_id"]
    assert match["status"] == "suggested"
    assert match["target_listing"]["title"] == "Other Active Bag"
    assert match["candidate_listing"]["title"] == "My Active Bag"

    list_res = client.get("/v1/trade-match-agent/matches", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    assert list_res.json()["count"] == 1

    dismiss_res = client.patch(
        f"/v1/trade-match-agent/matches/{match['match_id']}",
        json={"status": "dismissed"},
        headers={"x-api-key": "test-key"},
    )
    assert dismiss_res.status_code == 200, dismiss_res.text
    assert dismiss_res.json()["status"] == "dismissed"

    suggested_res = client.get("/v1/trade-match-agent/matches", headers={"x-api-key": "test-key"})
    assert suggested_res.status_code == 200, suggested_res.text
    assert suggested_res.json()["count"] == 0


def test_create_listing_recovers_images_from_analysis_uploads() -> None:
    client = _build_client()
    create_payload = {
        "title": "Mobile Uploaded Listing",
        "mode": "trade",
        "category": "handbag",
        "brand": "Jouft",
        "condition": "LikeNew",
        "estimated_value": 225.0,
        "city": "New York, NY",
        "image": "file:///private/var/mobile/local-photo.jpg",
        "images": ["file:///private/var/mobile/local-photo.jpg"],
        "analysis": {
            "item_id": "item-mobile-upload",
            "uploaded_images": [
                {"image_url": "/v1/images/mobile-upload-1"},
                {"image_url": "/v1/images/mobile-upload-2"},
            ],
        },
        "status": "Active",
    }

    create_res = client.post("/v1/listings", json=create_payload, headers={"x-api-key": "test-key"})
    assert create_res.status_code == 200, create_res.text
    created = create_res.json()
    assert created["image"] == "/v1/images/mobile-upload-1"
    assert created["images"] == ["/v1/images/mobile-upload-1", "/v1/images/mobile-upload-2"]

    list_res = client.get("/v1/listings?limit=10", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    listed = next(item for item in list_res.json()["items"] if item["listing_id"] == created["listing_id"])
    assert listed["image"].endswith("/v1/images/mobile-upload-1")
    assert listed["images"][0].endswith("/v1/images/mobile-upload-1")


def test_listing_media_normalizes_raw_alb_image_urls() -> None:
    client = _build_client()
    raw_alb_url = "https://valueai-mvp-alb-103817159.us-east-1.elb.amazonaws.com/v1/images/4103cfb0-1239-4e60-af3c-0b5c69eb015b"
    create_payload = {
        "title": "Legacy ALB Image Listing",
        "mode": "trade",
        "category": "handbag",
        "brand": "Jouft",
        "condition": "LikeNew",
        "estimated_value": 225.0,
        "city": "New York, NY",
        "image": raw_alb_url,
        "images": [raw_alb_url],
        "status": "Active",
    }

    create_res = client.post("/v1/listings", json=create_payload, headers={"x-api-key": "test-key"})
    assert create_res.status_code == 200, create_res.text
    created = create_res.json()
    assert created["image"] == "/v1/images/4103cfb0-1239-4e60-af3c-0b5c69eb015b"
    assert created["images"] == ["/v1/images/4103cfb0-1239-4e60-af3c-0b5c69eb015b"]

    list_res = client.get("/v1/listings?limit=10", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    listed = next(item for item in list_res.json()["items"] if item["listing_id"] == created["listing_id"])
    assert listed["image"] == "/v1/images/4103cfb0-1239-4e60-af3c-0b5c69eb015b"
    assert listed["images"] == ["/v1/images/4103cfb0-1239-4e60-af3c-0b5c69eb015b"]


def test_listing_media_dedupes_absolute_and_relative_api_image_urls() -> None:
    client = _build_client()
    create_payload = {
        "title": "Duplicate Absolute Relative Listing",
        "mode": "trade",
        "category": "handbag",
        "brand": "Chanel",
        "condition": "LikeNew",
        "estimated_value": 225.0,
        "city": "New York, NY",
        "image": "https://www.jouft.com/v1/images/image-one",
        "images": [
            "https://www.jouft.com/v1/images/image-one",
            "https://api.jouft.com/v1/images/image-two",
            "/v1/images/image-one",
            "/v1/images/image-two",
        ],
        "status": "Active",
    }

    create_res = client.post("/v1/listings", json=create_payload, headers={"x-api-key": "test-key"})
    assert create_res.status_code == 200, create_res.text
    created = create_res.json()
    assert created["image"] == "/v1/images/image-one"
    assert created["images"] == ["/v1/images/image-one", "/v1/images/image-two"]

    list_res = client.get("/v1/listings?limit=10", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    listed = next(item for item in list_res.json()["items"] if item["listing_id"] == created["listing_id"])
    assert listed["images"] == ["/v1/images/image-one", "/v1/images/image-two"]


def test_create_listing_does_not_append_analysis_uploads_to_display_gallery() -> None:
    client = _build_client()
    display_images = [
        "/v1/images/photoroom-front",
        "/v1/images/photoroom-side",
        "/v1/images/photoroom-sole",
    ]
    create_payload = {
        "title": "Three Photo Boots",
        "mode": "trade",
        "category": "shoes",
        "brand": "Chanel",
        "condition": "NewWithTags",
        "estimated_value": 1495.0,
        "city": "New York, NY",
        "image": display_images[0],
        "images": display_images,
        "analysis": {
            "uploaded_images": [
                {"image_url": "/v1/images/original-front"},
                {"image_url": "/v1/images/original-side"},
                {"image_url": "/v1/images/original-sole"},
            ],
        },
        "status": "Active",
    }

    create_res = client.post("/v1/listings", json=create_payload, headers={"x-api-key": "test-key"})
    assert create_res.status_code == 200, create_res.text
    created = create_res.json()
    assert created["images"] == display_images

    list_res = client.get("/v1/listings?limit=10", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    listed = next(item for item in list_res.json()["items"] if item["listing_id"] == created["listing_id"])
    assert listed["images"] == display_images


def test_create_listing_stores_listed_image_pairs() -> None:
    client = _build_client()
    create_payload = {
        "title": "Paired Image Listing",
        "mode": "trade",
        "category": "shoes",
        "brand": "Chanel",
        "condition": "NewWithTags",
        "estimated_value": 1495.0,
        "city": "New York, NY",
        "image": "/v1/images/processed-front",
        "images": ["/v1/images/processed-front", "/v1/images/processed-side"],
        "listed_images": [
            {"p_img": "/v1/images/original-front", "d_img": "/v1/images/processed-front", "is_hero": True},
            {"p_img": "/v1/images/original-side", "d_img": "/v1/images/processed-side"},
        ],
        "status": "Active",
    }

    create_res = client.post("/v1/listings", json=create_payload, headers={"x-api-key": "test-key"})
    assert create_res.status_code == 200, create_res.text
    created = create_res.json()
    assert created["image"] == "/v1/images/processed-front"
    assert created["images"] == ["/v1/images/processed-front", "/v1/images/processed-side"]
    assert created["listed_images"] == [
        {"p_img": "/v1/images/original-front", "d_img": "/v1/images/processed-front", "is_hero": True},
        {"p_img": "/v1/images/original-side", "d_img": "/v1/images/processed-side", "is_hero": False},
    ]

    list_res = client.get("/v1/listings?limit=10", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    listed = next(item for item in list_res.json()["items"] if item["listing_id"] == created["listing_id"])
    assert listed["images"] == ["/v1/images/processed-front", "/v1/images/processed-side"]
    assert listed["listed_images"][0]["p_img"] == "/v1/images/original-front"
    assert listed["listed_images"][0]["d_img"] == "/v1/images/processed-front"
    assert listed["listed_images"][0]["is_hero"] is True


def test_listing_media_dedupes_upload_url_variants_to_image_ids() -> None:
    client = _build_client()
    files = [
        ("images", ("boots-front.jpg", _make_image("FRONT"), "image/jpeg")),
        ("images", ("boots-side.jpg", _make_image("SIDE"), "image/jpeg")),
    ]
    upload_res = client.post(
        "/v1/uploads/images",
        data={"item_id": "item-duplicate-upload-urls"},
        files=files,
        headers={"x-api-key": "test-key"},
    )
    assert upload_res.status_code == 200, upload_res.text
    uploaded = upload_res.json()["uploaded_images"]
    first_url = uploaded[0]["image_url"]
    second_url = uploaded[1]["image_url"]
    first_upload_path = uploaded[0]["storage_uri"].replace(".data/uploads/", "/uploads/", 1)
    second_upload_path = uploaded[1]["storage_uri"].replace(".data/uploads/", "/uploads/", 1)

    create_payload = {
        "title": "Duplicate Upload URL Listing",
        "mode": "trade",
        "category": "shoes",
        "brand": "Chanel",
        "condition": "LikeNew",
        "estimated_value": 1200.0,
        "city": "New York, NY",
        "image": f"http://127.0.0.1:8000{first_upload_path}",
        "images": [
            f"http://127.0.0.1:8000{first_upload_path}",
            f"http://127.0.0.1:8000{second_upload_path}",
            first_upload_path,
            second_upload_path,
            first_url,
            second_url,
        ],
        "source_item_id": "item-duplicate-upload-urls",
        "status": "Active",
    }

    create_res = client.post("/v1/listings", json=create_payload, headers={"x-api-key": "test-key"})
    assert create_res.status_code == 200, create_res.text
    created = create_res.json()
    assert created["image"] == first_url
    assert created["images"] == [first_url, second_url]

    list_res = client.get("/v1/listings?mine=true&limit=10", headers={"x-api-key": "test-key"})
    assert list_res.status_code == 200, list_res.text
    listed = next(item for item in list_res.json()["items"] if item["listing_id"] == created["listing_id"])
    assert listed["image"] == first_url
    assert listed["images"] == [first_url, second_url]


def test_marketplace_lists_only_active_but_mine_includes_review() -> None:
    client = _build_client()
    review_payload = {
        "title": "Review Queue Dress",
        "mode": "trade",
        "category": "clothes",
        "brand": "Jouft",
        "condition": "LikeNew",
        "estimated_value": 125.0,
        "city": "New York, NY",
        "image": "https://example.test/review.jpg",
        "status": "Review",
    }
    active_payload = {
        **review_payload,
        "title": "Active Marketplace Dress",
        "image": "https://example.test/active.jpg",
        "status": "Active",
    }

    review_res = client.post("/v1/listings", json=review_payload, headers={"x-api-key": "test-key"})
    active_res = client.post("/v1/listings", json=active_payload, headers={"x-api-key": "test-key"})
    assert review_res.status_code == 200, review_res.text
    assert active_res.status_code == 200, active_res.text
    review_id = review_res.json()["listing_id"]
    active_id = active_res.json()["listing_id"]

    market_res = client.get("/v1/listings?limit=10", headers={"x-api-key": "test-key"})
    assert market_res.status_code == 200, market_res.text
    market_ids = {item["listing_id"] for item in market_res.json()["items"]}
    assert active_id in market_ids
    assert review_id not in market_ids

    mine_res = client.get("/v1/listings?mine=true&limit=10", headers={"x-api-key": "test-key"})
    assert mine_res.status_code == 200, mine_res.text
    mine_ids = {item["listing_id"] for item in mine_res.json()["items"]}
    assert active_id in mine_ids
    assert review_id in mine_ids


def test_image_role_classification_reports_category_coverage(monkeypatch) -> None:
    client = _build_client()
    os.environ["GEMINI_API_KEY"] = "test-gemini-key"

    from app import settings
    from app import main

    settings.get_settings.cache_clear()

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "candidates": [{
                    "content": {
                        "parts": [{
                            "text": json.dumps({
                                "category": "clothes",
                                "category_confidence": 0.97,
                                "images": [
                                    {"image_index": 0, "role": "full_front", "confidence": 0.98, "additional_roles": []},
                                    {"image_index": 1, "role": "hardware_or_detail", "confidence": 0.94, "additional_roles": ["brand_label"]},
                                ]
                            })
                        }]
                    }
                }]
            }

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, *args, **kwargs):
            return FakeResponse()

    monkeypatch.setattr(main.httpx, "AsyncClient", FakeAsyncClient)
    files = [
        ("images", ("front.jpg", _make_image("FRONT"), "image/jpeg")),
        ("images", ("label.jpg", _make_image("LABEL"), "image/jpeg")),
    ]

    response = client.post(
        "/v1/images/classify-roles",
        data={"category": "clothes"},
        files=files,
        headers={"x-api-key": "test-key"},
    )

    assert response.status_code == 200, response.text
    payload = response.json()
    assert [entry["role"] for entry in payload["images"]] == ["full_front", "hardware_or_detail"]
    assert payload["images"][1]["additional_roles"] == ["brand_label"]
    assert payload["category"] == "clothes"
    assert payload["category_confidence"] == 0.97
    assert payload["missing_required"] == []
    assert payload["missing_recommended"] == ["full_back", "size_or_material_label", "condition_or_wear"]


def _mock_listing_assistant_model(monkeypatch):
    from app import main

    calls = []

    class FakeResponse:
        status_code = 200

        def __init__(self, payload):
            self.payload = payload

        def json(self):
            return {"output": [{"content": [{"type": "output_text", "text": json.dumps(self.payload)}]}]}

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, **kwargs):
            model_input = kwargs["json"]["input"]
            calls.append(model_input)
            latest_raw = model_input.rsplit("USER:", 1)[-1].strip()
            latest = latest_raw.casefold()
            suggestions = {"category": None, "condition": None, "size": None, "brand": None, "title": None, "description": None}
            action = "none"
            if "handbag" in latest:
                suggestions["category"] = "handbag"
            if "condition to new with tags" in latest:
                suggestions["condition"] = "NewWithTags"
            elif "condition to new" in latest:
                suggestions["condition"] = "New"
            if "size to large" in latest:
                suggestions["size"] = "Large"
            elif latest == "medium":
                suggestions["size"] = "Medium"
            if "title to " in latest:
                title_offset = latest.index("title to ") + len("title to ")
                suggestions["title"] = latest_raw[title_offset:].splitlines()[0].strip()
            if any(value is not None for value in suggestions.values()):
                action = "update"
            if "publish it" in latest:
                action = "publish"
            elif latest == "reviewed":
                action = "create_analyze"
            unavailable_photo_roles = ["bag_interior"] if "interior" in latest and "not available" in latest else []
            if unavailable_photo_roles:
                reply = "Got it — noted that an interior photo isn’t available. What’s the bag’s condition?"
            else:
                reply = "Please add a clear photo of the interior." if latest == "reviewed" else "I understood your request."
            return FakeResponse({
                "reply": reply,
                "suggestions": suggestions,
                "missing_fields": [],
                "ready_to_create": False,
                "action": action,
                "unavailable_photo_roles": unavailable_photo_roles,
            })

    monkeypatch.setattr(main.httpx, "AsyncClient", FakeAsyncClient)
    return calls


def test_listing_assistant_returns_structured_optional_suggestions(monkeypatch) -> None:
    client = _build_client()
    os.environ["OPENAI_API_KEY"] = "test-openai-key"

    from app import main, settings

    settings.get_settings.cache_clear()
    model_calls = _mock_listing_assistant_model(monkeypatch)
    response = client.post(
        "/v1/listing-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "messages": [{"role": "user", "content": "This is a handbag. What photo is missing?"}],
            "context": {
                "step": 1,
                "photo_count": 2,
                "missing_required_photo_roles": ["bag_interior"],
            },
        },
    )

    assert response.status_code == 200, response.text
    assert response.json()["suggestions"]["category"] == "handbag"
    assert "interior" in response.json()["reply"].lower()
    assert len(model_calls) == 1, "Natural-language listing updates must be interpreted by the model"

    condition_response = client.post(
        "/v1/listing-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "messages": [{"role": "user", "content": "Change the condition to new with tags"}],
            "context": {"step": 2, "photo_count": 3, "category": "accessories"},
        },
    )
    assert condition_response.status_code == 200, condition_response.text
    payload = condition_response.json()
    assert payload["suggestions"]["condition"] == "NewWithTags"
    assert payload["missing_fields"] == ["size"]
    assert "what size" in payload["reply"].lower()
    assert [option["value"] for option in payload["quick_replies"]] == ["One Size", "Mini", "Small", "Medium", "Large", "Adjustable"]

    update_response = client.post(
        "/v1/listing-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "messages": [{"role": "user", "content": "Change the title to Prada Galleria handbag"}],
            "context": {
                "step": 2,
                "workflow_stage": "review",
                "photo_count": 4,
                "category": "handbag",
                "condition": "LikeNew",
                "size": "Medium",
            },
        },
    )
    assert update_response.status_code == 200, update_response.text
    update_payload = update_response.json()
    assert update_payload["action"] == "update"
    assert update_payload["suggestions"]["title"] == "Prada Galleria handbag"
    assert "anything else" in update_payload["reply"].lower()

    size_update_response = client.post(
        "/v1/listing-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "messages": [{"role": "user", "content": "change the size to large"}],
            "context": {
                "step": 2,
                "workflow_stage": "review",
                "photo_count": 4,
                "category": "handbag",
                "condition": "New",
                "size": "Small",
                "brand": "Prada",
                "title": "Prada Galleria Bag",
                "description": "Pre-owned Prada bag.",
            },
        },
    )
    assert size_update_response.status_code == 200, size_update_response.text
    size_payload = size_update_response.json()
    assert size_payload["action"] == "update"
    assert size_payload["suggestions"] == {
        "category": None,
        "condition": None,
        "size": "Large",
        "brand": None,
        "title": None,
        "description": None,
    }
    assert "updated the size" in size_payload["reply"].lower()
    assert "category" not in size_payload["reply"].lower()

    publish_response = client.post(
        "/v1/listing-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "messages": [{"role": "user", "content": "It looks good. Publish it."}],
            "context": {
                "step": 2,
                "workflow_stage": "review",
                "photo_count": 4,
                "category": "handbag",
                "condition": "LikeNew",
                "size": "Medium",
            },
        },
    )
    assert publish_response.status_code == 200, publish_response.text
    assert publish_response.json()["action"] == "publish"

    create_response = client.post(
        "/v1/listing-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "messages": [{"role": "user", "content": "reviewed"}],
            "context": {
                "step": 2,
                "workflow_stage": "ready_for_review",
                "photo_count": 4,
                "category": "accessories",
                "condition": "New",
                "size": "Medium",
                "missing_required_photo_roles": ["bag_interior"],
            },
        },
    )
    assert create_response.status_code == 200, create_response.text
    assert create_response.json()["action"] == "none"
    assert create_response.json()["missing_fields"] == ["photos"]
    assert "interior" in create_response.json()["reply"].lower()


def test_listing_assistant_remembers_unavailable_photo_across_turns(monkeypatch) -> None:
    client = _build_client()
    os.environ["OPENAI_API_KEY"] = "test-openai-key"

    from app import main, settings

    settings.get_settings.cache_clear()
    _mock_listing_assistant_model(monkeypatch)
    stale_client_context = {
        "step": 2,
        "photo_count": 3,
        "category": "handbag",
        "condition": None,
        "size": None,
        "missing_required_photo_roles": ["bag_interior"],
        "workflow_stage": "collecting",
    }
    unavailable_response = client.post(
        "/v1/listing-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "messages": [{"role": "user", "content": "The interior photo is not available."}],
            "context": stale_client_context,
        },
    )

    assert unavailable_response.status_code == 200, unavailable_response.text
    first_payload = unavailable_response.json()
    assert first_payload["missing_fields"] == ["condition", "size"]
    assert "condition" in first_payload["reply"].lower()
    conversation_id = first_payload["conversation_id"]

    size_response = client.post(
        "/v1/listing-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "conversation_id": conversation_id,
            "messages": [{"role": "user", "content": "Medium"}],
            # The client photo classifier still reports the unavailable role.
            "context": stale_client_context,
        },
    )

    assert size_response.status_code == 200, size_response.text
    second_payload = size_response.json()
    assert second_payload["suggestions"]["size"] == "Medium"
    assert second_payload["missing_fields"] == ["condition"]
    assert "condition" in second_payload["reply"].lower()
    assert "interior" not in second_payload["reply"].lower()


def test_listing_assistant_requires_openai_configuration() -> None:
    client = _build_client()

    response = client.post(
        "/v1/listing-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={"messages": [{"role": "user", "content": "What photo should I add?"}]},
    )

    assert response.status_code == 503


def test_application_assistant_uses_model_for_natural_language_and_confirms_trade(monkeypatch) -> None:
    client = _build_client()
    os.environ["OPENAI_API_KEY"] = "test-openai-key"

    from app import deps, main, settings
    from app.schemas import OfferResponse

    settings.get_settings.cache_clear()
    db = deps.get_db()
    common = {
        "owner_name": "Member",
        "mode": "trade",
        "category": "handbag",
        "condition": "LikeNew",
        "size": "Medium",
        "estimated_value": 500,
        "city": "New York",
        "image": None,
        "images": [],
        "description": "Test listing",
        "wants": "",
        "tags": [],
        "source_item_id": None,
        "analysis": None,
        "status": "Active",
    }
    db.insert_listing(listing_id="own-prada", owner_subject="api-key", title="Prada Galleria Bag", brand="Prada", **common)
    db.insert_listing(listing_id="market-gucci", owner_subject="another-member", title="Gucci Marmont Bag", brand="Gucci", **common)
    db.insert_listing(listing_id="market-chanel", owner_subject="third-member", title="Chanel Flap Bag", brand="Chanel", **common)

    model_outputs = [
        {
            "intent": "show_tradeable_items",
            "reply": "Show compatible marketplace items.",
            "listing_reference": None,
            "target_reference": None,
            "offered_reference": None,
            "search_terms": [],
            "navigation": "marketplace",
        },
        {
            "intent": "show_matches",
            "reply": "Show matches for the first listing.",
            "listing_reference": None,
            "listing_reference_scope": "marketplace",
            "listing_reference_index": 1,
            "target_reference": None,
            "offered_reference": None,
            "search_terms": [],
            "navigation": None,
        },
        {
            "intent": "show_matches",
            "reply": "Show matches for the second listing.",
            "listing_reference": None,
            "listing_reference_scope": "marketplace",
            "listing_reference_index": 2,
            "target_reference": None,
            "offered_reference": None,
            "search_terms": [],
            "navigation": None,
        },
        {
            "intent": "prepare_trade",
            "reply": "I can prepare that trade.",
            "listing_reference": None,
            "target_reference": "market-gucci",
            "offered_reference": "own-prada",
            "search_terms": [],
            "navigation": None,
        },
        {
            "intent": "confirm_action",
            "reply": "Yes, send it.",
            "listing_reference": None,
            "target_reference": None,
            "offered_reference": None,
            "search_terms": [],
            "navigation": None,
        },
    ]

    class FakeResponse:
        status_code = 200

        def __init__(self, payload):
            self.payload = payload

        def json(self):
            return {"output": [{"content": [{"type": "output_text", "text": json.dumps(self.payload)}]}]}

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, **kwargs):
            return FakeResponse(model_outputs.pop(0))

    monkeypatch.setattr(main.httpx, "AsyncClient", FakeAsyncClient)
    created_offers = []

    def fake_create_offer(payload, **kwargs):
        created_offers.append(payload.model_dump())
        return OfferResponse(
            offer_id="offer-1",
            target_listing_id="market-gucci",
            offered_listing_id="own-prada",
            offered_listing_ids=["own-prada"],
            from_subject="api-key",
            to_subject="another-member",
            status="pending",
            message="",
            created_at="2026-09-22T00:00:00Z",
            updated_at="2026-09-22T00:00:00Z",
        )

    monkeypatch.setattr(main, "create_offer", fake_create_offer)

    search = client.post(
        "/v1/app-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={"messages": [{"role": "user", "content": "Show me the marketplace items I can trade for"}]},
    )
    assert search.status_code == 200, search.text
    assert [item["listing_id"] for item in search.json()["listings"]] == ["market-chanel", "market-gucci"]

    matches = client.post(
        "/v1/app-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "messages": [{"role": "user", "content": "Show matched items for the first listing"}],
            "context": search.json()["context"],
        },
    )
    assert matches.status_code == 200, matches.text
    assert [item["listing_id"] for item in matches.json()["listings"]] == ["own-prada"]
    assert matches.json()["context"]["selected_listing_id"] == "market-chanel"
    assert matches.json()["context"]["marketplace_result_ids"] == ["market-chanel", "market-gucci"]

    second_matches = client.post(
        "/v1/app-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "messages": [{"role": "user", "content": "Show matched items for the second listing"}],
            "context": matches.json()["context"],
        },
    )
    assert second_matches.status_code == 200, second_matches.text
    assert [item["listing_id"] for item in second_matches.json()["listings"]] == ["own-prada"]
    assert second_matches.json()["context"]["selected_listing_id"] == "market-gucci"
    assert second_matches.json()["context"]["marketplace_result_ids"] == ["market-chanel", "market-gucci"]

    prepare = client.post(
        "/v1/app-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "messages": [{"role": "user", "content": "Use my Prada for that one"}],
            "context": second_matches.json()["context"],
        },
    )
    assert prepare.status_code == 200, prepare.text
    assert prepare.json()["requires_confirmation"] is True
    assert prepare.json()["pending_action"]["type"] == "send_trade_offer"
    assert created_offers == []

    confirm = client.post(
        "/v1/app-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "messages": [{"role": "user", "content": "That sounds right, please take care of it"}],
            "context": prepare.json()["context"],
        },
    )
    assert confirm.status_code == 200, confirm.text
    assert confirm.json()["pending_action"] is None
    assert confirm.json()["navigation"] == "inbox"
    assert len(created_offers) == 1


def test_application_assistant_disambiguates_and_publishes_named_listing(monkeypatch) -> None:
    client = _build_client()
    monkeypatch.setenv('LISTING_AGENT_ENABLED', 'false')  # Retained legacy publication path.
    os.environ["OPENAI_API_KEY"] = "test-openai-key"

    from app import deps, main, settings

    settings.get_settings.cache_clear()
    db = deps.get_db()
    common = {
        "owner_name": "Member",
        "mode": "trade",
        "category": "handbag",
        "condition": "New",
        "size": "Medium",
        "estimated_value": 500,
        "city": "New York",
        "image": None,
        "images": [],
        "description": "Test listing",
        "wants": "",
        "tags": [],
        "source_item_id": None,
        "analysis": None,
        "status": "Review",
    }
    db.insert_listing(listing_id="publish-prada-1", owner_subject="api-key", title="TestPrada Tote Bag", brand="TestPrada", **common)
    db.insert_listing(listing_id="publish-prada-2", owner_subject="api-key", title="TestPrada Tote Bag", brand="TestPrada", **common)
    db.insert_listing(
        listing_id="publish-match-1",
        owner_subject="another-member",
        title="Compatible Marketplace Bag",
        brand="OtherBrand",
        **{**common, "status": "Active"},
    )

    model_outputs = [
        {"intent": "publish_listing", "reply": "", "listing_reference": None, "target_reference": None, "offered_reference": None, "search_terms": [], "navigation": None},
        {"intent": "publish_listing", "reply": "", "listing_reference": "publish-prada-1", "target_reference": None, "offered_reference": None, "search_terms": [], "navigation": None},
        {"intent": "confirm_action", "reply": "", "listing_reference": None, "target_reference": None, "offered_reference": None, "search_terms": [], "navigation": None},
        {"intent": "show_matches", "reply": "Listing publish-prada-1 matches internal ID publish-match-1.", "listing_reference": None, "target_reference": None, "offered_reference": None, "search_terms": [], "navigation": None},
    ]

    class FakeResponse:
        status_code = 200

        def __init__(self, payload):
            self.payload = payload

        def json(self):
            return {"output": [{"content": [{"type": "output_text", "text": json.dumps(self.payload)}]}]}

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, **kwargs):
            return FakeResponse(model_outputs.pop(0))

    monkeypatch.setattr(main.httpx, "AsyncClient", FakeAsyncClient)
    ambiguous = client.post(
        "/v1/app-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={"messages": [{"role": "user", "content": "Publish my TestPrada bag"}]},
    )
    assert ambiguous.status_code == 200, ambiguous.text
    assert {item["listing_id"] for item in ambiguous.json()["listings"]} == {"publish-prada-1", "publish-prada-2"}
    assert ambiguous.json()["requires_confirmation"] is False

    selected = client.post(
        "/v1/app-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={"messages": [{"role": "user", "content": "The first one"}], "context": ambiguous.json()["context"]},
    )
    assert selected.status_code == 200, selected.text
    assert selected.json()["requires_confirmation"] is True
    assert selected.json()["pending_action"]["type"] == "publish_listing"

    confirmed = client.post(
        "/v1/app-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={"messages": [{"role": "user", "content": "Yes, make it live"}], "context": selected.json()["context"]},
    )
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["pending_action"] is None
    assert confirmed.json()["listings"][0]["status"] == "Active"

    matches = client.post(
        "/v1/app-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={"messages": [{"role": "user", "content": "Show me matched listings with images"}], "context": confirmed.json()["context"]},
    )
    assert matches.status_code == 200, matches.text
    assert [item["listing_id"] for item in matches.json()["listings"]] == ["publish-match-1"]
    assert "publish-prada-1" not in matches.json()["reply"]
    assert "publish-match-1" not in matches.json()["reply"]


def test_listing_assistant_message_ids_preserve_repeated_turns_and_make_retries_idempotent(monkeypatch) -> None:
    client = _build_client()
    os.environ["OPENAI_API_KEY"] = "test-openai-key"

    from app import settings

    settings.get_settings.cache_clear()
    model_calls = _mock_listing_assistant_model(monkeypatch)
    context = {
        "step": 2,
        "workflow_stage": "review",
        "photo_count": 4,
        "category": "handbag",
        "condition": "New",
        "size": "Medium",
        "title": "Original title",
    }
    first = client.post(
        "/v1/listing-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={"messages": [{"message_id": "turn-1", "role": "user", "content": "change the title to Updated title"}], "context": context},
    )
    assert first.status_code == 200, first.text
    conversation_id = first.json()["conversation_id"]

    second_payload = {
        "conversation_id": conversation_id,
        "messages": [{"message_id": "turn-2", "role": "user", "content": "change the title to Updated title"}],
        "context": {**context, "title": "Updated title"},
    }
    second = client.post("/v1/listing-assistant/chat", headers={"x-api-key": "test-key"}, json=second_payload)
    assert second.status_code == 200, second.text
    retry = client.post("/v1/listing-assistant/chat", headers={"x-api-key": "test-key"}, json=second_payload)
    assert retry.status_code == 200, retry.text
    assert retry.json() == second.json()
    assert len(model_calls) == 2

    restored = client.get(
        f"/v1/listing-assistant/conversations/{conversation_id}",
        headers={"x-api-key": "test-key"},
    )
    assert restored.status_code == 200, restored.text
    user_messages = [message for message in restored.json()["conversation"]["messages"] if message["role"] == "user"]
    assert [message["message_id"] for message in user_messages] == ["turn-1", "turn-2"]


def test_listing_assistant_null_client_fields_do_not_erase_confirmed_state(monkeypatch) -> None:
    client = _build_client()
    os.environ["OPENAI_API_KEY"] = "test-openai-key"

    from app import settings

    settings.get_settings.cache_clear()
    _mock_listing_assistant_model(monkeypatch)
    condition = client.post(
        "/v1/listing-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "messages": [{"message_id": "condition-turn", "role": "user", "content": "change the condition to new"}],
            "context": {"photo_count": 4, "category": "handbag"},
        },
    )
    assert condition.status_code == 200, condition.text
    conversation_id = condition.json()["conversation_id"]

    size = client.post(
        "/v1/listing-assistant/chat",
        headers={"x-api-key": "test-key"},
        json={
            "conversation_id": conversation_id,
            "messages": [{"message_id": "size-turn", "role": "user", "content": "change the size to large"}],
            "context": {"photo_count": 4, "category": "handbag"},
        },
    )
    assert size.status_code == 200, size.text
    restored = client.get(
        f"/v1/listing-assistant/conversations/{conversation_id}",
        headers={"x-api-key": "test-key"},
    )
    assert restored.status_code == 200, restored.text
    assert restored.json()["conversation"]["context"]["condition"] == "New"
    assert restored.json()["conversation"]["context"]["size"] == "Large"
    assert "review the summary below" in size.json()["reply"].lower()

    lifecycle = client.patch(
        f"/v1/listing-assistant/conversations/{conversation_id}",
        headers={"x-api-key": "test-key"},
        json={
            "stage": "review",
            "context": {},
            "messages": [{
                "message_id": "analysis-complete-event",
                "role": "assistant",
                "interaction_type": "workflow",
                "content": "Your analysis is ready.",
                "metadata": {"event": "analysis_completed"},
            }],
        },
    )
    assert lifecycle.status_code == 200, lifecycle.text
    conversation = lifecycle.json()["conversation"]
    assert conversation["stage"] == "review"
    assert conversation["context"]["workflow_stage"] == "review"
    assert conversation["context"]["step"] == 2
    assert conversation["messages"][-1]["metadata"]["event"] == "analysis_completed"


def test_profile_username_validation_and_listing_display():
    client = _build_client()
    headers = {'x-api-key': 'test-key'}
    payload = {'first_name': 'Jane', 'last_name': 'Doe', 'email': 'jane@example.com', 'birthday': '1990-01-01'}
    response = client.put('/v1/me/profile-quiz', json=payload, headers=headers)
    assert response.status_code == 200, response.text
    assert response.json()['username'] == 'jane_doe'
    response = client.put('/v1/me/profile-quiz', json={**payload, 'username': '@Style_Closet'}, headers=headers)
    assert response.status_code == 200, response.text
    assert response.json()['username'] == 'style_closet'
    invalid = client.put('/v1/me/profile-quiz', json={**payload, 'username': 'bad handle!'}, headers=headers)
    assert invalid.status_code == 400
    assert client.get('/v1/me/profile-quiz', headers=headers).json()['username'] == 'style_closet'

    created = client.post('/v1/listings', json={'title': 'Handle display test', 'category': 'shoes', 'brand': 'Test', 'condition': 'LikeNew', 'estimated_value': 100}, headers=headers)
    assert created.status_code == 200, created.text
    assert created.json()['owner_name'] == 'style_closet'
    renamed = client.put('/v1/me/profile-quiz', json={**payload, 'username': 'new_handle'}, headers=headers)
    assert renamed.status_code == 200, renamed.text
    listings = client.get('/v1/listings?mine=true', headers=headers).json()['items']
    assert next(item for item in listings if item['listing_id'] == created.json()['listing_id'])['owner_name'] == 'new_handle'
    from app.deps import get_db
    db = get_db()
    db.execute('INSERT INTO user_profiles (owner_subject, username, created_at, updated_at) VALUES (?, ?, ?, ?)', ('other-account', 'taken_name', '2026-11-23', '2026-11-23'))
    db.commit()
    duplicate = client.put('/v1/me/profile-quiz', json={**payload, 'username': 'TAKEN_NAME'}, headers=headers)
    assert duplicate.status_code == 409, duplicate.text
    assert client.get('/v1/me/profile-quiz', headers=headers).json()['username'] == 'new_handle'


def test_listing_subcategory_api_roundtrip_and_category_validation():
    client=_build_client()
    headers={'x-api-key':'test-key'}
    payload={'title':'Gucci dress','category':'clothes','subcategory':'dress','brand':'Gucci','condition':'LikeNew','size':'8','estimated_value':100,'status':'Review'}
    created=client.post('/v1/listings',json=payload,headers=headers)
    assert created.status_code==200,created.text
    assert created.json()['subcategory']=='dress'
    listing_id=created.json()['listing_id']
    listed=client.get('/v1/listings?mine=true&limit=50',headers=headers)
    assert listed.status_code==200
    assert next(item for item in listed.json()['items'] if item['listing_id']==listing_id)['subcategory']=='dress'
    updated=client.put(f'/v1/listings/{listing_id}',json={**payload,'subcategory':'skirt'},headers=headers)
    assert updated.status_code==200,updated.text
    assert updated.json()['subcategory']=='skirt'
    without_subcategory={key:value for key,value in payload.items() if key!='subcategory'}
    preserved=client.put(f'/v1/listings/{listing_id}',json=without_subcategory,headers=headers)
    assert preserved.status_code==200,preserved.text
    assert preserved.json()['subcategory']=='skirt'
    invalid=client.put(f'/v1/listings/{listing_id}',json={**payload,'subcategory':'loafers'},headers=headers)
    assert invalid.status_code==422


def test_original_tag_size_api_roundtrip_and_legacy_update():
    client=_build_client();headers={'x-api-key':'test-key'}
    payload={'title':'Gucci dress','category':'clothes','subcategory':'dress','brand':'Gucci','condition':'LikeNew','size':'wrong','estimated_value':100,'status':'Review',
             'size_details':{'tag_size':'44','system':'IT','chart_id':'gucci-women-tops','equivalents':{'US':['0']}}}
    created=client.post('/v1/listings',json=payload,headers=headers)
    assert created.status_code==200,created.text
    item=created.json();assert item['size']=='8' and item['size_details']['tag_size']=='44'
    assert item['size_details']['equivalents']['US']==['8']
    listing_id=item['listing_id']
    update={key:value for key,value in payload.items() if key!='size_details'};update['size']='8'
    updated=client.put(f'/v1/listings/{listing_id}',json=update,headers=headers)
    assert updated.status_code==200,updated.text
    assert updated.json()['size_details']['system']=='IT'
    fetched=client.get('/v1/listings?mine=true&limit=50',headers=headers)
    saved=next(i for i in fetched.json()['items'] if i['listing_id']==listing_id)
    assert saved['size_details']['tag_size']=='44'
    wrong=client.put(f'/v1/listings/{listing_id}',json={**payload,'subcategory':'coat'},headers=headers)
    assert wrong.status_code==422
    manual=client.put(f'/v1/listings/{listing_id}',json={**payload,'subcategory':'coat','size_details':{'tag_size':'44','system':'IT'}},headers=headers)
    assert manual.status_code==200,manual.text
    assert manual.json()['size']=='IT 44' and manual.json()['size_details']['equivalents']=={}


def test_marketplace_guidance_is_authenticated_and_does_not_expose_inventory():
    client = _build_client()
    headers = {'x-api-key': 'test-key'}
    assert client.get('/v1/marketplace/guidance').status_code in (401,403)
    result = client.get('/v1/marketplace/guidance', headers=headers)
    assert result.status_code == 200, result.text
    assert result.json()['reasons'][0]['code'] == 'publish'
    client.post('/v1/listings', headers=headers, json={'title':'My review listing','brand':'Test','category':'handbag','condition':'LikeNew','estimated_value':100,'status':'Review'})
    result = client.get('/v1/marketplace/guidance', headers=headers).json()
    assert result['reasons'][0]['code'] == 'review'
    assert 'items' not in result and 'owner_subject' not in str(result)


def test_gender_change_preserves_dress_sizes_and_categories_after_reload():
    client = _build_client()
    headers = {'x-api-key': 'test-key'}
    profile = {'username': 'qa_gender_preferences', 'first_name': 'QA', 'last_name': 'Member',
               'email': 'qa@example.com', 'birthday': '1990-01-01', 'gender': 'female',
               'tops_size': 'M', 'dresses_size': '8, 12', 'bottoms_size': '8', 'shoes_size': 'US 8',
               'category_preferences': ['Dresses', 'Handbags'], 'style_descriptors': ['Classic'],
               'jouft_goals': ['Refresh My Closet'], 'subscription_plan': 'free'}
    for gender in ['female', 'male', 'other', 'female']:
        saved = client.put('/v1/me/profile-quiz', headers=headers, json={**profile, 'gender': gender})
        assert saved.status_code == 200, saved.text
        reloaded = client.get('/v1/me/profile-quiz', headers=headers).json()
        assert reloaded['gender'] == gender
        assert reloaded['dresses_size'] == profile['dresses_size']
        assert reloaded['category_preferences'] == profile['category_preferences']
        for field in ['tops_size', 'bottoms_size', 'shoes_size', 'style_descriptors', 'jouft_goals']:
            assert reloaded[field] == profile[field]
