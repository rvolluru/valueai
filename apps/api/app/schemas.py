from __future__ import annotations

from typing import Any, Literal, TypeAlias

from pydantic import BaseModel, Field, model_validator
from .listing_subcategories import ALL_SUBCATEGORIES, validate_subcategory


ConditionGrade: TypeAlias = Literal["NewWithTags", "New", "LikeNew"]


class BrandOut(BaseModel):
    name: str
    confidence: float
    evidence: str


class IssueOut(BaseModel):
    type: str
    severity: str
    location: str = "unknown"


class ConditionOut(BaseModel):
    grade: ConditionGrade
    confidence: float
    issues: list[IssueOut] = Field(default_factory=list)


class UploadedImageOut(BaseModel):
    image_id: str
    role_hint: str | None = None
    storage_uri: str
    image_url: str


class AnalyzeResponse(BaseModel):
    item_id: str
    category: Literal["clothes", "shoes", "handbag", "accessories"]
    brand: BrandOut
    condition: ConditionOut
    user_condition: ConditionGrade | None = None
    valuation: dict[str, Any] | None = None
    item_profile: dict[str, Any] | None = None
    requested_photos: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    uploaded_images: list[UploadedImageOut] = Field(default_factory=list)
    debug: dict[str, Any] | None = None


class UploadImagesResponse(BaseModel):
    item_id: str
    uploaded_images: list[UploadedImageOut] = Field(default_factory=list)


class ImageRoleClassification(BaseModel):
    image_index: int = Field(ge=0)
    role: str
    confidence: float = Field(ge=0, le=1)
    additional_roles: list[str] = Field(default_factory=list)


class ImageRoleClassificationResponse(BaseModel):
    category: str
    category_confidence: float = Field(ge=0, le=1)
    images: list[ImageRoleClassification] = Field(default_factory=list)
    required_roles: list[str] = Field(default_factory=list)
    recommended_roles: list[str] = Field(default_factory=list)
    missing_required: list[str] = Field(default_factory=list)
    missing_recommended: list[str] = Field(default_factory=list)
    elapsed_ms: float
    warning: str | None = None


class ListingAssistantMessage(BaseModel):
    message_id: str | None = Field(default=None, max_length=120)
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)
    interaction_type: Literal["typed", "quick_reply", "workflow"] = "typed"
    metadata: dict = Field(default_factory=dict)


class ListingAssistantContext(BaseModel):
    step: Literal[1, 2] = 1
    category: Literal["clothes", "shoes", "handbag", "accessories"] | None = None
    condition: ConditionGrade | None = None
    size: str | None = Field(default=None, max_length=80)
    photo_count: int = Field(default=0, ge=0, le=6)
    identified_photo_roles: list[str] = Field(default_factory=list, max_length=20)
    missing_required_photo_roles: list[str] = Field(default_factory=list, max_length=10)
    unavailable_photo_roles: list[str] = Field(default_factory=list, max_length=10)
    workflow_stage: Literal["collecting", "ready_for_review", "analyzing", "review", "published", "failed"] | None = None
    listing_id: str | None = Field(default=None, max_length=120)
    brand: str | None = Field(default=None, max_length=200)
    title: str | None = Field(default=None, max_length=300)
    description: str | None = Field(default=None, max_length=4000)


class ListingAssistantRequest(BaseModel):
    conversation_id: str | None = Field(default=None, max_length=120)
    messages: list[ListingAssistantMessage] = Field(min_length=1, max_length=12)
    context: ListingAssistantContext = Field(default_factory=ListingAssistantContext)


class ListingAssistantSuggestions(BaseModel):
    category: Literal["clothes", "shoes", "handbag", "accessories"] | None = None
    condition: ConditionGrade | None = None
    size: str | None = Field(default=None, max_length=80)
    brand: str | None = Field(default=None, max_length=200)
    title: str | None = Field(default=None, max_length=300)
    description: str | None = Field(default=None, max_length=4000)


class ListingAssistantResponse(BaseModel):
    conversation_id: str | None = None
    reply: str
    suggestions: ListingAssistantSuggestions = Field(default_factory=ListingAssistantSuggestions)
    missing_fields: list[Literal["photos", "category", "condition", "size"]] = Field(default_factory=list)
    ready_to_create: bool = False
    stage: Literal["collecting", "ready_for_review", "analyzing", "review", "published", "failed"] = "collecting"
    quick_replies: list[dict] = Field(default_factory=list)
    action: Literal["none", "create_analyze", "update", "publish"] = "none"


