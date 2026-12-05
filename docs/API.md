# API

Base path: `/v1`

Auth:

- Legacy/MVP: `x-api-key: <API_KEY>`
- Clerk (recommended): `Authorization: Bearer <clerk_session_jwt>`

UI:

- `GET /` serves a browser UI for testing uploads and viewing results/debug

## `GET /v1/auth/me`

Requires a Clerk bearer token.

Returns the authenticated Clerk user identity (and claims in debug/dev configurations).

Example response:

```json
{
  "provider": "clerk",
  "user_id": "user_2abc...",
  "email": "seller@example.com",
  "username": "sellerfit",
  "first_name": "Avery",
  "last_name": "Lane"
}
```

## `POST /v1/analyze`

Multipart form fields:

- `item_id` (optional; auto-generated if omitted)
- `images[]` (required, 1-4 files)
- `category` (optional): `clothes|shoes|handbag`
- `user_condition` (optional): `New|LikeNew|Good|Fair|Poor`
- `item_description` (optional): free-text description/title from user
- `purchase_year` (optional): integer year (used in valuation adjustment)
- `debug` (optional): `true|false`

Authentication for this endpoint:

- `x-api-key` OR Clerk `Authorization: Bearer ...`

Image expectations:

- `images[0]`: full item photo (required)
- `images[1..]`: recommended close-ups (tag/label, logo/hardware, monogram, defects)

Response:

```json
{
  "item_id": "item-2f9f7f1f-1f02-4f72-bf2f-0f1b0f4f0ef0",
  "category": "shoes",
  "brand": {
    "name": "Nike",
    "confidence": 0.88,
    "evidence": "ocr_tag"
  },
  "condition": {
    "grade": "Good",
    "confidence": 0.78,
    "issues": [
      {"type":"scuffs","severity":"light","location":"unknown"}
    ]
  },
  "user_condition": "Good",
  "item_profile": {
    "model_identification": {
      "name": "Bing Crystal Mule 85",
      "confidence": 0.87,
      "attributes": ["pointed toe", "crystal strap", "85mm heel"]
    },
    "authenticity_screen": {
      "verdict": "inconclusive",
      "confidence": 0.62,
      "reasons": ["logo placement appears consistent", "serial/craft code not visible"],
      "required_checks": ["interior serial stamp", "stitch count", "hardware engraving macro"],
      "disclaimer": "Screening only; not definitive authentication."
    },
    "retail_price_estimate": {
      "estimated_price": 995.0,
      "currency": "USD",
      "confidence": 0.71,
      "rationale": "Comparable current season listings indicate high-900s USD.",
      "references": [{"source":"brand_site","url":"https://..."}]
    },
    "resale_price_estimate": {
      "estimated_price": 420.0,
      "currency": "USD",
      "confidence": 0.66,
      "rationale": "Comparable pre-owned listings for same/similar model cluster in low-400s USD.",
      "condition_assumption": "Good",
      "references": [{"source":"poshmark","url":"https://..."}]
    }
  },
  "valuation": {
    "estimated_value": 185.0,
    "currency": "USD",
    "range_low": 157.25,
    "range_high": 212.75,
    "confidence": 0.62,
    "basis": "median_sold_comps_with_condition_adjustment",
    "comps_summary": {
      "count": 7,
      "median_sold_price": 250.0,
      "source_breakdown": {"stub": 7}
    }
  },
  "requested_photos": [],
  "warnings": [],
  "debug": {
    "uploads": [],
    "brand": {
      "evidence_boxes": [],
      "ocr": [],
      "brand_candidates": [],
      "thresholds": {
        "BRAND_ACCEPT_SCORE": 78,
        "BRAND_ACCEPT_SCORE_LOW": 70,
        "BRAND_GAP_MIN": 8
      }
    },
    "condition": {
      "crop": {},
      "category": {},
      "condition": {
        "probabilities": {
          "New": 0.08,
          "LikeNew": 0.18,
          "Good": 0.46,
          "Fair": 0.2,
          "Poor": 0.08
        }
      }
    },
    "valuation": {
      "base_market_value_median": 250.0,
      "condition_multiplier": 0.75,
      "issue_deduction_total": 0.03,
      "selected_comps": []
    }
  }
}
```

Notes:

- Brand decision uses configurable medium-threshold fusion rules (env vars).
- `requested_photos` is populated when brand evidence is weak/contradictory.
- `user_condition` can be supplied by the client and is persisted for future model-training use.
- When `user_condition` is supplied, valuation uses the user-provided condition grade as the pricing input until the model is trusted with enough training data.
- `warnings` includes a condition mismatch warning when the user marks an item as `New`/`LikeNew`/`Good` but the model flags it as `Fair`/`Poor`.
- Debug artifacts are saved to storage when `debug=true`.
- Optional GPT vision fallback can be enabled via env flags and runs only when OCR-based brand fusion returns `unknown`.
- Optional GPT item profiling enrichment can be enabled via env flags (`GPT_ITEM_PROFILE_ENABLED=true`) to return:
  - exact model identification (best effort)
  - authenticity screening (`likely_authentic|inconclusive|likely_counterfeit`)
  - estimated retail price
- Valuation is returned when brand is known and valuation is enabled.
- Valuation uses `item_description` (for comp query context) and `purchase_year` (conservative age adjustment) when provided.

### Brand fallback debug fields

When `debug=true`, `debug.brand.gpt_vision` includes:

- `enabled`
- `called`
- `error`
- `candidate` (if GPT vision produced a brand candidate)

### Valuation providers (MVP)

Configured by `VALUATION_PROVIDERS` (comma-separated). Supported provider names:

- `stub` (implemented, local deterministic comps)
- `brand_site` (implemented, official brand-site retail comps via Firecrawl for `New` items)
- `firecrawl_agent` (implemented, optional structured Firecrawl agent market summary with separate new/resale medians)
- `ebay` (placeholder)
- `poshmark` (placeholder)
- `the_realreal` (placeholder)
- `rebag` (placeholder)

Implementation status:

- `ebay`: implemented using eBay Finding API (`findCompletedItems`) with `EBAY_APP_ID`
- `poshmark`: implemented best-effort HTML/Next.js parsing (listed/sold detection where available)
- `the_realreal`: implemented best-effort HTML JSON-LD/Next.js parsing (listed comps)
- `rebag`: implemented best-effort HTML JSON-LD/Next.js parsing (listed comps)
- Optional Firecrawl-backed page fetch can be enabled for JS-heavy sites (`poshmark`, `the_realreal`, `rebag`)
- `brand_site`: implemented for curated brands using official-site search pages scraped via Firecrawl; only runs when valuation condition is `New`
- `firecrawl_agent`: implemented as an optional structured fallback that asks Firecrawl Agent for separate `new` and `resale` market medians; its `new` median is treated as a retail reference and its `resale` median is treated as a resale comp

## `GET /v1/health`

Returns:

```json
{"status":"ok"}
```

## `GET /v1/version`

Returns:

```json
{"version":"0.1.0"}
```
# Email update preferences

Deployed to staging and production November 2, 2026.

- `GET /v1/me/email-updates`: authenticated; returns `{ "subscribed": true|false }`
  for the account's saved profile email. Missing profile email returns 409.
- `PUT /v1/me/email-updates`: authenticated; accepts `{ "subscribed": true|false }`.
  A strict boolean is required. The server resolves the address from the profile.
- `GET /v1/email-updates/unsubscribe?token=…`: token-authenticated confirmation page;
  does not modify preferences. Invalid tokens return 404.
- `POST /v1/email-updates/unsubscribe?token=…`: token-authenticated, idempotent opt-out;
  also supports one-click email-client POSTs.

See [daily match feed behavior and rollout](DAILY_MATCH_FEED.md).

## Entrupy item authentication (disabled)

As of November 15, 2026, this router is unregistered; these endpoints are unavailable
in the current source configuration even if `ENTRUPY_ENABLED=true`. The contracts
below describe retained dormant code. Production release `55ced44` was deployed and verified on November 15, 2026;
Entrupy routes remain absent from its live schema.

Clerk bearer token and listing ownership required:

- `POST /v1/listings/{listing_id}/authentication/authorize` accepts
  `sdk_authorization_request`; returns `signed_authorization_request` and
  server-derived capture `metadata`.
- `GET /v1/listings/{listing_id}/authentication` returns the live Entrupy result,
  final/authenticated booleans, retake state and eligible certificate URL.

No listing writes or publication changes. See [setup and contracts](ENTRUPY_INTEGRATION.md).

## Public Help & Support (production deployed November 24, 2026)

`GET /support` and `GET /support/` return the public web application shell without
authentication. The client renders searchable help before entering the sign-in
flow and without initializing a Clerk provider. This is user documentation, not
a new ticket-submission endpoint. Listing-specific support APIs are unchanged.
General email contact opens a draft for the user to review and send.

See [user help](USER_HELP.md) and [acceptance notes](qa/HELP_SUPPORT_ACCEPTANCE.md).


## Admin-managed membership trial invitations (production deployed November 24, 2026)

Migrations `0012_invitation_trials` and `0013_trial_listing_allowances` are required before starting the updated API.
Admin endpoints require an authenticated Clerk administrator; member endpoints
require Clerk sign-in. API keys cannot administer or redeem trial invitations.