class ListingConversationUpdateRequest(BaseModel):
    stage: Literal["collecting", "ready_for_review", "analyzing", "review", "published", "failed"]
    listing_id: str | None = Field(default=None, max_length=120)
    context: dict = Field(default_factory=dict)
    messages: list[ListingAssistantMessage] = Field(default_factory=list, max_length=10)


class AppAssistantContext(BaseModel):
    result_listing_ids: list[str] = Field(default_factory=list, max_length=20)
    marketplace_result_ids: list[str] = Field(default_factory=list, max_length=20)
    closet_result_ids: list[str] = Field(default_factory=list, max_length=20)
    selected_listing_id: str | None = Field(default=None, max_length=120)
    source_listing_id: str | None = Field(default=None, max_length=120)
    listing_agent_session_id: str | None = Field(default=None, max_length=120)
    listing_stage: str | None = Field(default=None, max_length=40)
    pending_operation: str | None = Field(default=None, max_length=40)
    displayed_domain: Literal['closet', 'marketplace'] | None = None
    pending_action: dict | None = None
    active_screen: str | None = Field(default=None, max_length=80)


class AppAssistantRequest(BaseModel):
    messages: list[ListingAssistantMessage] = Field(min_length=1, max_length=20)
    context: AppAssistantContext = Field(default_factory=AppAssistantContext)


class AppAssistantResponse(BaseModel):
    reply: str
    intent: Literal[
        "create_listing", "review_listing", "publish_listing", "show_closet", "search_marketplace", "show_tradeable_items", "show_matches",
        "prepare_trade", "confirm_action", "cancel_action", "show_trades",
        "track_shipping", "navigate", "help", "view_photos", "view_item",
    ] = "help"
    navigation: Literal["create", "closet", "marketplace", "inbox", "profile"] | None = None
    review_listing_id: str | None = None
    photo_view: dict | None = None
    listings: list[dict] = Field(default_factory=list)
    trades: list[dict] = Field(default_factory=list)
    shipments: list[dict] = Field(default_factory=list)
    pending_action: dict | None = None
    requires_confirmation: bool = False
    context: AppAssistantContext = Field(default_factory=AppAssistantContext)


class PresignImageUploadItem(BaseModel):
    filename: str | None = None
    content_type: str = "image/jpeg"
    content_length: int | None = Field(default=None, ge=0)


class PresignImageUploadRequest(BaseModel):
    item_id: str | None = None
    images: list[PresignImageUploadItem] = Field(default_factory=list)


class PresignedImageUploadSlot(BaseModel):
    image_id: str
    role_hint: str | None = None
    storage_uri: str
    image_url: str
    upload_url: str
    method: str = "PUT"
    headers: dict[str, str] = Field(default_factory=dict)
    expires_in: int = 900


class PresignImageUploadResponse(BaseModel):
    item_id: str
    upload_slots: list[PresignedImageUploadSlot] = Field(default_factory=list)


class ConfirmPresignedImageUploadItem(BaseModel):
    image_id: str
    filename: str | None = None
    content_type: str = "image/jpeg"
    storage_uri: str
    role_hint: str | None = None
    content_hash: str | None = None


class ConfirmPresignedImageUploadRequest(BaseModel):
    item_id: str
    uploaded_images: list[ConfirmPresignedImageUploadItem] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: str


class DependencyHealthCheck(BaseModel):
    name: str
    status: Literal["ok", "degraded", "down", "not_configured"]
    latency_ms: float | None = None
    message: str | None = None
    checked_at: str


class DependencyHealthResponse(BaseModel):
    status: Literal["ok", "degraded", "down"]
    checks: list[DependencyHealthCheck] = Field(default_factory=list)


class VersionResponse(BaseModel):
    version: str


class ShippingAddress(BaseModel):
    label: str | None = None
    full_name: str | None = None
    address_line1: str | None = None
    address_line2: str | None = None
    city: str | None = None
    state: str | None = None
    postal_code: str | None = None
    country: str | None = None
    is_default: bool = False