| Endpoint | Behavior |
| --- | --- |
| `POST /v1/admin/trial-invitations` | Create an offer and return its plaintext code once; only its hash and last four characters are stored. |
| `GET /v1/admin/trial-invitations` | List configuration, usage/reservations and redemption history. |
| `PUT /v1/admin/trial-invitations/{offer_id}` | Edit future offer terms; existing and pending redemptions retain snapshots. Codes cannot be changed. |
| `PATCH /v1/admin/trial-invitations/{offer_id}` | Enable/disable new redemptions without revoking previously reserved or active trials. |
| `POST /v1/admin/trial-invitations/redemptions/{id}/revoke` | End an active non-renewing trial; does not cancel a paid Stripe subscription. |
| `POST /v1/me/trial-invitations/preview` | Check eligibility using the verified primary Clerk email; return terms and their version. |
| `POST /v1/me/trial-invitations/redeem` | Require consent and current `offer_version`; atomically reserve a place and grant no-card access or return Stripe checkout. |
| `GET /v1/me/trial-invitations` | Recover pending checkout completion and return current trial status. |
| `POST /v1/me/trial-invitations/sync` | Server-verify a Stripe session owned by this account and fulfill idempotently. |

Configurable settings: name/code, Starter or Pro plan, 1–365 trial days, a total listing allowance (1–2,147,483,647 or unlimited), required
card, expire-without-charge or automatic renewal, monthly/annual renewal cycle,
redemption start/end timestamps with timezones, total redemption limit, verified
email/domain restrictions (either list may match), first-trial-only and
new-subscriber-only eligibility. Empty restrictions permit any verified primary
email. Renewing trials always require a card and explicit recurring-charge consent.
Renewal prices use the existing server plan catalog. Codes do not bypass community
admission, age checks or profile setup. Membership benefits exclude shipping and
trade charges. Support for this feature is exposed in the shared help articles.

Non-renewing grants expire by server time without needing a scheduled job; they
overlay the existing profile only while valid and do not modify its saved billing
state. Profile saves cannot set subscription status/plan; billing activation remains
the authority. Existing paid/in-progress subscriptions are not replaced.

Card-required non-renewing offers use Stripe Setup Checkout, with no subscription
created. Renewing offers use Stripe Subscription Checkout with a trial and the
normal plan price. Starts and ends are captured after verified checkout; subsequent
renewals and cancellation use the existing billing integration. Stripe must send
`checkout.session.completed` and `checkout.session.expired` signed events as well
as the existing subscription/invoice events. Hosted checkout returns to the existing
`PUBLIC_APP_URL` for the environment, so staging does not redirect to production. Fulfillment runs before marking a
trial checkout event processed, allowing transient failures to be retried. Member
refresh/sync also recovers missed events. No code or client return URL grants access.

Capacity includes completed redemptions (including revoked ones) and pending
checkout reservations. Known sessions release reservations only after confirmed
expiry; sessions that never yielded a persisted URL can abandon their reservation
after an hour. Separate DB transactions serialize redemption checks across workers;
Stripe customer/session creation uses stable idempotency keys. Ten preview/redeem/
sync attempts per authenticated account per minute are allowed. Admin changes and
revocations are audited; redemption records preserve consent text, timestamp,
verified email and the original offer configuration.

Web: Admin → Trial invitations; members: Profile → Subscription. Shared links
prefill the code using `?tab=profile&invitation=CODE` but require sign-in and manual
confirmation. Mobile members can enter a code and refresh status after hosted
checkout. Native admin configuration remains on the web. Live Stripe/sandbox
acceptance and physical-device acceptance are still pending; automated provider
checks use mocked Stripe responses, never production charges.


Trial listing allowances (production deployed November 24, 2026):
`listing_limit` defaults to 25; any positive integer up to 2,147,483,647 is a finite
allowance and JSON `null` means unlimited. It is a total number of new listing
records during the trial, not a monthly reset or an active-inventory cap. Listings
created before redemption do not count. Drafts count when saved; subsequent edits,
analysis retries and publication of the same listing do not consume more slots.
Archiving or deleting a listing does not restore its used slot. A failed database
insert rolls back slot consumption. Profile/trial status returns `listing_limit`,
`listings_used` and `listings_remaining` (null for unlimited). Preview and stored
consent include the allowance; offer edits apply only to future redemptions.

All `Database.insert_listing` paths enforce the active trial allowance, including
assistant-created drafts. Listing insertion and the durable usage ledger commit
atomically under the trial transaction lock; exhaustion returns HTTP 409. Existing
listings remain editable. A paid upgrade stops applying the previous trial cap.
For a renewing trial, the custom allowance applies only through the original
trial end while the matching Stripe subscription is current; the normal paid
plan takes over afterward. This does not introduce new quotas for non-trial plans.


## Public profile usernames (production deployed November 24, 2026)