class UserProfileQuizUpdateRequest(BaseModel):
    username: str | None = Field(default=None, max_length=41)
    first_name: str | None = None
    last_name: str | None = None
    email: str | None = None
    gender: Literal["female", "male", "other"] | None = None
    birthday: str | None = None
    tops_size: str | None = None
    dresses_size: str | None = None
    bottoms_size: str | None = None
    shoes_size: str | None = None
    category_preferences: list[str] = Field(default_factory=list)
    style_descriptors: list[str] = Field(default_factory=list)
    jouft_goals: list[str] = Field(default_factory=list)
    shipping_full_name: str | None = None
    shipping_address_line1: str | None = None
    shipping_address_line2: str | None = None
    shipping_city: str | None = None
    shipping_state: str | None = None
    shipping_postal_code: str | None = None
    shipping_country: str | None = None
    shipping_email: str | None = None
    shipping_phone: str | None = None
    shipping_addresses: list[ShippingAddress] = Field(default_factory=list)
    subscription_plan: str | None = None
    subscription_billing_cycle: Literal["monthly", "annual"] | None = None
    subscription_status: str | None = None
    subscription_renewal_date: str | None = None
    payment_methods: list[str] = Field(default_factory=list)


class UserProfileQuizResponse(UserProfileQuizUpdateRequest):
    subscription_trial: dict | None = None
    owner_subject: str
    created_at: str
    updated_at: str


class ClientStateUpdateRequest(BaseModel):
    alert_preferences: dict[str, bool] | None = None
    liked_listing_ids: list[str] | None = None


class ClientStateResponse(BaseModel):
    owner_subject: str
    alert_preferences: dict[str, bool] = Field(default_factory=dict)
    liked_listing_ids: list[str] = Field(default_factory=list)
    created_at: str
    updated_at: str


class UserNotificationResponse(BaseModel):
    notification_id: str
    owner_subject: str
    actor_subject: str | None = None
    type: str
    title: str
    body: str
    entity_id: str | None = None
    action_tab: str | None = None
    created_at: str
    read_at: str | None = None


class AdminSupportNoteCreateRequest(BaseModel):
    entity_type: Literal["listing", "analysis", "trade", "billing", "user"]
    entity_id: str
    category: Literal["valuation_dispute", "auth_risk", "refund", "trade_support", "analysis_support", "general"]
    status: Literal["open", "investigating", "resolved", "rejected"] = "open"
    note: str = ""


class AdminImpersonationRequest(BaseModel):
    user_subject: str = Field(min_length=1, max_length=255)


class AdminIncidentUpdateRequest(BaseModel):
    status: Literal["open", "investigating", "correction_approved", "fix_ready", "deployed", "resolved"]
    owner_subject: str | None = Field(default=None, max_length=255)
    root_cause: str | None = Field(default=None, max_length=4000)
    expected: dict[str, Any] = Field(default_factory=dict)
    fix_reference: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=4000)


class AdminEvaluationRunRequest(BaseModel):
    outcome: Literal["auto", "passed", "failed"] = "auto"
    notes: str = Field(default="", max_length=4000)


class ExperienceEventCreateRequest(BaseModel):
    event_name: Literal[
        "screen_viewed",
        "profile_started",
        "profile_saved",
        "listing_started",
        "listing_photos_added",
        "listing_photo_check_failed",
        "photo_check_timeout",
        "listing_analysis_started",
        "listing_analysis_failed",
        "listing_created",
        "listing_published",
        "marketplace_listing_viewed",
        "trade_composer_started",
        "trade_offer_submitted",
        "support_started",
        "support_submitted",
        "ui_error",
    ]
    session_id: str = Field(min_length=1, max_length=100)
    platform: Literal["web", "ios", "android"]
    screen: str | None = Field(default=None, max_length=80)
    entity_type: Literal["listing", "trade", "profile", "support"] | None = None
    entity_id: str | None = Field(default=None, max_length=120)
    properties: dict[str, str | int | float | bool | None] = Field(default_factory=dict)


class PushTokenRegisterRequest(BaseModel):
    token: str
    device_id: str | None = None
    platform: str | None = None


class PaymentMethodCreateRequest(BaseModel):
    method_type: Literal["card", "apple_pay", "paypal", "link"]
    provider: Literal["stripe", "paypal"] = "stripe"
    label: str | None = None
    last4: str | None = None
    brand: str | None = None
    exp_month: int | None = None
    exp_year: int | None = None
    email: str | None = None
    provider_token: str | None = None
    is_default: bool = False


class StripeAttachPaymentMethodRequest(BaseModel):
    payment_method_id: str
    is_default: bool = False


class PaymentMethodResponse(BaseModel):
    payment_method_id: str
    owner_subject: str
    provider: str
    method_type: Literal["card", "apple_pay", "paypal", "link"]
    label: str | None = None
    last4: str | None = None
    brand: str | None = None
    exp_month: int | None = None
    exp_year: int | None = None
    email: str | None = None
    is_valid: bool = True
    invalid_reason: str | None = None
    is_default: bool = False
    created_at: str
    updated_at: str


class PaymentMethodListResponse(BaseModel):
    items: list[PaymentMethodResponse] = Field(default_factory=list)


class SubscriptionActivateRequest(BaseModel):
    plan: Literal["free", "starter_15", "pro_25"]
    billing_cycle: Literal["monthly", "annual"] = "monthly"
    payment_method_id: str | None = None
    consent_confirmed: bool = False
    terms_version: str | None = Field(default=None, max_length=80)
    authorization_text: str | None = Field(default=None, max_length=2000)
    platform: Literal["web", "ios", "android"] | None = None


class SubscriptionActivateResponse(BaseModel):
    owner_subject: str
    plan: str
    billing_cycle: str
    status: str
    renewal_date: str | None = None
    stripe_subscription_id: str | None = None
    message: str | None = None


class SubscriptionCancelRequest(BaseModel):
    cancel_at_period_end: bool = True


class TermsAcceptanceRequest(BaseModel):
    terms_version: str = Field(min_length=1, max_length=80)
    context: Literal["account", "subscription", "trade", "penalty"]
    acceptance_text: str = Field(min_length=1, max_length=2000)
    platform: Literal["web", "ios", "android"] | None = None


class ComplianceRequestCreate(BaseModel):
    request_type: Literal["access", "deletion", "correction"]
    details: str = Field(default="", max_length=4000)


class TradeCaseCreate(BaseModel):
    case_type: Literal["not_received", "not_as_described", "counterfeit", "damaged", "return", "shipping", "other"]
    description: str = Field(min_length=10, max_length=5000)
    evidence: list[str] = Field(default_factory=list, max_length=10)


class StripeSetupIntentResponse(BaseModel):
    provider: str = "stripe"
    client_secret: str | None = None
    customer_id: str | None = None
    publishable_key: str | None = None
    status: str
    message: str | None = None


class StripeSetupCheckoutRequest(BaseModel):
    success_url: str
    cancel_url: str


class StripeSetupCheckoutResponse(BaseModel):
    provider: str = "stripe"
    checkout_url: str | None = None
    session_id: str | None = None
    status: str
    message: str | None = None


class AuthMeResponse(BaseModel):
    provider: str = "clerk"
    user_id: str
    email: str | None = None
    username: str | None = None
    first_name: str | None = None
    last_name: str | None = None
    claims: dict[str, Any] | None = None


class ListedImage(BaseModel):
    p_img: str | None = None
    d_img: str | None = None
    is_hero: bool = False


class ListingSizeDetails(BaseModel):
    conversion_kind: Literal["brand", "general"] | None = None
    tag_size: str = Field(min_length=1, max_length=24)
    system: Literal["US", "IT", "EU", "FR", "UK", "ALPHA", "JEANS", "CM", "UNSPECIFIED"]
    chart_id: str | None = None
    equivalents: dict[str, list[str]] = Field(default_factory=dict)
    source_url: str | None = None
    verified_on: str | None = None


class ListingCreateRequest(BaseModel):
    title: str
    mode: Literal["trade"] = "trade"
    category: Literal["clothes", "shoes", "handbag", "accessories"]
    subcategory: str | None = Field(default=None, json_schema_extra={"enum": [None, *ALL_SUBCATEGORIES]})
    brand: str
    condition: ConditionGrade
    size: str | None = None
    size_details: ListingSizeDetails | None = None
    estimated_value: float = Field(default=0, ge=0)
    city: str = "Your area"
    image: str | None = None
    images: list[str] = Field(default_factory=list)
    listed_images: list[ListedImage] = Field(default_factory=list)
    description: str = ""
    wants: str = "Open to similar-value offers"
    tags: list[str] = Field(default_factory=list)
    source_item_id: str | None = None
    analysis: dict[str, Any] | None = None
    status: Literal["Analyzing", "Review", "AnalysisFailed", "Active", "Traded"] = "Review"
    mannequin_choice: Literal["include", "exclude"] | None = None
    mannequin_feedback: str = Field(default="", max_length=2000)

    @model_validator(mode="after")
    def category_subcategory_agree(self):
        normalized = validate_subcategory(self.category, self.subcategory)
        if normalized != self.subcategory:
            self.subcategory = normalized
        if self.size_details is not None:
            from .listing_sizes import resolve_size_details
            self.size, details = resolve_size_details(brand=self.brand, category=self.category,
                subcategory=self.subcategory, title=self.title, details=self.size_details.model_dump())
            self.size_details = ListingSizeDetails(**details)
        return self