`GET /v1/me/profile-quiz` returns `username`. `PUT /v1/me/profile-quiz`
accepts an optional username: 1–40 ASCII letters, numbers, or underscores.
An optional leading `@` is removed and handles are stored lowercase. Invalid
handles return HTTP 400; a handle owned by another account returns HTTP 409.
Missing/blank values retain an existing handle or generate `first_name_last_name`
for a new profile, with numeric suffixes for collisions. Accents are transliterated;
unsupported names fall back to `member`. Handles are unique and independent of
Clerk login usernames. Changing first/last names does not overwrite an existing handle.

Migration `0014_profile_usernames` assigns handles to existing profiles and creates
a unique index. Web/mobile profile setup and account settings expose the handle;
listing owner labels show `@username` rather than the member's first name.
Listing API `owner_name` resolves the current profile handle on reads, including
older listings. Legal, billing, shipping and trade participant contact names remain
separate. No existing authentication credentials are changed.


## Signup-interest requests (production deployed November 24, 2026)

Home-page **Request Access** links to `/request-access`, a public information form
instead of account registration. Mobile opens the hosted form in its browser.
No password, Clerk account creation, or subscription is triggered. Each successful
submission queues an internal notification to admin@jouft.com through existing
SES/SMTP settings; no applicant email is sent.

- `GET /v1/access-request-options`: public states, size/range choices, curated
  mid/high-end brands, and the exact contact-consent wording.
- `POST /v1/access-requests`: public JSON submission; all fields required:
  `first_name`, `email`, `city`, `state` (US two-letter code), `clothing_size`
  (one or more distinct sizes from XS–XXL), `shoe_size` (one or more distinct
  US sizes 5–12 in half steps; both size fields are arrays, with legacy single
  fixed-option strings accepted and normalized to arrays), `owned_brands`, `wanted_brands`
  (1–5 distinct names each, custom names allowed, at most 80 characters per name),
  `listing_quantity` (`1-5`, `6-10`, `11-20`, `20+`), `typical_value`
  (`Under $150`, `$150-300`, `$300-600`, `$600-1,000`, `$1,000+`), and
  `email_consent: true`. Optional `website` is an empty honeypot field.
  Returns HTTP 201 and a generic receipt; validation errors are HTTP 422,
  honeypot submissions HTTP 400, and more than five attempts per normalized
  email per UTC hour HTTP 429. A repeat email updates the existing request,
  preserving original creation time. Consent wording and timestamp are stored.
- `GET /v1/admin/access-requests?limit=50&offset=0`: Clerk-admin-only paginated
  submissions, exposed in Admin → Access requests. No public email lookup.

Migration `0015_access_requests` adds request storage and persistent throttling.
These records are signup interests, not active accounts or automatic enrollment
in daily marketplace feeds. Existing profile onboarding is unchanged; the form
stores name, location, sizes, and brand preferences for later onboarding use.


### City/state autocomplete for access requests (production deployed November 24, 2026)

The form combines City / State into one searchable input. After three typed
characters and a 300 ms debounce it calls public
`GET /v1/google/places/city-suggest?q=...`. This uses the existing server-side
Google Places credentials, US region restriction and `includedPrimaryTypes:
["(cities)"]`, resolves address components and returns deduplicated
`{city, state, label}` suggestions. Unlike street-address search, a street is not
required. Selecting an option fills the existing separate city/state submission
fields; changing text invalidates the previous selection. The form requires a
selection before submission. Missing Places configuration returns HTTP 503.
Existing shipping-address suggestions are unchanged. Provider keys are never
returned to the browser. The dropdown includes Google attribution.

Provider reference: https://developers.google.com/maps/documentation/places/web-service/place-autocomplete


### Access request CSV and admin notification (production deployed November 24, 2026)

Admin → Access requests includes Download CSV. Authenticated Clerk admins can
fetch `GET /v1/admin/access-requests/export.csv`; it exports all requests across
pages with UTF-8 BOM, standard CSV quoting, and formula-safe applicant text.
Columns include all submitted fields, request ID, `submitted_at_utc` (original
creation), `last_submitted_at_utc` (latest submission), and consent wording/time.
Multiple sizes/brands use semicolon separators inside a cell. Response is
`Cache-Control: no-store`; UI download uses the admin bearer token.

After each accepted new or repeat submission commits, a background task sends
all submitted details and its UTC timestamp to the fixed recipient
`admin@jouft.com`. It uses the configured notification/SES/SMTP sender and email
provider (`auto` tries SES, then configured SMTP). Validation, honeypot and
rate-limit failures do not notify. Delivery failures are logged without changing
the successful saved request; this background notification has no automatic
retry or durable outbox. End-to-end inbox delivery has not been verified live; production SES configuration is verified.


### Explicit shipping-label purchase (November 29, 2026 — production web/API verified; native build pending)