class ListingResponse(ListingCreateRequest):
    listing_id: str
    owner_subject: str
    owner_name: str | None = None
    created_at: str


class ListingSupportRequest(BaseModel):
    reason: Literal[
        "incorrect_brand_or_title",
        "incorrect_valuation",
        "incorrect_condition",
        "missing_product_information",
        "image_processing_problem",
        "authentication_concern",
        "other",
    ]
    message: str = Field(min_length=10, max_length=4000)
    contact_email: str = Field(min_length=3, max_length=320)
    contact_name: str | None = Field(default=None, max_length=200)
    platform: Literal["web", "ios", "android"] | None = None
    app_version: str | None = Field(default=None, max_length=100)


class ListingSupportResponse(BaseModel):
    status: Literal["submitted"] = "submitted"
    thread_id: str
    listing_id: str


class AdminAnalysisCorrectionRequest(BaseModel):
    verdict: Literal["approved", "rejected"]
    error_category: Literal[
        "product_type_changed",
        "attribute_not_preserved",
        "mannequin_under_dressed",
        "incorrect_brand",
        "incorrect_condition",
        "incorrect_valuation",
        "other",
    ] | None = None
    expected_product_type: str | None = Field(default=None, max_length=120)
    expected: dict[str, Any] = Field(default_factory=dict)
    observed: dict[str, Any] = Field(default_factory=dict)
    prohibited_outcomes: list[str] = Field(default_factory=list, max_length=20)
    notes: str = Field(default="", max_length=4000)


class OfferCreateRequest(BaseModel):
    target_listing_id: str
    offered_listing_id: str | None = None
    offered_listing_ids: list[str] = Field(default_factory=list)
    message: str = ""


class OfferResponse(BaseModel):
    offer_id: str
    target_listing_id: str
    offered_listing_id: str = ""
    offered_listing_ids: list[str] = Field(default_factory=list)
    selected_offered_listing_id: str | None = None
    from_subject: str
    to_subject: str
    from_name: str | None = None
    to_name: str | None = None
    status: Literal["requested", "proposed", "pending", "accepted", "declined", "countered", "cancelled"] = "requested"
    accepted_by_from: bool = False
    accepted_by_to: bool = False
    from_receive_address: ShippingAddress | None = None
    to_receive_address: ShippingAddress | None = None
    message: str = ""
    created_at: str
    updated_at: str


class OfferWithListingsResponse(OfferResponse):
    target_listing: ListingResponse
    offered_listing: ListingResponse | None = None
    offered_listings: list[ListingResponse] = Field(default_factory=list)


class TradeMatchResponse(BaseModel):
    match_id: str
    viewer_subject: str
    target_listing_id: str
    candidate_listing_id: str
    score: float
    confidence: float
    rationale: str
    risk_flags: list[str] = Field(default_factory=list)
    status: Literal["suggested", "dismissed", "offered", "expired"] = "suggested"
    agent_version: str
    created_at: str
    updated_at: str
    target_listing: ListingResponse | None = None
    candidate_listing: ListingResponse | None = None


class TradeMatchRunResponse(BaseModel):
    status: Literal["ok", "disabled"] = "ok"
    generated_count: int
    expired_count: int = 0
    items: list[TradeMatchResponse] = Field(default_factory=list)


class TradeMatchListResponse(BaseModel):
    count: int
    items: list[TradeMatchResponse] = Field(default_factory=list)


class TradeMatchStatusUpdateRequest(BaseModel):
    status: Literal["suggested", "dismissed", "offered", "expired"]


class OfferActionRequest(BaseModel):
    status: Literal["accepted", "declined", "countered", "cancelled", "proposed"]
    receive_address: ShippingAddress | None = None
    selected_offered_listing_id: str | None = None
    proposed_listing_ids: list[str] = Field(default_factory=list)


class ShippingQuoteResponse(BaseModel):
    estimated_arrival_date: str | None = None
    delivery_estimate: str | None = None
    offer_id: str
    actor_subject: str
    status: str
    carrier: str
    service_level: str
    amount: str | None = None
    currency: str | None = None
    rate_id: str | None = None
    debug: str | None = None
    confirmation: dict | None = None
    expires_at: str | None = None


class ShippingLabelCreateRequest(BaseModel):
    payment_method_id: str | None = None
    refresh_purchase_id: str | None = None
    confirmed: bool = False
    rate_id: str | None = None


class InstagramShareResponse(BaseModel):
    status: Literal["queued", "published"]
    listing_id: str
    creation_id: str | None = None
    media_id: str | None = None
    detail: str | None = None