Acceptance never buys postage. Each sender separately obtains a fresh quote through
`POST /v1/offers/{offer_id}/shipping-quote`, which returns `confirmation` (sender and
recipient address snapshots plus parcel assumptions) and `expires_at`. Quotes are
scoped to the caller and trade, expire after 15 minutes, and are invalidated by
address or parcel changes. Current parcel assumptions remain estimated weight and
12 × 10 × 6 inches; users must confirm the actual package matches or contact support.
The quote includes the existing Jouft flat-rate display policy when configured;
this change does not introduce a new Stripe shipping charge or escrow mechanism.

`POST /v1/offers/{offer_id}/shipping-labels` requires `confirmed: true` and a valid
quoted `rate_id`. Missing confirmation defaults to false. The accepted trade and
both receive addresses are required. Only the caller's outbound leg is purchased.
Existing saved labels are reused. A durable unique `(offer_id, owner_subject)`
purchase intent is committed before the Shippo POST, with `jouft:<purchase_id>`
metadata. Concurrent operations serialize; uncertain outcomes remain blocked from
another purchase, including after process crashes. Recovery reads the known
transaction or searches up to 1,000 recent transactions for the exact metadata.
A result not found in that bounded search still cannot trigger another POST.
A later confirmed request can persist a reconciled label to its shipment.

GET shipment/list/label reads never buy postage. The web's Refresh labels is read-only;
web/native Get shipping label requires explicit address/package/service/price consent.
Native availability requires a new mobile build. Declined/cancelled trade labels
cannot be purchased. Cancellation requests eligible unused-label refunds for
purchases recorded by this release; tracking must be UNKNOWN/PRE_TRANSIT and local
shipment state must not indicate shipment/delivery. Refund intent is persisted
before POST; uncertain refunds cannot automatically be reposted. Provider refusal,
missing tracking state or failure requires admin review, and cancellation remains effective.
Legacy purchases without this ledger retain download access but require manual
provider refund/reconciliation. Refunded/requested-refund labels are blocked from
reuse through label download/purchase endpoints. Carrier refund status is refreshed
explicitly; there is no new background refund reconciler in this implementation.
Existing shipment tracking/reminders remain unchanged; no new pre-label reminder
scheduler is introduced.

Clerk-admin-only endpoints and Admin → Shipping purchases expose the latest 200
records and shipment/trade status:

- `GET /v1/admin/shipping-purchases`
- `POST /v1/admin/shipping-purchases/{purchase_id}/reconcile` (optional `transaction_id`; exact metadata ownership verified)
- `POST /v1/admin/shipping-purchases/{purchase_id}/refund` (`confirmed: true`)
- `POST /v1/admin/shipping-purchases/{purchase_id}/refund-status`

Migration `0016_shipping_label_purchases` must run before deployment. Purchase and
refund metadata retain actor/time audit information. Real postage was not purchased
during development checks; staging provider acceptance remains required before release.

### Standard shipping allowance — November 29, 2026 (production web/API verified; native build pending)

New quotes use a fixed USD 12.00 customer price per outbound leg, independent of the legacy flat-rate environment settings. Shippo receives a 16 × 12 × 8 inch parcel at 80 oz (5 lb), including packaging, so the label covers the full allowance rather than an item-weight estimate. Both origin and destination must be in the contiguous 48 US states or DC; AK, HI, territories, military addresses and international addresses are rejected before quoting or a new purchase. Existing purchased labels remain available for recovery/reprint. Packages exceeding any allowance require support; custom quoting is not implemented.

`ShippingQuoteResponse` includes `confirmation.limitations`, nullable `estimated_arrival_date`, and `delivery_estimate`. A carrier `estimated_days` value produces a weekday-based date assuming handoff today (UTC date); this is not Shippo Estimate API, does not model holidays/cutoffs, and is explicitly conditional and not guaranteed. Missing carrier estimates display unavailable. Web and native purchase confirmations show the limits and estimate. Existing durable purchase/recovery behavior remains unchanged. Provider postage cost remains separate from the customer-facing price; the flat display price does not implement a separate payment capture or guarantee postage below USD 12. Carrier selection still prefers cheapest USPS, falling back to cheapest returned rate.

### Shippo rate diagnostics — November 29, 2026 (production verified)

Migration `0017_shipping_rate_logs` adds durable quote-attempt history. The shipping quote route records the Shippo `/shipments/` response, selected rate ID, selection rule, trade/listing IDs, actor and timestamp. Response address objects and contact fields are omitted recursively; authorization headers and request payloads are never stored. HTTP error JSON and no-rate responses are recorded; connection failures have a status-only record. This is the rate response returned with shipment creation, not a separate GET `/rates/` call. Historic quotes cannot be backfilled.

Admin-only `GET /v1/admin/shipping-rates?offer_id=...` returns the latest 100 attempts, optionally filtered by trade. Admin → Shippo rates shows all rates, carrier/service, provider price, transit days, highlighted selected rate, selection explanation and expandable response JSON. Selection describes the quote decision, not proof of label purchase. Customer price is independent from returned carrier postage. Database history currently has no automatic retention cleanup.

Production verification: shipping changes in `14e4ce4` deployed successfully through [workflow 46328280742](https://github.com/rvolluru/valueai/actions/runs/46328280742). Migrations 0016/0017 completed before rollout; API revision 205 and worker revision 73 are stable. Production web contains the new shipping admin UI; health returned HTTP 200 and unauthenticated admin shipping endpoints returned 401. Runtime environment values and secret references match the predeployment baseline. No live postage or refunds were purchased/requested during verification. Native source is committed but requires new mobile builds; separate customer shipping-payment capture remains unimplemented.

### Address entry region validation — November 30, 2026 (production/staging web/API verified December 1; native build pending)

Profile address saves (`PUT /v1/me/profile-quiz`) now validate every populated shipping address against the contiguous 48 states/DC rule, including legacy single-address fields. Unsupported state/country combinations return HTTP 400 before any profile write. Blank optional address slots are allowed; a populated street/city/postal address requires an eligible two-letter state. State/country codes normalize to uppercase on save. Existing unsupported addresses are not deleted; users must correct/remove them before resaving. Web setup and profile shipping forms offer eligible state choices and United States as the only selectable country; mobile displays the region notice and server errors. The quote/purchase validation remains enforced independently.

### Label age and shipping reminder — December 1, 2026 (production/staging web/API verified; native build pending)

Label creation now alerts the sender to hand the parcel to the carrier within five business days, and label emails repeat that instruction. Shipment responses include `label_purchase_id`, `label_purchased_at`, `label_refresh_after`, `ship_by`, and `label_refresh_available`. The ship-by date counts five Monday–Friday days after purchase (UTC date; no holiday calendar). A successful new purchase stores its completion timestamp; older ledger records fall back to purchase-intent creation time. Legacy labels without a durable purchase record/date do not receive an invented expiry and require support.

Web/native label cards show a **Refresh label (30+ days old)** action for unused purchased labels at age >= 30 calendar days. Existing **Reload label status** remains a read-only action. Refresh requires a fresh confirmed quote and `refresh_purchase_id` in `POST /v1/offers/{offer_id}/shipping-labels`. The backend checks the sender's purchase age and unused state, verifies unused provider tracking via the existing refund routine, durably requests an old-label refund, and blocks replacement if the refund outcome is uncertain/rejected. A queued/pending refund is not guaranteed; the sender explicitly confirms a new paid label. Accepted refund requests are archived with the old purchase before a new durable purchase attempt. Retrying the same refresh never refreshes the replacement again.

Migration `0018_shipping_label_history` stores prior purchase rows so admin purchase/refund history remains accessible. New-label creation resets its own purchase age and shipping deadline. Shipped/delivered/returned labels cannot use automatic refresh. Refresh is not an automatic scheduler, and does not implement collection of the customer shipping fee. Production and staging web/API deployment was verified December 1, 2026; live postage/refund operations were not used for verification. Native builds and authenticated manual acceptance remain pending.

December 1 deployment: commit `67d0f30`, production workflow [46723180947](https://github.com/rvolluru/valueai/actions/runs/46723180947) succeeded. Production API 207 / worker 75 and staging API 24 / worker 15 reached steady state. Required migrations completed before rollout (staging 0016–0018; production 0018). All four services retained exactly their previous environment values and secret references. Live bundles include the styled label-creation dialog, age-based refresh action and address-region notice, and omit the Trade Inbox report button/handler. Label-list loading no longer triggers creation alerts. Health returned 200 and unauthenticated shipping admin endpoints returned 401 in both environments. Native app distribution requires separate builds.

### Legacy shipping address recovery — December 2, 2026 (local; not deployed)

Trade acceptance now validates the selected receive address itself, even when the saved profile address is complete. Name, street, city, state, ZIP code and country must be nonblank; the destination must be in the contiguous 48 US states or DC. Invalid selections return HTTP 400 before acceptance is persisted. Accepted snapshots have surrounding whitespace removed and state/country uppercased. This checks completeness and supported region, not carrier deliverability.

A missing receive snapshot, or an old snapshot with no street/city/state/postal destination fields (name/country only), resolves to that member's saved profile shipping address. Existing partial or complete destination fields are never silently replaced or merged with another address. Incomplete resolved addresses produce an actionable HTTP 400 before region validation or Shippo calls. Legacy accepted trades may create labels when both resolved receive addresses are complete, even when old snapshot JSON is absent; a current confirmed quote still binds the exact addresses.

Successful purchases retain confirmed addresses in the durable purchase result. Recovery also reads the original stored quote, rather than substituting a later profile edit. When an old placeholder shipment receives its first label, its address fields are updated to those confirmed on the quote, so document download does not remain blocked by the placeholder. The web action shows loading feedback and a visible error dialog; it does not silently fail before confirmation. No live label purchase was used to verify this local change.

### Mobile trade detail refresh — December 3, 2026 (local; not deployed)

`GET /v1/offers/incoming?status=all&offer_id=<id>` returns one hydrated trade with current item details, regardless of the Inbox filter or list limit. Missing trades and trades belonging to another account return 404. Mobile fetches this record on every trade opening, replaces the cached record and uses the refreshed status to load shipping labels for accepted trades, proposal candidates when applicable, or a fresh quote for pending/proposed trades. Failures are surfaced; opening a trade never purchases postage.

December 3 compatibility correction (local; not deployed): older deployed APIs ignore the new `offer_id` query parameter. Mobile detects a response without the selected trade and retries the existing all-trades endpoint with limit 200, selecting the exact ID from that fresh response. If still absent it shows a retry screen; it never substitutes cached details. The targeted API remains necessary for trades older than that legacy 200-record window. Trade details and actions remain hidden until the refresh completes; failed refreshes show Retry/Back to Inbox. Late responses after leaving/opening another trade do not reveal the previous trade.

### Trade shipping progress — December 3, 2026 (local; not deployed)

Accepted trade records and the authorized shipping-label response include `shipping_progress`, a summary of both shipment legs containing only sender subject, tracking_status and shipment status. Other-member label URLs and address fields remain excluded from the label response. Web/mobile badges use these stored carrier tracking states: Ready to ship until the current member's package moves; Waiting for [name] to ship when only that member has shipped; In transit when both packages have moved; Delivered only when both are delivered. Exceptions/returns show Shipping issue. Label creation/pre-transit does not establish shipment. On older APIs with only own-leg data, the UI reports own-leg transit/delivery without claiming the other party's status. The label refresh updates this summary from the API's existing tracking refresh behavior; carrier status freshness depends on tracking updates reaching the backend.

### Estimated-parcel carrier rates — December 3, 2026 (local; not deployed)

The explicit shipping quote sends the listing's estimated packed weight and outside dimensions to Shippo. New analysis profiles store estimated_length_in, estimated_width_in and estimated_height_in alongside estimated_weight_oz; recognized legacy listings use item-type estimates without mutating their analysis. Unknown/invalid estimates and parcels over 80 oz or the rotated 16 × 12 × 8-inch limit return HTTP 400. Confirmation includes the rated parcel and user-facing USD 12.00; actual selected carrier postage cost stays separate. Purchase/replacement requires the current estimated parcel to match the confirmed quote. Paid-label recovery/reprint uses the original purchase/quote rather than requiring new estimates. Confirmation UI shows label package details and asks users to verify their actual packed parcel does not exceed those values. Existing labels are unaffected; this change does not collect the displayed customer flat fee.

### Brand/category manual size selection — December 3, 2026 (local; not deployed)

Manual web/mobile listing controls use a shared verified chart registry, initially Gucci clothing (official chart verified December 3). Users choose the garment's women/men and tops/bottoms range unless both are explicit in its title. Displayed chart equivalents do not change the API schema: selecting US 8 / IT 44 / EU 40 saves the existing size string `8`. XXXS, with no US equivalent, saves `XXXS`. Current values outside the chart remain selectable. Profile gender is not used as garment gender. Other brands/categories use existing generic options and available chart links; no unverified brand conversions are generated. Automated analysis/chat/matching behavior is unchanged.

### Listing subcategory — December 3, 2026 (local; not deployed)

Listing create/update/response payloads now include nullable `subcategory`, a stable category-scoped string (for example category `clothes` / subcategory `dress`, or `shoes` / `ankle_boots`). Invalid pairs and unknown tokens return 422. The shared taxonomy is `packages/app-client/src/listingSubcategories.json`. Creation and analysis merges populate the dedicated column from normalized `analysis.item_profile.subcategory`; validated legacy shipping item types are a fallback. Omitted update fields preserve existing selections; explicit null clears them. Existing valid selections survive background analysis merges. Main-category changes remove incompatible values. Manual web/mobile forms allow reviewing/correcting the field and use it to narrow brand size charts. This does not add garment gender, change matching rules or trigger a paid reanalysis on correction. Migration 0019 has been applied locally only; it backfills recognizable stored analysis values without model calls. Production/staging require migration before this code rolls out.


### Original tag sizes (local implementation; not deployed, December 3, 2026)

Listing create/update accepts optional `size_details`, and listing responses return
it when stored. Example for a Gucci dress:

```json
{"size":"8","size_details":{"tag_size":"44","system":"IT","chart_id":"gucci-women-tops","equivalents":{"US":["8"],"IT":["44"],"EU":["40"],"UK":["12"],"ALPHA":["L"]}}}
```

The server derives canonical `size`, equivalents, source URL and verification date
from the shared verified chart. Client equivalents are not trusted. Invalid chart
context or unavailable tag size returns 422. Tags are limited to 24 characters.
For unsupported charts, send the original tag/system with `chart_id:null`; no
conversion is invented. Numeric ranges are preserved, not expanded.
Omitting `size_details` on an update preserves metadata when size is unchanged;
changing legacy size without metadata clears obsolete metadata. Explicit null clears
metadata. Migration `0020_listing_size_details` adds nullable JSON storage without
backfilling guessed systems. Only the local database has received this migration.


### Marketplace guidance (local implementation; not deployed)

`GET /v1/marketplace/guidance` requires the normal authenticated principal and
returns `{ "reasons": [{ "code": "publish", "message": "...", "action": "closet", "label": "Go to My Closet" }], "complete": true }`.
Reason codes: `publish`, `review`, `sizes`, `categories`, `value`, `requests`,
`unavailable`. Actions: `closet`, `review`, `preferences`, `inbox`. Empty reasons mean
no additional guidance was identified. Evaluates current persisted eligibility
without altering listings or calling providers. No other-member records are returned.
Reads are limited to 5,000 own and active marketplace listings; `complete:false`
indicates a bounded scan, and suppresses definitive no-value-match wording.


### Background shipment tracking — December 4, 2026 (deployed and verified in staging and production)

The analysis worker runs the shipping poll with `SHIPPING_REMINDER_ENABLED=true`
and `SHIPPING_REMINDER_AUTO_TRACK=true`; the API loop stays disabled when workers
are deployed to avoid a second polling owner. The polling interval is 900 seconds (15 minutes), explicitly configured on the
staging and production workers. The code default and deployment configuration
use the same interval. Polling shares the worker loop with analysis jobs, so a
running analysis or a long tracking pass can delay the next pass.
The candidate query includes labelled shipments in transit (`shipped`) and excludes
only `delivered` and `cancelled`. After refreshing, drop-off reminders are skipped
for shipped, out-for-delivery, delivered, returned, exception and cancelled shipments.
Status changes persist tracking details/history and create in-app notifications,
email attempts and push attempts for both participants. Push requires registered
tokens. A delivered badge is shipment progress, not automatic trade completion.
The shared SES template `jouft-shipping-tracking-update-v1` in us-east-1 is deployed
and render-validated; its source is `infra/ses/jouft-shipping-tracking-update-v1.json`.
The drop-off reminder template `jouft-shipping-reminder-v1` is also created and
render-validated in the same SES region; it uses the existing reminder payload.

SES task roles now authorize the verified Jouft sender identity and the seven named
application templates; Terraform records the same policy. Simulator tracking-email
sends were accepted from both deployed environment task roles.


### Durable notification delivery (deployed and verified in staging and production)

Migrations `0021_notification_delivery` and `0022_notification_semantic_identity` add `notification_policy`,
`notification_events`, `notification_deliveries` and `notification_delivery_attempts`.
Events have stable semantic IDs; delivery uniqueness is `(event_id, owner_subject,
channel)`. Shipping status changes, notification history and queued delivery commit
in the same transaction. Generic notification producers reuse their semantic event;
billing notifications include their source invoice/object identifier so legitimate
later billing cycles remain distinct. Label delivery is keyed by shipment/tracking
identity and is not retriggered by reprinting or purchase retries.

`GET /v1/admin/notification-deliveries?state=unknown` requires admin authentication.
It returns channel/state counts and up to 100 matching delivery records with event
ID, owner subject, attempts, last result and update time. It does not expose message
bodies, email addresses, credentials or tokens. Attempt rows retain every claim and
completion result. `unknown` means reconcile provider acceptance before any manual
remediation; there is deliberately no blind replay endpoint.

Delivery states are pending, sending, sent, skipped, suppressed, expired, failed or
unknown. Atomic row claims prevent competing replicas from sending one delivery.
Only explicit non-acceptance is retryable (three attempts, five-minute minimum delay,
within event expiry). Stale `sending` claims become unknown after five minutes and
are never automatically resent. SES/Expo do not supply an end-to-end idempotency
contract; a crash after provider acceptance may leave a held unknown instead of
risking a duplicate message. See `docs/qa/NOTIFICATION_DELIVERY_RELIABILITY.md`.

SES send clients set `total_max_attempts=1` so SDK transport retries cannot bypass
the ledger. Fresh notification history uses ingestion time for foreground cursors;
quiet historical backfill retains event time. Existing native apps require the new
client binary to use the single-alert-path/persistent-cursor behavior.
