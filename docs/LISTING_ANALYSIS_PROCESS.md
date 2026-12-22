# Jouft listing analysis: complete process

Item-value confidentiality — December 18, 2026 (**server/web deployed and verified in staging and production; Android privacy APKs available, iOS privacy uploads complete with Apple processing/installation required**).
See `docs/releases/ITEM_VALUE_PRIVACY_2026-12-18.md` for verification and native build references.
Item valuations, retail/resale prices, ranges, comparable/pricing evidence and raw model
pricing responses are internal data. The HTTP response boundary exposes them only to
verified Clerk admin principals. API-key and impersonated-user responses are redacted;
user-editable unsafe metadata never grants admin rights. Public listing/analysis projections
allow only identity, condition, sizing, media, descriptive, job-state and match information;
unknown listing fields are excluded by default. Private prices remain stored for admin
review and server matching. Client trade selection uses server-filtered candidates rather
than reconstructing price bands. Users receive a manual-review flag without its valuation.

Owner creates resolve valuation from a server-saved analysis belonging to that owner;
`analysis_value_owners` records ownership for new analyses. Owner edits preserve the stored
private analysis/valuation rather than replacing it with omitted fields or a client value.
Unlinked legacy analysis references cannot claim another owner's valuation. Listings without
a usable private valuation cannot be published. Controlled service/internal analysis writes
retain their existing trusted input path; their public HTTP responses remain redacted.

User-facing listing/general assistants receive redacted state and tool results, not private
pricing evidence. Listing-publication emails no longer include value rows. Public share
pages/captions, match-feed titles, shipping email titles and push text omit item monetary
values; legacy structured/currency-bearing messages are sanitized on read/dispatch. Actual
subscription, card-payment, refund and shipping-charge amounts remain visible in checkout,
transaction history and receipts. Existing delivered emails/push notifications cannot be
recalled; stored valuation data is retained for admins and internal matching.


Release verification — December 17, 2026: the server and web changes identified below were deployed to staging and production (API/worker health, web assets, authentication boundaries and runtime configuration verified). Native updates were built December 18: Android APKs are available and iOS uploads to existing TestFlight apps completed (Apple processing/installation required); see `docs/releases/MOBILE_2026-12-18.md`. See `docs/releases/SHIPPING_PAYMENTS_2026-12-17.md`.

Listing sizing-system choices — December 15, 2026 (**server/web deployed December 17 to staging and production; native builds distributed December 18 (see mobile release record)**).
Web and mobile Create/Edit Listing offer only US, EU, and IT, labelled with
those codes. US is selected by default when no original sizing system has been
saved; an existing saved sizing system takes precedence. Displaying this default
does not assign a conversion to a legacy size until the user selects or enters
a tag size. Previously saved sizes in other systems remain stored and displayed
in the original-tag summary; reducing the choices does not convert or erase them.

Condition selection UI — December 15, 2026 (**web deployed December 17 to staging and production**).
Web Create and Edit Listing present New with Tags, New, and Like New as
single-selection buttons, with the selected condition highlighted. Native radio
controls preserve required selection and keyboard navigation. Saved condition
values, analysis inputs, pricing and publication validation remain unchanged.

Gemini authenticity and condition review — December 7, 2026 (**deployed December 17 to staging and production**). Admin review now consumes saved Gemini
`item_profile.authenticity_screen` and `visual_condition_assessment`, using
`_provider`, saved identity origin or hybrid identification provenance to identify
Gemini output. OpenAI-only or unknown-provider output is not labelled Gemini.
The high-value/missing-`label_ocr` rule is removed. OCR remains available for
identification; its absence/presence and item value do not establish authenticity.

`likely_counterfeit` (plus legacy adverse verdicts) creates a high-priority review
flag. `inconclusive` with stated reasons or recommended checks creates a medium
review flag, not a counterfeit finding. The UI shows the saved verdict, confidence,
reasons and required checks; absent assessments show Not assessed. The AI screen
is not presented as definitive authentication. Existing unclear-identity and low
brand-confidence flags remain separate review reasons.

Condition discrepancies compare the current user-selected listing condition with
Gemini's visual findings. With condition confidence at least 0.55, New/New with
tags conflicts with minimal/visible/heavy wear or excellent/pre-owned/worn tiers;
Like New conflicts with visible/heavy wear or a worn tier. Like New permits minimal
wear. Pristine appearance does not prove an item unused or that tags are attached.
Missing boxes, dust bags, unreadable labels, unclear findings and invalid/low
confidence do not create discrepancies. Highlighted findings include both the
declared condition and Gemini wear/tier, confidence and visual evidence. Severity
is high for heavy wear/worn tier, otherwise medium. Admin dashboard and trade
review responses include `admin_ai_review`, `admin_auth_risk` and flags computed
on read. No new model call, listing-condition change, repricing, publication block,
or automatic authenticity certification is performed.

Supplemental Size.ly guides — December 7, 2026 (**server/web deployed December 17 to staging and production; native builds distributed December 18 (see mobile release record)**). Web/native manual create/edit size selectors link to 36 brand guides
listed in Size.ly's public directory. Shared `sizeChartReferences.mjs` matches
normalized brand names and explicit aliases to known guide URLs; unknown brands
do not get invented links. Links are labelled as third-party references. Existing
official brand charts remain the conversion source, and Nordstrom guides are
labelled conversion references rather than official brand charts. The Size.ly
directory is reference coverage only: no tables were imported, no API integration
is configured, and no additional selectable sizes or matching conversions are
derived from these links. A licensed/authorized data source is still required to
populate additional conversion tables. Original-tag entry remains available.

EU/IT footwear sizing — December 7, 2026 (**server/web deployed December 17 to staging and production; native builds distributed December 18 (see mobile release record)**).
Web/native create and edit selectors offer EU and IT tag sizes, including half
sizes, and Profile/onboarding shoe preferences provide US/EU/IT system choices.
Original tag values remain unchanged in `size_details`; `conversion_kind` records
`brand` or `general`. Existing brand charts take precedence. Where none applies,
adult women's/men's general guides use Nordstrom's published US/EU tables, treating
IT footwear numbers as the corresponding EU numbers. These are labelled approximate,
not brand-specific fit guarantees. Clothing conversions are unaffected.

Marketplace shoe matching compares the listing's original tag and preferences
through that chart. For example, the general women's chart maps EU/IT 38.5 to
US 8.5; Theory's brand chart instead maps EU/IT 37 to US 6.5. Matching also handles
explicitly labelled legacy EU/IT sizes without rewriting them. It uses a saved
chart selection, explicit item-title range, or a sole applicable chart; ambiguous
women's/men's ranges require selection before cross-system matching. Owner/viewer
profile gender never chooses the chart. Unknown systems, unlabelled legacy numbers,
unsupported sizes and ranges do not produce guessed US conversions. General guides:
[women](https://www.nordstrom.com/sizeguides/2132_sizeguide.pdf) and
[men](https://www.nordstrom.com/sizeguides/2_sizeguide.pdf).

Gender-independent shopping preferences — December 7, 2026 (**committed;
web deployed December 17 to staging and production; native release status in
`docs/releases/MOBILE_2026-12-07.md`**). Web onboarding now always displays dress-size controls, including
for Male profiles. Web onboarding/Profile and native Profile gender edits share a
field-only update helper: changing gender does not clear sizes, categories, style
selections or goals. Available shopping categories and size options do not depend
on profile gender. Existing preferences continue through the normal profile save
and reload APIs; explicit user size/category edits are still honored. No listing
analysis, garment-gender inference, matching tolerance or publication rules change.

Staging notification isolation — December 6, 2026 (**deployed in staging; API and worker delivery canaries verified**).
Application SES/SMTP email delivery, including listing-publication, shipping, billing,
support, match-feed and access-request notifications, redirects staging recipients
to `STAGING_NOTIFICATION_EMAIL` (default: the SES success simulator). Empty or invalid
configuration suppresses staging delivery rather than falling through to the user.
Staging push delivery is blocked unless the owner is explicitly listed in
`STAGING_PUSH_ALLOWED_SUBJECTS`; allowed pushes carry a `[STAGING]` title. Live push
health probes are disabled in staging. Grouped
shipping and raw digest/admin email subjects are also marked `[STAGING]`. Production
and local delivery retain their existing recipients. Tracking still polls every
900 seconds in staging and production; copied staging data no longer creates a
second customer delivery. Event history and delivery claims are retained.
Analysis decisions, generated listing content and publication eligibility are unchanged.

Shipping email grouping — December 5, 2026 (**deployed and verified in staging and production**).
Migration `0023_notification_email_batches` adds durable email group membership.
Shipping emails collect for five minutes and dispatch on the next 15-minute worker
pass. Each account receives one summary per category: ready-to-ship labels and
reminders share a category; each canonical tracking phase has its own category.
Each email contains up to 100 shipments, with trade, carrier, tracking and available
label details. The branded HTML and text summaries are rendered in the application
and sent through SES SendEmail; the older single-shipment SES templates are retained
but are not used by grouped shipping dispatch. Larger queues continue in later windows. Push and in-app alerts
remain immediate. Label purchase reports `queued_for_group` for queued email.
A group freezes its members before provider I/O and retains individual delivery
audits. Explicit rejection retries the frozen group within the existing attempt
budget; interrupted/uncertain sends hold every member without regrouping. Original
expiry and current shipment identity/status are rechecked before every send.
Restarting or deploying never resets membership, cutover or delivery history.
Analysis decisions and publication gates are unchanged.

Notification delivery hardening — December 4, 2026 (**server/web and worker deployed
and verified in staging and production; mobile update required**).
Migrations `0021_notification_delivery` and `0022_notification_semantic_identity` add a durable event ledger, per-recipient/channel
outbox, attempt history and one-time cutover timestamp. Existing notification history
and label events seed suppression records; migration never sends or clears history.
Shipping transitions and their history/outbox records commit together under a row
lock. Status aliases are normalized; older carrier timestamps and unknown/pre-transit
regressions cannot produce a new movement alert. Historical transitions can update
shipment/history silently without replaying old email or push notifications.

Worker replicas share the shipping scan lock and atomically claim deliveries. A
claim commits before provider I/O. Confirmed provider rejections get at most three
attempts, spaced at least five minutes apart; dispatch normally runs with the
15-minute worker pass. Tracking/push events expire after six hours. Reminder events
have a one-hour eligibility window; legacy unsent/overdue reminders are not caught
up automatically. Existing successful reminders retain a future 24-hour deadline.
Queued intermediate statuses, obsolete tracking/label identities and reminders after handoff/cancellation
are skipped. SES SDK automatic send retries are disabled. Unknown/interrupted sends stay held
for operator review, with attempt
history, rather than being automatically reclaimed. This avoids replay after an
ambiguous SES/Expo acceptance; it does not claim end-to-end exactly-once delivery.

Web/native trade and shipment snapshot polls refresh data without inventing alerts.
The server notification stream is authoritative. Fresh records use ingestion time;
quiet historical records retain their event time. Account/environment-scoped persisted
cursors hydrate history silently and only alert for fresh unread events beyond the
watermark. Background OS pushes come from the server, not a second local poll alert.
The label purchaser's history entry is already read because the explicit purchase
confirmation is visible; the counterpart receives the canonical label-ready event.
New Android binaries are available through Expo and iOS submissions to the existing
TestFlight targets completed. Existing installations must update; server/web rollout
alone cannot replace an installed native client. Analysis decisions and publication gates
are unchanged.

Release status — December 4, 2026 (**web/API and worker deployed and verified in
staging and production**). Application source `2c8c612` includes the current listing,
profile, marketplace and trade/shipping changes described below. Migrations
`0019_listing_subcategories` and `0020_listing_size_details` completed in both
environments. Installed shared size/category registries and web asset hashes were
verified. Background shipping tracking runs on the analysis workers through delivery;
the API does not start an additional polling loop. SES tracking/reminder templates
and task-role template permissions are configured, with simulator sends accepted
from both environments. See `docs/releases/PRODUCTION_2026-12-04.md` for rollout evidence.

For web/API and worker code included in this release, this verified status supersedes
older local-only deployment labels below. Updated native binaries were built from `d98420a` and verified for iOS and Android.
Android APKs are available through Expo, and iOS uploads to existing TestFlight targets
completed. Existing installations must update. No public App Store/Google Play release
is claimed; individual Apple processing/tester availability is not asserted here.

Compact marketplace guidance — December 4, 2026 (**web/API deployed; native update available**).
Web/native display one neutral “Find more matches” panel below the Marketplace
controls instead of stacked advisory banners. A compact summary combines ready-to-
review listing counts and preference-suggestion counts. It is collapsed when matches
exist and expanded when none exist; users can toggle it or dismiss it for the session
(web session storage scoped by account; native app-session memory scoped by actor).
Review/Publish remains a quick action when collapsed; expanded rows retain each
original destination. Size guidance says Review sizes rather than encouraging users
to broaden sizes they wear. How matching works moves beside the heading as a compact
help control. Search/Liked guidance, privacy boundaries, eligibility rules and analysis
are unchanged. Empty states do not duplicate the panel or refer to a dismissed panel.

Profile usability improvements — December 3, 2026 (**web/API deployed; native update available**).
Account, Security, Style, Shipping and Subscription use aligned labels/descriptions.
Web/native size preferences now offer the same complete letter/US clothing and US
shoe option sets regardless of profile gender. Changing gender does not clear dress
sizes or category preferences; Dresses remains selectable for every profile. Compact selectors display saved selections without freeform size values. Size-filter
inputs are omitted; expanded options use square buttons (48 points for clothing,
64 for US shoe labels), with touch targets allowed to grow for larger text. Style and
goal selection limits are visible and adding beyond a limit gives feedback.

Account/Style/Shipping saves fetch the latest server profile and merge only that
section's fields, preserving other saved sections and billing state. Dirty-state
messages and leave/discard guards distinguish local drafts from persisted values.
Security uses only Update password; the native generic Save footer is absent there.
Address summaries start collapsed, with explicit Edit/Cancel and Save addresses;
native incomplete addresses cannot silently disappear on Save. Payment failures on
web stay in Subscription with selection/error intact. Current-plan summaries and
consistent Free/Starter/Pro names distinguish saved plans from prospective changes;
payment-method refresh avoids the previous effect self-cancellation. Existing
invitation-code components, their placement relative to plan selection, redemption,
consent and renewal behavior remain unchanged.

Contact-email wording distinguishes it from sign-in identity, and birthday/optional
phone explanations state their purpose. Native Help/activity controls are collapsed,
notification controls explain immediate saving and device permission, denied
permission links to device settings, and internal push-token/test controls are removed.
This changes profile interaction and the options users can save for matching; it does
not alter listing analysis, pricing, matching tolerance or publication gates. No
schema migration is required for this Profile change.

User-facing terminology — December 3, 2026 (**web/API deployed; native update available**).
Web/native navigation and listing/trade flows consistently use Marketplace, My Closet,
Trades and Profile. Internal route keys (`portfolio`, `closet`, `inbox`) and API names
are unchanged. Photo-check instructions describe identifying the item and checking
photos without naming Gemini; listing progress describes analysis in plain language.
Native navigation labels use sentence case and a single line, shrinking text to fit
the tab width when necessary.
Admin diagnostics/provider names remain technical where they identify actual models.
This copy/layout change does not change model calls, analysis or publication rules.

Routine notification presentation — December 3, 2026 (**web/API deployed; native update available**). New foreground trade/like/shipping activity uses Jouft-styled,
non-modal banners with View and Dismiss actions on web and native. Completed
shipping-label creation also uses this presentation, including the five-business-day
shipping reminder. Purchase/acceptance confirmations and actionable error dialogs
remain separate; banner display is deferred while a confirmation dialog is open.
Native banners are also hidden while the keyboard is visible, preserving form space.
Banners do not move focus, block editing, change listing state or mark notifications
read merely by appearing. Web notification View retains existing mark-read behavior;
native View opens the corresponding activity/trade screen.

The foreground queue is limited to three and coalesces identical queued title/body
updates while preserving the current banner. Dismiss advances the queue without
marking activity read. Durable history is separate from this bounded presentation.
Banners persist until dismissed/viewed; no reading-time limit is imposed. Initial
notification history hydration stays silent. Native foreground updates no longer
schedule duplicate local OS banners; background delivery still respects notification
preferences and permissions. Existing remote push delivery is unchanged. No model,
analysis, publication, trade-acceptance or label-purchase decision rules change.

Mobile form layout — December 3, 2026 (**native binaries available; device checks remain**).
The signed-in scrollable workspace and its profile/create/trade action bars share
keyboard avoidance, within the existing safe area. Bottom tabs and the assistant
launcher hide while the software keyboard is visible. Forms retain tap-to-submit
behavior and dismiss the keyboard through scrolling. Compact shared buttons keep
44-point minimum height; long control labels use sentence case, reduced tracking
and wrapping. Action footers stack below 380 points or above 1.2 font scale; footer
status text allows two lines. Branded shipping confirmation buttons use the same
less-dense text treatment. No analysis inputs, matching, publication decisions or
shipping purchase logic change. The iOS simulator profile field and Save action
were checked with its software keyboard visible; Android and enlarged-text device
checks remain manual QA work.

Marketplace eligibility guidance — December 3, 2026 (**web/API deployed; native update available**).
Web and mobile request authenticated, read-only `/v1/marketplace/guidance` after the
marketplace feed finishes paging when fewer than six matches are visible, excluding
search and Liked views. Guidance uses the viewer's saved profile, published closet
items, active marketplace listings and already-sent pairs under the same directional
value tolerance and preference predicate as matching. It does not change eligibility.
Only Review-status listings count as ready to review; drafts are not published items.
Actions lead to the closet/review filter, Style preferences or trade inbox. Missing
size/category suggestions are based on value-compatible targets; otherwise guidance
can explain that no value-compatible items were found. Existing eligible requests
are identified separately. Search and Liked views use their own clear/reset messages.

Responses return explanation/action codes and text, never other members' listing IDs,
owner details, prices or unpublished inventory. Scans are bounded at 5,000 own and
5,000 active listings; incomplete scans avoid a definitive no-value-match claim.
Unavailable/older APIs use neutral fallback guidance. A shared “How matching works”
explanation describes published items, category/size preferences, value compatibility,
existing requests and directional matching. No reanalysis, publication, emails or
model calls are triggered by viewing guidance.

Standardized listing subcategory — December 4, 2026 (**web/API and worker deployed;
native update available**). Migration `0019_listing_subcategories` has been applied
locally, on staging and in production.

Listing identity now has a dedicated nullable `subcategory` alongside the broad
`category`. Gemini identification/formatting and structured profile schemas request
one standardized value valid for the main category, or null when unclear. The
normalized value is stored in `analysis.item_profile.subcategory` and copied to the
listing's `subcategory` column by creation and analysis-result merges. OpenAI
valuation receives this as identity context; it does not choose a replacement
classification. Pricing-model routing and analysis reuse rules are unchanged.

| Main category | Example standardized subcategories |
|---|---|
| `clothes` | `dress`, `top`, `shirt`, `blouse`, `t_shirt`, `sweater`, `jacket`, `coat`, `pants`, `jeans`, `shorts`, `skirt`, `jumpsuit` |
| `shoes` | `sneakers`, `boots`, `ankle_boots`, `heels`, `pumps`, `flats`, `loafers`, `sandals`, `mules` |
| `handbag` | `tote`, `shoulder_bag`, `crossbody_bag`, `clutch`, `satchel`, `backpack`, `top_handle_bag` |
| `accessories` | `belt`, `scarf`, `shawl`, `hat`, `gloves`, `sunglasses`, `wallet`, `cardholder`, `jewelry`, `watch` |

The complete vocabulary is shared from
`packages/app-client/src/listingSubcategories.json`. Create/update requests validate
the pair; a subcategory from another category or an arbitrary value returns 422.
Listing responses, including lightweight feeds, carry the dedicated field. Web and
native manual listing forms place Subcategory directly below Category, display its
readable label and allow a correction or
unknown value. Omitting the field on an update preserves the saved value; explicit
null clears it. Background merges fill unknown values from analysis and preserve
an existing valid selection. A main-category change discards incompatible values.
Corrections affect classification metadata/sizing and do not by themselves start
pricing analysis, regenerate images or alter publication gates.

Migration backfill accepts only valid stored structured subcategories or recognized
legacy `shipping_profile.item_type` aliases. It does not classify from listing
titles, infer gender from the owner or call a model. Unclear legacy values remain
null. Normal analysis can populate those later; no bulk reanalysis is performed.

Sizing uses the dedicated subcategory to restrict the chart family (for example,
`dress`/`top` versus `pants`/`skirt`) rather than asking the owner to identify that
family again. If gender is not explicit in the item title, the user still chooses
women's or men's chart. A dedicated standardized garment-gender field is not part
of this change. Chat classification prompts/forms beyond the existing shared
analysis output are unchanged.


Brand-aware original tag sizing — December 3, 2026 (**web/API deployed; native update available**). Migration `0020_listing_size_details`
is applied locally, on staging and in production.
Web and native manual create/edit controls use a shared, pinned registry verified
December 3, 2026; charts are not fetched dynamically during listing analysis.

| Brand | Implemented chart coverage and limits |
|---|---|
| [Gucci](https://www.gucci.com/us/en/st/gucci-clothing-size-chart) | Women's dresses/tops and bottoms; men's shirts/tops and bottoms. No verified coat/jacket mapping; these use original-tag entry. |
| [Veronica Beard](https://veronicabeard.com/pages/jackets-size-guide) | Women's dresses, outerwear, tops/tees, bottoms, jeans and knitwear, each using its category guide. Outerwear includes coats, jackets, blazers and vests. Published ranges remain ranges. |
| [Theory](https://www.theory.com/size-guide-page.html) | Women's tops, jackets, dresses, bottoms and shoes; men's outerwear, blazers and shoes. Women's jackets do not imply coat coverage. Ambiguous international apparel headings are not converted. |
| [Jimmy Choo](https://us.jimmychoo.com/en/footer-size-guide.html) | Women's/men's shoes and belts; separate snow-boot chart selected by explicit snow wording. Half sizes use the brand's published conversion. |
| [Cinq à Sept](https://cinqasept.nyc/pages/size-chart) | Women's clothing native numeric and alpha sizes. Independent rows are not treated as verified equivalents. |

The listing retains nullable `size_details` in `listings.size_details_json`:
`tag_size` (up to 24 characters), `system`, optional `chart_id`, verified
`equivalents`, `source_url`, `verified_on` and optional `conversion_kind`. Supported systems are US, IT, EU,
FR, UK, ALPHA, JEANS, CM and UNSPECIFIED. The original tag is displayed separately
from equivalents on listing cards and manual review. The existing `size` field
uses a chart-derived US equivalent only when it is a single unambiguous numeric value;
otherwise it retains the formatted original tag. A range such as US 0–2 never
becomes a guessed single size. Body measurements do not create conversions.

The dedicated subcategory restricts available chart families. Explicit item-title
gender can select a chart; the owner's gender is never used. A mixed-gender brand
with only one applicable gender chart still requires a choice when item gender is
unknown. Unsupported categories/sizes allow original-tag entry without conversion.
Changing chart context invalidates equivalents while preserving the tag and system.

The server validates chart applicability and recomputes equivalents, ignoring
client-supplied conversion/source metadata. Invalid chart or tag combinations return
422. Omitted metadata on legacy updates preserves an unchanged saved size; changing
the legacy size discards stale metadata. Analysis merges preserve original tags and
invalidate conversions if classification changes. Migration does not guess tag
systems for old listings. Strict clothing size matching accepts verified US/alpha aliases,
never treats an Italian number as a US number, and does not expand ranges. Explicit
UNSPECIFIED tags do not match numeric size preferences; metadata-free legacy
listings retain existing clothing matching behavior. Footwear matching additionally
uses the EU/IT rules above, with general guides marked approximate.

These sizing actions do not start model calls, reprice listings, regenerate mannequin
images or change publication gates. Shoe chat quick replies now include EU/IT sizes.


Estimated shipping parcels — foundation deployed December 4, 2026.
Updated December 17, 2026: removal of fixed package caps and customer pricing
changes below are **deployed to staging and production**, with API/worker health
and web assets verified. Native UI changes were subsequently included in the December 18 mobile builds;
installation of the new APK/TestFlight build is required.

Identification/profile prompts now request estimated **packed** weight in ounces and
outside packed length, width and height in inches, including protective packaging
and any included original box. These remain estimates, not physical measurements.
The normalized profile is persisted within the existing listing analysis JSON;
no new database columns are required.

| `item_profile.shipping_profile` field | Implemented behavior |
|---|---|
| `estimated_weight_oz` | Positive packed-weight estimate; missing values use item-type defaults. Large positive estimates remain visible rather than being discarded above 15 lb. |
| `estimated_length_in`, `estimated_width_in`, `estimated_height_in` | Positive packed dimension estimates. Missing fields use item-type packaging defaults when recognized. |
| `dimensions_source` | `analysis` when all three dimensions came from the model; otherwise `category_estimate`. |
| `weight_class`, `confidence`, `rationale` | Existing descriptive shipping metadata remains available. |

For older listings without dimension fields, quote-time resolution uses the saved
item type, title and category: small accessories typically 8 × 8 × 3 inches;
ankle boots 16 × 12 × 7; sneakers 16 × 12 × 8; other shoes 14 × 10 × 5;
recognized large totes 20 × 16 × 8; small handbags 14 × 10 × 6; other handbags
16 × 12 × 8; substantial outerwear 16 × 12 × 6; jackets 16 × 12 × 5;
light apparel/accessories 12 × 10 × 3; other recognized apparel 14 × 10 × 4.
Rules are ordered; specific item types precede broad categories. These defaults
are not a measured guarantee and do not backfill existing listing records.
Unknown parcels require updated analysis. Explicit invalid/partial saved dimensions
and invalid weights block quoting rather than silently substituting a parcel.

The active explicit-purchase shipping flow sends estimated packed weight and
dimensions to Shippo `/shipments/`, rather than always sending 80 oz and
16 × 12 × 8 inches. Positive finite estimates are not restricted by the former
5 lb or 16 × 12 × 8-inch platform allowance; carrier rates determine availability.
Missing, nonpositive or invalid parcel values still block quoting. Quote confirmation persists the same parcel used
for rating; changing an estimate invalidates an unpurchased quote. Replacement
labels require a fresh matching parcel quote. Paid-label replay/recovery retains
the original quote and does not buy again based on later analysis changes.

The local customer price is USD 6 when carrier cost is below USD 4.50; otherwise
it is carrier cost plus 25%, rounded directly to the nearest whole dollar with
half dollars rounded up. Selected carrier postage is retained separately. Local
web/native review shows addresses, service, customer price, payment selection and
delivery estimate without the former package-limit section or an estimated parcel
size/weight display. Actual estimated parcel values remain stored for rating and
confirmation invalidation. Saved-card authorization and capture use the confirmed
customer quote. Existing labels and listing analyses are not regenerated. The
contiguous-US geographic restriction remains in effect.


Shoe marketplace size-to-fit — November 29, 2026 (web deployed and verified in production; native build pending):
web and native marketplace cards use centered contain fitting for shoe-category
hero images, including approved mannequin previews and original-photo fallbacks.
Unused frame space uses the application background; card dimensions are unchanged.
Other categories and Closet cards retain their existing fitting. Generation,
image approval, hero selection and stored assets are unchanged. This prevents
UI cropping only; missing details in generated images cannot be restored by fitting.
This is a shoe-only exception to the November 28 removal of general safe fitting.
Production web JS/CSS and API health were verified for release `2f4b239`, workflow
`46284114935`. Native source is implemented but no new mobile build is distributed.
Staging has not received this shoe-fitting update.

Updated November 28, 2026: release `b1ae31b` is deployed and verified in staging
and production (production workflow `46183586360`). API and worker services are
stable in both environments; health and live web assets passed checks. Current
runtime settings and secret bindings were preserved. This deploys the accessory
pipeline eligibility fix, product-first close-up rules and removal of web safe
fitting below. No native build or existing-image regeneration was performed.
See `docs/releases/DEPLOYMENT_2026-11-28.md` for deployment details.

Previous release verification:

Updated November 24, 2026: web/API and worker release `73bf2f4` is deployed
and verified in production (workflow `45506303091`; API revision 200, worker 68).
Android build 12 is available as an APK; iOS build 70 was uploaded to existing
App Store Connect app 6791465341 and requires Apple processing. Native device
acceptance remains pending. Existing keys, model settings and Secrets Manager
references are preserved; only background-processing flags were changed.
See `docs/releases/PRODUCTION_2026-11-24.md` for verification and rollout notes.

Accessory pipeline eligibility fix — November 28, 2026 (deployed to staging and production):
the parallel listing pipeline now includes `accessories` in its mannequin-component
category gate, alongside clothes, handbags and shoes. Previously, accessory prompts
were supported by generation but the parallel pipeline skipped this component,
so new scarves and other accessory listings could complete analysis without a
preview. The earlier accessory rollout description did not account for this gate.
The correction enables the normal generation and review path for all accessory
types; it does not automatically backfill already analyzed listings.

Product-first mannequin close-ups — November 24, 2026 (deployed to staging and production November 28):
all mannequin generation attempts, including corrective and lower-body retries,
now request a close-up dominated by the complete product, minimal mannequin support,
and a small margin around every product detail inside a central landscape 4:3
hero-safe area. This applies to clothes, shoes, handbags and every accessory type,
including unrecognized accessories using source-based support positioning. Long
garments retain the body area necessary to show the entire garment. Supporting
clothing remains secondary; coverage review applies to visible support regions.
Fidelity review rejects cropped/obscured products, products outside the safe area,
and unnecessarily distant framing through its existing overall verdict gate.
Generation output dimensions are unchanged; the prompt requests safe composition
within whatever canvas the provider returns. No existing previews are regenerated.
Web marketplace cards use their original cover fitting in staging and production
as of November 28. Native safe fitting was never released.

Marketplace mannequin safe fitting — November 24, 2026 (historical; removed in staging and production November 28):
Web marketplace listing cards center and contain the complete selected
mannequin image inside the existing hero frame, with an application-background
fill for unused space. Original-photo heroes and Closet cards retain their existing
fit. Image selection, publication approval, generation and saved image bytes are
unchanged. This prevents display cropping but cannot restore product parts missing
from a generated image; existing generation fidelity rules still apply. Native safe fitting was never deployed and has now been removed locally. Production web assets were
verified after rollout of `cdda9db` (workflow `45516039539`); API health passed.

All-accessory mannequin previews — November 23, 2026 (deployed in production November 24, 2026):
all listings in the accessories category are eligible for mannequin generation,
including jewelry, watches, belts, scarves, hats, eyewear, gloves and other types.
Prompts request close-ups of the appropriate mannequin support (wrist, hand, ear,
neck, head or waist); unrecognized types use source-photo-based wearing position.
Bags categorized as accessories also receive close-ups using a hand or clothed
shoulder. The entire accessory must remain visible. No full-body preview or
visible cut support ends are allowed. Bare white hands, wrists, neck and head
need no clothing; visible torso/waist must be clothed. Fidelity review uses an
accessory-close-up mode with those coverage and framing rules; original-product
constraints, orientation and front-alignment checks remain mandatory. This does
not re-enable original-photo background processing or regenerate existing assets.

Background processing paused — November 23, 2026 (deployed in production November 24, 2026):
Photoroom integration and original-photo background staging default to disabled
(`IMAGE_STAGING_PHOTOROOM_ENABLED=false`, `IMAGE_STAGING_ENABLED=false`). Local
configuration and deployment configuration disable both, including API and worker
rollout settings. Background staging jobs return before provider calls or display
variant creation, and direct staging retains original bytes. Original-photo EXIF
orientation handling and mannequin generation remain enabled under their existing
settings. Existing saved display variants are not removed or rewritten. This
supersedes the enabled-background-processing descriptions below until re-enabled.

Published Closet navigation — November 23, 2026 (deployed in production November 24, 2026):
clicking a published (Active) listing in Closet opens the existing Edit Listing
page on web and the listing editor on native mobile, rather than Marketplace
Matches. The matches-count label is a separate button that opens Marketplace
Matches without opening the editor. Listings awaiting review retain their Review
and Publish action.
Publication validation and analysis behavior are unchanged. Android build 12 is available and iOS build 70 is uploaded; native device
acceptance remains pending.


Review details — November 23, 2026 (deployed in production November 24, 2026):
the web Review Listing summary presents brand, product title, public @username, price,
condition, size, then description. Display-only description cleanup removes exact
standalone facts already in the summary and repeated sentences, retaining prose
with additional details such as wear or damage. Saved descriptions and analysis
outputs are unchanged.

Publication controls — November 23, 2026 (deployed in production November 24, 2026):
web and native review screens use a single **Publish** action. When mannequin
assets exist, **Use mannequin image** is an On/Off switch, defaulting to **On**
when selecting a listing for review. Publish sends `mannequin_choice=include`
when On and `exclude` when Off. The web review screen has no separate AI
mannequin preview section or feedback field; the toggle sits beside Edit and
Publish. Existing gallery images and their AI disclosure remain available. The existing approval, exclusion feedback,
public gallery filtering and publication validation remain unchanged. Without
mannequin assets, Publish sends no mannequin choice. Android build 12 is available and iOS build 70 is uploaded; native device
acceptance remains pending. This supersedes the separate publish actions
described in the historical November 7 verification below.

Membership invitation trials — November 20, 2026 (deployed in production November 24, 2026):
valid non-renewing trial grants satisfy the existing subscription entitlement
check until their server-side expiry. Profile responses show the granted plan and
trial end while valid; profile saves cannot persist trial billing fields. Renewing
trials use verified Stripe subscriptions and the normal billing lifecycle.
Invitations do not bypass photo coverage, analysis, manual review, mannequin
include/exclude decisions, or publication validation. Analysis evidence, pricing
models and mannequin generation are unchanged. See `docs/API.md` for the invitation
configuration, authorization and redemption rules. Trial offers also configure
1 or more new listings, or unlimited, across the whole trial. Every saved draft
consumes one slot atomically with creation; existing pre-trial listings, edits,
analysis reruns and publication do not consume additional slots. Archive/delete
does not refund usage. Exhausted trials cannot create new drafts (HTTP 409),
while existing listings remain editable and reviewable. Paid upgrades stop the
old trial cap; renewing trials use it only until the original trial end.

Front-view mannequin alignment — November 17, 2026 (deployed and verified in production, release `55e275f`, workflow `44138546290`):
generation explicitly requires the recognized front photo’s viewing direction and
front details, without mirroring. Candidate review now separately checks
`front_alignment` with visible evidence. Failed, uncertain, missing or unavailable
front alignment prevents persistence, alongside upright orientation and clothing
coverage checks; existing bounded generation attempts apply. Shoe previews must
match the recognized front/front three-quarter view rather than show only heels.
Fidelity metadata version is 4. Existing production images are not regenerated
or replaced by this change.

Listing issue controls — November 17, 2026 (web deployed in release `55e275f`; native build delivery recorded separately):
web listing menus and native listing detail/match screens temporarily hide the
Report Issue action. Existing reporting endpoints and stored reports remain
unchanged. Help directs listing problems to support email with the listing ID or
link. Trade issue reporting remains available. Analysis, reruns, mannequin review
and publication rules are unchanged.

Archive visibility update — November 9, 2026 (deployed and verified in production,
release `6bdacb6`, workflow `42705131275`):
`GET /v1/listings?mine=true` excludes `Archived` listings before search pagination
and `has_more` calculation. This hides archived records from My Closet on web
and mobile. Marketplace results continue to include only active listings. Internal
owner lookups retain archived records for trade history and ownership checks;
archiving does not delete photos, analysis evidence, or existing trade records.

Production service release — November 15, 2026 (deployed and verified):
release `55ced44`, [workflow `43805821295`](https://github.com/rvolluru/valueai/actions/runs/43805821295)
succeeded. API revision 198 and analysis-worker revision 66 reached steady state;
public health and final model/assistant smoke checks passed. Existing runtime
settings and credential references were preserved. Entrupy remains disabled in
this release; listing analysis and mannequin rules are unchanged. Android build 10
and iOS build 68 contain the same disabled integration. Android is available by
APK; iOS build 68 is verified VALID and IN_BETA_TESTING for internal TestFlight.
The deployed image embeds the pre-verification guide; this status update and reader
edition are recorded after verification for the next image.
See [release verification](releases/PRODUCTION_2026-11-15.md).

Entrupy integration paused — November 15, 2026 (production services deployed;
Android APK available; iOS build 68 verified in internal TestFlight):
seller authentication controls and the SDK sign-out hook are disconnected. The
Entrupy API router is unregistered even if runtime credentials or the enable flag
are present. Native autolinking excludes `jouft-entrupy`; Entrupy-specific iOS
permission and build settings are removed. The source is retained but the flow
below is dormant and unavailable in this release. Production services and new mobile
artifacts contain this configuration; already installed apps require an update. Listing analysis, pricing, mannequin
review, and publication rules are unchanged.

Retained Entrupy candidate — November 8, 2026 (disabled locally; never deployed):
The dormant implementation offers seller native capture and a manual result check.
The API requires Clerk authentication and listing ownership, signs the SDK request
using a server-only partner token, and assigns `{namespace}:{listing_id}` as
`customer_item_id`. The SDK collects and uploads its own evidence directly to
Entrupy; Jouft's listing photo selection, identification and pricing pipeline do
not submit their photos to the authentication API. Each capture authorizes anew.
The iOS/Android bridge sources require native vendor builds and real-device QA;
they have not been compiled or verified with partner credentials.

Result checks query Entrupy v2 by that identifier and validate the returned item
correlation. Only a final `authentic` result without flags or retakes exposes an
HTTPS Entrupy certificate link. Provider errors do not imply authenticity. Results
are not stored in analysis JSON, reused by analysis, or displayed as buyer badges.
Entrupy does not currently gate publishing, alter prices, or trigger automatic
polling/webhooks. Listing edits do not invalidate vendor records; this integration
must not be used to establish a public authenticity guarantee without that policy.
See [Entrupy setup and release checks](ENTRUPY_INTEGRATION.md).

```mermaid
flowchart LR
    A[Dormant candidate: seller closet listing] --> B[Owner-authorized API signs SDK request]
    B --> C[Native Entrupy capture and upload]
    C --> D[Entrupy processing]
    A --> E[Seller checks result]
    E --> F[API lookup by namespaced listing ID]
    D --> F
    F --> G[Validate item correlation and final result]
    G --> H[Seller result and eligible certificate link]
```

Production verified October 27, 2026 — release `c927955`, workflow `40625671003`:
database migrations, API revision 182/worker revision 52 stability and workflow
smoke checks passed. Public API health returned 200. Both deployed task definitions
have Photoroom enabled with credentials configured. No real photo processing or
listing/trade creation was performed for verification; provider output was tested
with mocks, not a paid production image request. No mobile build was distributed.
The deployed image includes the pre-verification guide; this verified status is
recorded in Git for the next rollout.

Background cleanup uses
Photoroom only for the selected original hero image. Other photos remain unchanged;
Photoroom failure retains the original rather than falling back to rembg.
Mannequin generation remains an independent branch with unchanged review rules.
The production rollout configuration enables Photoroom on API and worker;
provider credentials are supplied separately.

Staging verified — October 25, 2026: source `ec13811`, image
`valueai-staging-api:staging-ec13811`, passed database migrations and API/worker
rollout stability checks (task revisions 10 and 3). At `https://staging.jouft.com`,
health passed, unauthenticated assistant reads require authentication and an
authenticated conversation read returned 200. Both assistant flags are enabled.
Verification created no chats, listings, analysis jobs or trades. Production was
not changed; no new mobile build was distributed. This deploys the backend/web
reliability changes below to staging only, not production.

Reliability review fixes — October 25, 2026 (deployed to staging; not production):
active trade-request lookup is now an exact sender/target query without a recent-
offer limit. Normal/API/agent offer creation rechecks that query while holding a
database-scoped sender/target lock through insertion and commit (PostgreSQL
advisory lock; local SQLite cross-process file lock). Competing creation returns a
conflict rather than inserting a duplicate; existing legacy duplicates are not
deleted or rewritten. This guards creation paths, not arbitrary SQL writes.
The agent reloads the referenced existing offer's status and verifies sender
ownership on refresh, clearing unavailable records. Polling/reloading no longer
replaces a failed child mutation's exact retry operation or clears its error.
Historical mobile photo URLs resolve against the configured API base just like
current photos. Analysis/model routing, pricing and publication approval rules
are unchanged. No production rollout or mobile distribution is included.

Production verified — October 23, 2026: release `b8ae42b`, workflow `39986312059`,
passed migrations, API/worker rollout stability and post-deploy smoke checks.
Public health is OK; the live web bundle includes existing-trade status and removes
the duplicate match summary. This supersedes the local-only labels below for
deterministic analysis confirmation, existing-trade
recovery, mobile API wiring, modal safe areas and nonduplicated status summaries.
Mobile Facebook sharing now opens Facebook's web sharing screen on iOS rather
than a generic share sheet; Android keeps its direct native target. No new Meta
credentials or automatic personal-profile posting are introduced. iOS build 61
(`769cdc39-c6fc-4b0a-9799-456254e239c5`) and its App Store Connect submission
(`0cf688ed-067e-4143-954e-e7b101cc3b88`) finished successfully. Android APK build 6
(`ad30ea7e-bb68-4d40-9fb0-8703b646459e`) finished and is available for installation.
Apple processing/TestFlight availability and public store release are not verified.
No listings, publications or trade requests were created by rollout verification.
The deployed image contains the release-candidate guide; this verified status is
versioned in Git and will ship with the next documentation/application rollout.

Existing-trade recovery — October 22, 2026 (local only, not deployed): listing
chat checks the sender's existing active requests (requested/proposed/pending,
using the same 200-recent-offer scope as normal offer creation) before preparation
and send. An existing request clears the unsent proposal and reports its actual
status, distinguishing the exact offered-item set from different offered items.
No new offer or notification is created. Exact stable-offer-ID recovery after a
committed send still uses the existing idempotent send path. Web/mobile show an
existing-request status rather than leaving confirmation controls and a retry error.

Analysis confirmation reliability — October 22, 2026 (implemented locally, not
deployed): after validating the current version-bound analysis confirmation token,
the backend directly advances the approved draft through existing guarded draft
creation and analysis-start operations. It does not ask the model to choose these
operations again. Required evidence/facts, ownership and request-ledger checks
still apply; replay creates neither a duplicate listing nor a duplicate job.
This approval never publishes the listing. The API regression test verifies that
confirmation starts analysis with the model unavailable and exact replay is safe.

Mobile API wiring correction — October 21, 2026 (local only, not distributed):
the native client now implements the parent conversation and child listing-agent
session/read/turn/review/photo endpoints used by the shared controllers. Native
photos use authenticated multipart uploads with request ID and expected revision;
HTTP error status is retained for conflict/access handling. A controller-contract
test checks all required methods exist. This fixes missing-method failures before
requests reached the API; server analysis, pricing and approval rules are unchanged.

Production verified — October 21, 2026: release `7775fd0`, deployment workflow
`39646442566`, deployed the threaded assistant, guarded listing tools, chronological
review UI and pending-only trade reads to the API and hosted web app. Pre-rollout
migrations and API/worker stability checks passed. The deployed smoke task verified
both assistant flags, conversation/listing-agent tables and existing model routing;
the public health endpoint is OK and the conversation endpoint requires sign-in.
Earlier local-only labels below record development history and are superseded by
this status for web/API features. Mobile-source changes have not been distributed
as a new mobile-store binary at web rollout verification. Mobile release `98bde12`
now enables both assistant flags against `https://api.jouft.com` and excludes local
environment files from build archives. iOS build 60 and App Store Connect submission
`58c26866-93e1-4ff1-926a-d5011b0e284f` finished successfully. Android APK build 5
(`1c6b2687-ec00-4134-b03d-c78a379626e6`) finished and is installable through EAS.
Apple processing/TestFlight availability and public store release are not verified.
Existing form creation/evaluation and pricing-model
routing remain unchanged. This post-verification document status is versioned in
Git; the image built for this rollout contains the pre-verification release-candidate
guide, and will pick up this status text on the next documentation/application rollout.

Local next-step guidance (not deployed): chat exposes missing required facts and
the next specific question from saved state, including after a context/status read.
Required evidence is requested before facts; optional recommendations do not block
progress. If a model turn stops after a read without a pending intake question,
bounded recovery uses existing saved evidence to set the next question. It does not
repeat a provider coverage call outside the turn timeout or infer approval. Old
sessions with no pending question still receive concrete read-only guidance.

Current local chat timeline (October 21; not deployed): messages, uploaded photo
sets, coverage results and review/confirmation states are ordered by saved event
times, not current listing stage. Session JSON keeps up to 80 deduplicated,
allowlisted presentation snapshots, including photo/coverage invalidation and
subsequent assessments. Parent replies retain their produced result cards. Old
untimed records use message-anchor inference (marked `inferred_time`), so exact
historical timing is not claimed where unavailable. Historical review/trade cards
are read-only; only the latest action card renders existing version-bound controls.
Approval tokens are not stored in timeline snapshots, and normal listing analysis,
valuation, ownership checks and confirmation rules are unchanged. This supersedes
the earlier local panel-placement descriptions below.

Local-only October 21, 2026: the threaded parent assistant can directly select
guarded operations on its linked, owner-checked listing session: evidence assessment/
removal, validated facts/corrections, analysis preparation/start/status, review and
trade preparation/cancellation. Real uploads still use the upload control. These
adapters reuse child request/tool ledgers, domain validation and bounded recovery;
they do not create new pricing/coverage rules. Final approvals remain separate
version-bound UI controls; model arguments cannot contain approval tokens or select
publication/trade-send/edit-confirmation operations. The parent composer is shared
with embedded upload/review controls, but child control history remains separate.
No production deployment, regular form change or automatic revaluation is included.
The local threaded UI now projects linked listing messages into the main transcript,
without nested history. Shared messages are deduplicated, uploads display as “Added
photos,” and current condition choices send normal parent-chat messages. New event
timestamps aid ordering; older records use shared-message anchors. This presentation
does not merge approval ledgers or change analysis/publication authorization.
During intake the photo panel follows the upload message before the next evidence/
fact question; condition choices are attached to their question. Review and approval
controls remain at the current end rather than at an old upload.
Local web/mobile photo panels show the persisted coverage assessment: category,
per-photo roles, missing required views, waived/unavailable views, optional
recommendations and warnings. Invalidated evidence is shown as not assessed;
timeouts/unavailable checks are not presented as successful coverage. The summary
explicitly distinguishes coverage from full item analysis/valuation, and adds no
model call or change to requirements. Not deployed to production.
Local confirmation placement uses separate photo/coverage and action-control
slots from the same listing controller. Photos stay at the upload step; current
analysis/publication/trade confirmation controls follow the latest message, after
the user's fact answers. This is presentation only, not a new approval path.
Local correction validation explicitly checks category-specific allowed sizes and
shows domain rejections in chat without mislabeling them as stale revisions. The
universal shoe-size example was removed. Rejected corrections do not save changes
or rerun valuation; actual revision conflicts still require reload/review.
Local chat correction replies explicitly report saved field values on success.
For an already-published listing, size correction rejection reports “not saved,”
the actual saved size, and the published-item editing limitation rather than asking
the user to wait for analysis. Invalid sizes still follow category allowlists.

Local threaded-chat entry point (not production): when both assistant-conversation
and listing-agent flags are enabled, chat may start a new listing session or resume
its owner-checked linked session/private-listing review. Opening a session does not
create a listing, run analysis, publish or trade. The existing photo/fact collection,
explicit analysis confirmation, worker dispatch, review and separate publication/
trade approvals remain authoritative. Web/mobile reuse the existing listing-agent
workflow inside the selected thread; parent state holds a session link, not copied
approval tokens. Ordinary form creation/evaluation, pricing and reuse are unchanged.

Local-only chat confirmation UX: general assistant publication and trade prompts
provide Yes/No buttons for the current pending action. Yes follows the existing
signed confirmation path; No cancels it. This does not bypass publication checks
or change analysis or pricing.

Updated December 4, 2026. This document explains the functional process: inputs,
model calls, decisions, outputs and user review—not a reliability assessment.

**Runtime packaging verified November 5, 2026 — `2b1d87c-runtimefix`:** Staging
API 22 / worker 13 and production API 193 / worker 61 completed rollout and passed
health, sign-in and served asset checks. The API source directory and installed
Python package both contain the current upright-generation and orientation-review
implementation. Installed-module imports were verified, covering normal analysis
workers as well as API execution. Runtime environment values and secret references
remain unchanged.

**Deployed and verified November 5, 2026 — release `2b1d87c`:** Staging API 21 /
worker 12 and production API 192 / worker 60 completed rollout at their desired
task counts. Public health, sign-in enforcement and exact live JavaScript/CSS
hashes passed. This release adds mannequin-first marketplace cards, removes
manual hero selection from the website, enforces upright mannequin generation
and review, and updates homepage text and typography. All runtime settings and
secret references were preserved. Native mobile source changes are committed but
not distributed; no new mobile builds were requested. Existing mannequin assets
are not automatically rotated or regenerated by this deployment.

**Shoe close-up previews deployed and verified November 3, 2026 — release `371c508`:**
staging API 18 / worker 11 and production API 189 / worker 59 completed rollout,
health and authentication checks. All 196 relevant backend tests passed. The
release changes application images while preserving every existing environment
value and secret reference, including staging/production analysis parity and shared
AI-provider keys. The standalone guide is republished with this verified status.

new shoe generation instructions use close-up matte white mannequin feet and ankles,
camera-cropped at the ankles or lower calves, without supporting clothing. Both legs extend
beyond the top image border; visible cut ends, end caps, hollow openings and
detached ankle stumps are rejected. Review also rejects added
trousers, skirts, dresses, socks, tights or hems. Boots allow only enough lower leg
to retain the complete shaft and opening.
Existing generated assets are not automatically regenerated or approved by this code change.

**Staging analysis-configuration parity verified November 3, 2026 (API 17 / worker 10):**
staging now synchronizes an explicit behavioral analysis-settings allowlist from
the currently deployed production API/worker configurations, beyond model names.
This sets the profile timeout to 240 seconds, overall attempt timeout to 300 seconds,
profile photo limit to six, and provider order to `hybrid,gemini,openai`; pricing,
research, brand/condition, mannequin and image-staging settings also follow the
production overrides. This replaces staging's older 25-second timeout, two-photo
limit and `gemini,openai` provider order. Stale overrides absent from production
are removed to use application defaults. Credentials, database, storage, queue,
billing settings and Vertex project/datastore IDs remain outside this behavior
sync. Current shared provider secret references and images are preserved. Future
staging releases use the same allowlist; this does not automatically reprocess saved listings or
change existing model-cohort assignments. Effective-setting checks inside ECS,
full allowlist parity, both completed rollouts at desired task counts and public
health passed. Production task definitions were unchanged. The
configuration-only rollout did not rebuild the packaged guide; the reader edition
is updated with release `371c508`.

**Staging model parity verified November 3, 2026 (API 16 / worker 9):** the
staging API/worker model environment settings now match their currently deployed
production counterparts: identification and mannequin planning/review use
`gemini-3.8-flash`, base OpenAI remains `gpt-5`, new-listing pricing model is
`gpt-6.1-sol`, pricing model routing is enabled, and the Vertex model override is
empty. Existing pricing model cohort assignments are preserved by the existing
routing policy. A real Gemini request succeeded from the candidate staging task.
Both service rollouts completed at desired task counts and public health passed;
images, timeouts, credential references and data configuration were preserved. The updated release helper reads these five
model settings from production on later staging deployments. No production service
was updated. That configuration-only rollout did not rebuild the guide; the
reader edition is updated with release `371c508`.

**Staging credential configuration verified November 3, 2026 (API revision 15, worker revision 8):**
the staging API and analysis worker now reference the same Secrets Manager JSON
fields as production for OpenAI, Gemini, Firecrawl and Photoroom. Inline values for
those four provider keys are removed; staging database, storage, queue, billing
credentials, feature flags and application images are preserved. The staging task
execution role can retrieve the shared secret. This corrects a stale staging
OpenAI key that returned `credit_balance_exhausted`; a real OpenAI response request
from a staging ECS task succeeded with the new injected key. Both service rollouts
completed at their desired task counts, and public health passed. Production task
definitions were unchanged. Credentials load on
task startup, so rotations require new tasks. Existing saved analyses are not
reprocessed automatically, and manual pricing/publication rules are unchanged.
That configuration-only rollout did not rebuild the guide; the reader edition is
updated with release `371c508`.

**Deployed November 2, 2026 to staging and production (release `f973c82`):** shoe mannequin previews
now use legs-and-feet-only framing and shoe-type-appropriate supporting clothing.
The shoe behavior described in section 11 is enabled for new analyses; existing
previews are not regenerated automatically.
**Pipeline correction deployed November 2, 2026:** the parallel pipeline's
mannequin eligibility check now includes shoes. The initial shoe prompt change
did not update this check, so shoe jobs were marked skipped without generation.
Existing skipped jobs are not automatically retried by this code change.
**Production shoe approval data operation verified November 2, 2026:** at the
operator's request, all 46 existing shoe mannequin assets across four accounts
were marked `review_decision=include` and added to their listing photo galleries.
Each asset records an administrative bulk approval source and timestamp; the audit
does not claim each owner clicked approval. Listing statuses and hero images were
preserved, including unpublished and traded listings. Saved records were re-read
to verify approval and gallery inclusion. This one-time production data operation
does not automatically approve future generated images. The proposed separate
Edit Listing preview section was removed locally before deployment; approved
assets use the existing photo gallery instead.

**Owner-preview UI removal deployed to staging and production November 3, 2026:**
web closet cards no longer show the expandable “View AI preview” control. Generated
assets and the existing listing-review flow are unchanged. Removing this control
does not approve previews or add them to public galleries.
**Review navigation correction deployed November 2, 2026:** web review
lookup also checks closet search results and retains the clicked listing as a
fallback. Listings found beyond the initial closet page can therefore open for
review without the “No listing selected” state. Initially loaded closet data takes
precedence when available; this does not change publication validation.

**Admin guide access (live-site verified October 19, 2026):** `/docs/listing-analysis`
loads a sign-in shell. The guide itself is fetched from
`/v1/admin/docs/listing-analysis` with a Clerk bearer token and server-side admin-role
authorization on every request. API keys alone do not grant access. HTML is packaged
outside public static assets and served with private/no-store caching and noindex.
The admin workspace links to this page. Authorized readers can still save copies.
Release `34a5a12` includes Docker packaging of this protected artifact. The production
web bundle contains the guide viewer and the document endpoint returns 401 without
a bearer token. Local authorization regressions verify 403 for non-admins and 200
with no-store for admins. GitHub's rollout status remained delayed/inconsistent at
this verification; full workflow completion and an authenticated production browser
check were not yet independently confirmed.

**Implementation status:** production release `635ec54` deployed successfully on
October 16, 2026. Persistent listing identification, explicit pricing refresh,
strengthened photo-content reuse checks and comparable policy v4 are deployed.
Parallel pricing/mannequin/cleanup processing remains enabled. Existing listing
values are not automatically recalculated by deployment.
**Deployed October 18, 2026, release `9bbe8f5`, workflow `39193566712`:** policy `same-brand-comparables-v5` adds enforced OpenAI
search-domain restrictions and server-side source-role validation described below.
**Deployed and enabled in `9bbe8f5`:** optional sticky pricing-model
cohorts use `GPT_PRICING_MODEL_ROUTING_ENABLED` (default false) and
`GPT_NEW_LISTING_PRICING_MODEL` (default `gpt-6.1-sol`). Existing listings are
grandfathered to GPT-5 by explicit migration `0008_listing_pricing_models`; new
listings requiring fresh pricing use Sol when routing is enabled. Gemini and chat
models are unchanged. Verified locally October 18: routing is enabled, 136 existing
listings were pinned to GPT-5, Sol model access returned HTTP 200, and the restarted
backend passed its health check. The production deployment now explicitly enables
routing on both API and workers, retains GPT-5 as the legacy/OCR model, and keeps
application-controlled research disabled to match local behavior. Explicit migration
0008 pins pre-existing production listings before either service is rolled out.
New duplicates may inherit the reused analysis's model assignment without a new
call; new fresh Sol listings remain on Sol for subsequent reruns.
The rollout completed successfully: migration and both ECS service stability checks
passed; the deployed smoke task verified routing settings, assignment-table access,
Sol model access and an OpenAI request. Public health returned OK. No listing values
were automatically recalculated.
**Deployed October 18, 2026, release `238f0d3`, disabled by default:** `GPT_CONTROLLED_RESEARCH_ENABLED=true` enables
the generalized per-site research and persisted snapshot path described in section 8.
Migration `0007_pricing_research_snapshots` must run explicitly before app startup.
**Deployed in `238f0d3`:** complete-analysis reuse no longer compares description
text or requires a saved description-input context. This applies to blank,
generated and owner-edited descriptions; explicit brand corrections remain a
separate reuse guard. The fallback in-memory profile cache also ignores description.
**Included in `238f0d3`, controlled research remains disabled:** protocol v2 uses ID-only comparable
selection and server-side factual binding. Research filtering now applies the same
source-title support checks as final validation. The observed seller-title spelling
“Louis Vuittion” is normalized only for an established Louis Vuitton identity;
generic fuzzy brand matching is not enabled.
**Deployed October 17, 2026, release `fecdad2`:** matching policy `same-brand-model-flexible-v3` removes
literal model-name and model-number equality requirements. Same-brand, same-product-family
comparables may use different names. Nonliteral exact claims are downgraded to
related/unconfirmed and require similarity and pricing-adjustment explanations.
**Deployed in `fecdad2`:** when primary-reference validation fails but accepted
comparables remain, OpenAI gets one pricing-only recalculation using only those
unchanged accepted records. Search is disabled, rejected records and the previous
price are excluded, and no currency conversion is performed. The retry preserves
identity, user condition and condition-pricing guidance. With no supplied official
retail evidence it must leave MSRP null. The server checks record immutability and
revalidates every primary reference against the original provider metadata. Retry
failure, changed evidence, unsupported references or insufficient evidence leaves
the item in manual review. The retry uses the remaining configured pricing-call
time budget and is skipped when five seconds or less remain. Debug evidence records
the attempt and original rejections; evaluation captures retain both calls.
**Hotfix deployed:** release `3da3a58` deployed successfully October 17, 2026,
to both API and analysis workers. Source matching policy
`source-identity-context-v2` relaxes overly literal title/summary comparisons as
described below. It does not change production model names, source eligibility,
retail guidance, condition pricing or the requirement for qualified resale anchors.
Model names are repository defaults;
environment configuration can override them.

This release also replaces OpenAI's legacy `web_search_preview` tool
with `web_search` and explicitly sets configurable chat reasoning effort (default
`low`). Candidate pricing/chat models are isolated in
`config/ai-model-candidates.env`, not activated automatically. See
[AI model lifecycle and evaluation policy](AI_MODEL_LIFECYCLE.md) for the inventory,
comparison procedure, weekly retirement reviews and promotion/rollback gates.
Production model names remain unchanged until evaluation and an approved deployment.

**Deployed comparable policy `same-brand-comparables-v4`.** OpenAI pricing
returns structured comparable brand/model, variant, condition, price type, price,
currency, URL and matching evidence. Exact brand/model/variant matches are preferred.
Similar models and unconfirmed variants from the same brand can also anchor resale
when the model explains their similarity and material differences/pricing adjustments.
Missing exact matches or discontinued models alone do not require manual review.
Different brands remain excluded. Native provider source titles are preferred. If
the retrieved URL has no native title, the comparable's model/product name can
instead match the short model-written summary for that same URL. This fallback
requires the URL to appear in actual provider search/open-page/citation metadata;
a URL present only in generated text is insufficient. An existing contradictory
native brand/product conflict cannot be overridden by a generated summary.
Short generic titles can be corroborated by provider-retrieved product URL paths
and source summaries. Accepted sources record `native_title`,
`model_reported_summary_retrieved_url`, `retrieved_product_url_identity` or
`retrieved_url_title_summary_context` support explicitly.
This verifies title support or generated-text consistency, not the truth of the extracted price,
variant or final transaction amount. A sold page's displayed price is not proof of
payment. Title checks ignore labelled catalog IDs/sizes, a leading collection year
and common condition/tag qualifiers. The hotfix normalizes Unicode hyphens,
possessives, the LV abbreviation for an already established Louis Vuitton brand,
and ZipThrough/Zip-Through spelling. It allows omitted descriptive color, trim,
fabric and condition words without a 60% whole-description overlap requirement.
In the deployed v3 matcher, model/collaboration names and model numbers need not
match exactly. Brand support and either two shared product terms or a shared
product family are required. Nonliteral exact claims (including different native
source model names) are treated as related/unconfirmed, with similarity and
pricing-adjustment explanations required. Target/comparable product families
must also be compatible. Explicit conflicting product families and denim/leather
descriptions remain blocked. A provider-retrieved product slug may corroborate a
short summary such as “Exact style title”; URL query keywords do not count as
product identity. Tracking parameters do not make the same retrieved page appear
unretrieved (including eBay itmmeta/itmprp tracking); item-identifying query and
eBay variation parameters are preserved. Brand-only URLs,
unretrieved model-written URLs and unrelated summaries still fail. This checks
source identity, not price truth, final payment or exact physical-item equivalence.

For the production hotfix, the broad comparable-policy marker stays
`same-brand-comparables-v4` (the separate local source-restriction candidate retains
v5); provenance adds `matching_policy: source-identity-context-v2`. Previously qualified analyses
remain eligible because this is a matching relaxation, not a new pricing/source
policy. Previously blocked listings are not automatically assigned a value; their
cleared estimates require a normal analysis rerun. No rejected source is silently
dropped to retain the original price: the deployed accepted-evidence repair instead
requests a new model estimate and validates it again.

Without qualified evidence, the policy clears retail/resale prices and all bands;
condition retries, retail-derived fallback and crawler fallback cannot restore a
value. Existing missing-value/manual-review/admin-alert handling applies. Provider
fallback results without this policy are also blocked from pricing. Cross-listing
full-analysis reuse requires the current qualified policy marker; older cached
prices are not reused. Saved item identification can still be reused independently.

### Document maintenance and version history

This is the canonical process document. Changes to the analysis workflow must update
it in the same commit as the implementation, including the updated date and deployment
status. See the [repository instructions](../AGENTS.md).

Git/GitHub history is the version record; separate dated copies are not needed.
Use `git log --follow -- docs/LISTING_ANALYSIS_PROCESS.md` to view revisions and
`git diff <older-commit> <newer-commit> -- docs/LISTING_ANALYSIS_PROCESS.md` to compare them.

## 1. Purpose and final outputs

The process turns original photos and user-provided item facts into:

- Identified brand, product/model and category, with supporting evidence.
- A listing title and item description.
- A resale/trade value for the selected condition, with available range, confidence,
  rationale and references.
- Product attributes, visual condition observations, authenticity-document expectations
  and shipping estimates where available.
- An optional AI mannequin styling preview.
- Optional cleaned-background versions of the original photos.
- A listing ready for owner review—or a manual-pricing-review requirement.

Analysis does not automatically publish the item. The owner reviews the result,
chooses whether to include generated images and decides whether to publish.

## 2. End-to-end flow

```text
Original photos
    ↓
Gemini: category + photographic coverage
    ↓
User: category, condition, size and optional description
    ↓
Create listing/job and resolve original-photo evidence
    ↓
    ┌────────────────────────┬────────────────────────┐
    │                        │                        │
Item analysis + pricing   Mannequin preview       Photo cleanup
    │                        │                        │
Reuse matching analysis   Plan from originals     Segment background
    OR                       ↓                        ↓
Use saved identity       Generate from front      Composite original
    OR                   reference photo         pixels over white
Gemini identification       ↓                        │
    ↓                    Inspect candidate            │
OpenAI pricing              │                        │
    ↓                        │                        │
Select condition-aligned     │                        │
value                       │                        │
    └────────────────────────┴────────────────────────┘
                             ↓
               Results saved independently
                             ↓
              Owner review / manual pricing review
                             ↓
              Choose images and publish
```

The three branches run in parallel. Pricing completion makes the listing reviewable;
optional images can finish later. Mannequin generation does not depend on the price
or on a pricing-generated title.
With controlled research enabled locally, the “OpenAI pricing” step expands to:
reuse eligible research snapshot → otherwise parallel per-site research and save
snapshot → search-disabled model valuation → frozen-evidence validation.

## 3. Inputs and their roles

| Input | Use |
| --- | --- |
| Up to six original photos | Identity, label reading, construction/condition evidence, mannequin references and cleanup |
| Category | Clothes, shoes, handbag or accessories; selects coverage requirements and processing paths |
| User condition | Authoritative pricing condition: New With Tags, New or Like New |
| Size | Product/listing context; pricing instructions prohibit size-based premiums or discounts |
| User description | Additional context for fresh analysis; not a criterion for analysis reuse |
| Explicit brand correction | Authoritative user correction; changes identification context |
| Listing ID and owner | Associate results correctly and scope saved identity |
| Pricing refresh request | Obtain fresh pricing without necessarily identifying the item again |

Original photos remain the analysis evidence. AI mannequin images and cleaned display
variants are not substituted for originals when identifying or valuing the product.

## 4. Upload photos and check coverage

The user captures photos in the mobile app or selects/uploads existing images.
The application stores originals. **Website deployed November 5, 2026
(`2b1d87c`); native mobile source implemented but not distributed:** manual
Set Hero/Make Hero controls and the associated photo reordering are removed
from web create/edit screens and will be removed from native mobile on its next build. Closet cards
prefer available mannequin previews; marketplace cards prefer included previews
already in the public gallery. Originals retain their order and provide the
fallback when no eligible mannequin image is available. Publication still
requires the include/exclude decision for new previews. Primary-image display
does not change which original photos are used as analysis evidence.

Gemini receives the supplied images and returns:

1. One category and category confidence.
2. A primary photographic role for each image, with additional roles when applicable.
3. Required/recommended photo coverage that is present or missing.

| Category | Required coverage | Recommended coverage |
| --- | --- | --- |
| Clothes | Full front, brand label | Full back, size/material label, condition/wear |
| Shoes | Side/profile, brand label, sole | Size/material label, condition/wear |
| Handbag | Full front, brand label, interior | Full back, hardware/detail, condition/wear, serial/authentication mark |
| Accessories | Full front, brand label | Size/material label, hardware/detail, condition/wear |

An image can satisfy more than one role. For example, hardware with inspectable
branding can provide both detail and brand-label evidence.

This call does **not** identify the exact model, authenticate the item or calculate
a value. It checks the category and photographic coverage only.

If the 30-second initial check does not finish, the photos remain available. The
user selects a category if detection did not complete and can continue. Only the
initial coverage check is skipped; full item identification and pricing still run.

## 5. Collect basics and start the listing analysis

The user selects condition and size and confirms/selects category. The app creates
the listing and its analysis job, displaying `Analyzing`. An edit or support rerun
can create a new analysis job for the same listing.

The worker resolves the complete current original-photo set and records photo
content hashes and user inputs. It does not infer current evidence solely from an
old source-item reference. A missing original is not silently treated as permission
to analyze a smaller photo set.

In production, the job is dispatched through the analysis queue. Local configurations
without a queue use application background processing. Once inputs are established,
item/pricing, mannequin generation and requested cleanup start independently.

## 6. Decide whether previous work can be reused

There are two distinct reuse decisions.

### Complete-analysis reuse across listings

A previous analysis can be reused **across listings and owners** when:

- Its pricing evidence has the current policy's qualified marker (`same-brand-comparables-v4`
  in production; local code requires `same-brand-comparables-v5`);
  older pricing must be researched again.

- The complete original-photo content matches. Photo order does not matter; changed,
  added or missing photo content does not qualify.
- User condition and category match.
- Explicit brand corrections are compatible with the analyzed brand.
- Brand/model identification is usable and a condition-aligned value can be selected.

Matching compares actual current photo bytes against evidence recorded for the source
analysis. It does not rely on filenames, file lengths, an old source-item pointer,
or photos that were attached to the source item after its analysis.
Description text is excluded from reuse matching, whether blank, AI-generated or
owner-edited. New listings commonly start blank, and saving generated copy must
not turn the same photos and condition into a different analysis request. Text
still reaches the model when a fresh analysis is explicitly requested or otherwise
required. Missing historical description metadata does not invalidate reuse.

If eligible, the application reuses the model evidence without repeating model calls
and reapplies the condition-selection rules. The receiving listing keeps its own
owner, listing ID, original photos and review decisions. The source listing's gallery,
mannequin decisions, pricing-review state and processing checkpoints are not copied.

Explicit pricing refresh and applicable fresh-analysis/correction paths bypass ordinary
complete-result reuse. If a listing already has a saved identity, a cached analysis
with an incompatible brand/model is not substituted for it.

The release regression test exercises upload/create/background-job/readback with
different source/new description text, checks identical reused value and condition
bands, and fails if fresh model analysis starts. The current deployment does not
automatically reconcile existing listings whose earlier independent estimates differ.

### Sticky pricing-model assignment (deployed and enabled in production)

Production release `9bbe8f5` enabled this routing on the API and analysis workers.
Existing listings were persisted as GPT-5 by migration 0008; new listings requiring
fresh analysis use Sol and retain their assignment on later reruns.

Complete-analysis reuse still runs before a new model is selected. With routing
enabled, an eligible new duplicate inherits its reused analysis's recorded pricing
model (legacy analyses without model metadata are treated as GPT-5), without a
model call. Source pricing-model provenance is rebound to the receiving listing
and owner. An already pinned listing does not accept cached pricing from another
model cohort; it retains its assigned model for fresh pricing instead.

For fresh pricing, `listing_pricing_models` persists the first assignment with
listing ID, owner, model, reason and timestamp. Migration 0008 pins every existing
listing to GPT-5 once; listings created afterward are assigned the configured new
model on their first fresh pricing request. Atomic first-writer assignment handles
concurrent jobs. Retries, photo/condition changes and explicit reanalysis do not
change the assignment. Provider failures do not silently switch cohorts. The model
is selected on a per-request profiler copy rather than mutating the shared profiler.
Pricing repair and the New-from-Like-New follow-up use that same model. Gemini
identification and the existing OpenAI label-OCR fallback model remain unchanged.
Saved profiles record `_workflow.pricing_model_assignment` for auditability.

Unscoped/standalone analysis retains the base configured GPT-5 model; sticky routing
requires a real listing and validated owner. The application feature flag defaults
off, but local and production configurations explicitly enable routing. This rollout
does not reprice existing listings,
enable controlled research, or promise identical results between model cohorts.

### Saved identity for the same listing

If fresh pricing is needed, an existing identity can be reused for **that listing
and owner** while its evidence/context is unchanged.

The identity key includes listing, owner, all original-photo hashes, category,
explicit brand correction, Gemini model and identity-policy version. Size, condition,
photo order, filenames and generated descriptions do not change the identity key.

Only recognizable brand/model results with model/profile confidence of at least
70% are persisted. The correction deployed in release `55c105a` (workflow
`39192241451`) also permits model confidence of at
least 50% when overall identity confidence is at least 90% and OCR directly reads
the same full brand name at at least 85% confidence. Reported model confidence is
not raised. Missing-brand recovery can use a corroborating full-label batch OCR
result instead of logo-only selected OCR; conflicting OCR brands are not combined.
Condition-only changes reuse this identity and rerun pricing, not identification.
Weak/unknown identities are not made permanent. Eligible prior
evidence can initialize the listing's own identity record, including a separately
validated complete-analysis reuse. A listing does not directly look up another
listing's persisted identity record.

Saved identity contains product evidence, not old valuation fields. It lets pricing
run with current condition/context without asking Gemini to identify again. New
photos or explicit category/brand corrections require a new identity context.

## 7. Identify the product with Gemini when needed

If neither an eligible complete analysis nor a saved identity is available, the
preferred hybrid path performs identification:

1. **Read labels.** Gemini OCR extracts brand/model/label text; OpenAI OCR can help
   when Gemini does not establish a brand.
2. **Research identity.** Gemini receives original-image and text evidence, including
   label context, and uses grounded search to research the product.
3. **Structure results.** A separate Gemini formatting call converts the result to
   the required JSON fields without search tools.
4. **Normalize the profile.** Application code normalizes product names, categories,
   confidence, visual condition, references and other structured fields.
   Local parser correction: rationale price-range reconciliation requires currency,
   normalizes Unicode dashes and excludes URLs, so sizes, day ranges and product
   IDs cannot overwrite a valid numeric estimate as if they were price ranges.
5. **Persist eligible identity.** A sufficiently identifiable result is saved for
   the listing so later pricing can reuse it.

The profile may include brand/model, visible distinguishing features, product
attributes, listing description, visual condition, authenticity screening, expected
documents and shipping characteristics. Category can be reconciled from this profile.

User condition remains authoritative for pricing. Visual condition is separate
evidence, not an automatic replacement for the user's selection. When condition is
not supplied to direct analysis, it defaults to Like New with a warning.

Authenticity screening is not certification. Missing supporting documents for an
applicable brand can generate warnings or an authenticity-receipt photo request.

## 8. Research and estimate value with OpenAI

### Cettire source expansion (deployed in production release `55e275f` — November 17, 2026)

The deployed source policy `approved-pricing-sources-v2` adds `cettire.com`, including
`www` and other subdomains, to the approved comparable-search filter and server-side
evidence validation. The seven resale sites below remain approved. Cettire is an
additional multi-brand retail source, not an official brand site: only displayed
regular new-item asking comparables are eligible (`price_type=asking`, condition
`New` or explicitly evidenced `NewWithTags`). Used-condition claims and sold/retail
price-type claims from Cettire are rejected. Accepted rows record
`source_market=retail`; Cettire is separately recorded in
`approved_retail_listing_domains`, not `approved_resale_domains`.

The pricing prompt requires condition differences to be explained when valuing a
used target against a new retail listing. Cettire does not authorize official-brand
MSRP evidence, unverified prices, different-brand/product-family matches, or sale/
promotional prices. All existing identity, retrieval, USD-price and comparable
checks still apply. HTTPS hostname-boundary validation rejects lookalikes, userinfo
and nonstandard ports. Complete-analysis policy advances to
`same-brand-comparables-v6`, so previously cached v5 complete analyses require fresh
research when rerun; no existing listing is automatically repriced.

The optional controlled-research planner adds a Cettire request (eight comparable
sites, plus a ninth request when an official brand is registered). Its `resale`
source role means eligibility for the resale-valuation evidence pool; Cettire rows
also carry their actual `source_market=retail` classification and the new-item
asking-price checks. Research snapshot keys include the new source-policy version.
The legacy Firecrawl agent classifies Cettire as a new/retail market. These changes were deployed in release `55e275f`; the source rules below describe
the baseline resale allowlist, extended by this retail-only source.

### Approved sources (deployed and enforced in production)

Production release `9bbe8f5` includes policy `same-brand-comparables-v5`, with
search-domain restrictions and server-side source-role validation for both GPT-5
and Sol. Application-controlled research remains disabled locally and in production;
the active pricing model searches these approved sources itself.

OpenAI Responses `web_search.filters.allowed_domains` limits pricing research to
The RealReal, Poshmark, Vestiaire Collective, Rebag, Depop, Vinted and eBay, plus
the official website registered for the brand identified by image analysis. These
are the seven distinct websites supplied by the user. Explicit regional domains
are included; see `apps/api/app/pricing_sources.py` for the complete versioned list.
Subdomains are accepted, but lookalike domains, userinfo URLs, non-HTTPS URLs and
nonstandard ports are rejected by server-side hostname validation. A claimed
source label cannot authorize a URL. Prompt overrides cannot remove these checks.

The maintained brand registry uses exact normalized brand names and explicit
aliases. The model cannot invent a domain; unregistered brands get resale sources
only. Collaborations do not automatically inherit a base brand's official site.
Official sites provide identity/specifications/original retail evidence, never
resale anchors. Resale anchors must use approved resale sites. Retail estimates
without provider-retrieved references from the identified brand's registered site
are cleared independently; this does not erase supported resale pricing.

The API's combined-identification fallback is restricted to resale sites because
it does not yet have a fixed image-analysis identity to select an official site.
Gemini identification search prompts use the same resale-site names, but Google
grounding has no equivalent enforced OpenAI domain filter here; identity research
is not itself approved pricing evidence. Existing fallback/manual-review gates
still prevent unqualified pricing from bypassing the comparable policy.

The policy records its source-policy version, permitted resale domains, selected
official brand domains and accepted/rejected evidence in the saved item profile.
Old complete-analysis cache entries must be researched again under v5; scoped
photo identity can still be reused. No existing listing is automatically repriced.

Domain restrictions do not independently verify a price, condition or product
image. With the current local and production setting, research and valuation are
still one OpenAI call: **OpenAI finds the pricing comparables**, using the listing's
assigned model (GPT-5 for pre-rollout listings; Sol for new fresh analyses, retained
on reruns). Gemini's grounded search supports **product identification**, not the
selection of approved pricing comparables. The backend applies source and comparable
validation to OpenAI's result before accepting a value. Eligible complete-analysis
reuse requires no new research or pricing call.
The optional runtime path below separates them; independent page-content and
transaction verification remain unimplemented.

### Optional application-controlled research (deployed, disabled by default)

**Currently disabled in both local and production.** In this mode the backend
controls research scheduling, queries, approved-site coverage, evidence filtering
and snapshot reuse, but **OpenAI still performs the comparable searches**, using
the listing's assigned pricing model. Gemini supplies the established identity;
it is not the comparable-research provider. The subsequent OpenAI valuation call
has search disabled and receives the saved evidence set. The model still estimates
the value; the application does not calculate a weighted final price. Reusing a
snapshot reduces evidence-driven variability, not all model-output variability.

The runtime module `apps/api/app/controlled_research.py` is shared with the earlier
evaluation script. It builds an ordered plan from the established brand/model and
product-family terms, rather than hard-coded Louis Vuitton denim-jacket queries.
Each approved resale site gets one domain-filtered request; a registered official
brand site gets a separate retail-only request. These seven/eight requests run in
parallel. Each requests at most three individual product pages, first with the
model-name query then a predefined broader product-family query if needed.
Queries do not include user condition or size. Hosted search can rewrite queries:
application scheduling and domain coverage are enforced, not exact internal queries.
Requested plans, structured responses and actual provider tool metadata are saved.

The application checks retrieval provenance, source role/domain, brand, compatible
product family, positive USD price and a price-containing model-reported excerpt.
No currency conversion is performed. Conflicting duplicate price/condition facts
are excluded. Remaining records are deduplicated and ranked deterministically by
model-token overlap then canonical URL; no equal weights or price-based source
selection are imposed.

`pricing_research_snapshots` stores immutable research snapshots. Their key includes
protocol/source-policy version, requested plan, currency, condition-independent
identity and listing/owner/original-photo fingerprint. Ownership is checked before
lookup. Different listings/owners cannot accidentally share snapshots; existing
global complete-analysis reuse remains separate and unchanged. Same-listing
condition/size changes and pricing refreshes reuse eligible research. Changed
photos, brand/model identity or research policy invalidate the key. Snapshots expire
after `GPT_CONTROLLED_RESEARCH_TTL_S` (default seven days). Expiry appends a new
version, retaining the prior record. There is currently no separate manual research
refresh endpoint. Cross-worker locking avoids duplicate concurrent research.
Empty or partially failed research runs are not cached. Partial current evidence
may still be valued if defensible; coverage failures remain recorded.

Valuation uses the normal retail/condition guidance with search disabled. Its
comparable-selection schema returns only a bounded snapshot record ID plus match,
similarity and pricing-adjustment judgments. The server reconstructs URL, brand,
model, source condition, price, currency and price type from the immutable record;
the model does not reproduce these fields. Unknown/duplicate IDs or injected factual
fields fail validation. It may choose useful candidates and explain adjustments, but cannot
change observed facts, introduce
new sources or treat retail as resale. Research and final validation both check
source-title identity support. The explicit seller-title spelling “Louis Vuittion”
is recognized only for the established Louis Vuitton brand, not via broad fuzzy
matching. Every primary reference is revalidated
against the original research metadata. Official retail estimates must be backed
by a referenced frozen official price. The model still determines the target value;
the runtime does not import the experiment's weighted-mean arithmetic. Failed
validation does not fall back to independent searching or resurrect prior prices.
No resale evidence leaves the item requiring review. A New-from-Like-New pricing
retry reuses the same scoped snapshot when available.

Research receives 65% of the configured pricing time budget; valuation receives
the remaining time. Debug provenance records snapshot ID, key, creation time,
research model, reuse status, site coverage and validation errors. Evaluation captures
can additionally retain the full snapshot and valuation response. Final condition
price bands are not cached by this feature: fresh valuation from the same evidence
can still vary. This is an evidence-consistency foundation, not a deterministic
price guarantee. The feature requires a scoped listing and hybrid identification;
unscoped callers cannot silently bypass it.

The evaluation CLI, `scripts/evaluate_controlled_research.py`, schedules
one separately domain-filtered GPT-5 research request for each approved resale
website plus the registered official brand site, using application-supplied queries.
Hosted search can rewrite queries; the script records the requested plan and actual
provider tool calls. It checks URL retrieval provenance, source role, brand,
product/material, positive USD price and a model-reported excerpt containing the
price. It deduplicates and deterministically ranks candidates, records exclusions,
and sends the identical saved pool to GPT-5 and Sol with no tools. The original
experiment gives retail references zero resale weight. An optional
`--preserve-retail-guidance` mode instead preserves the production brand-tier
rules: contemporary NWT apparel uses 45–60% of original MSRP unless sold evidence
demonstrates lower, while luxury/heritage products anchor to supported secondary
evidence without a 60% MSRP cap. It removes the experiment-only blanket zero-weight
constraint, not the requirement for supported same-brand resale evidence. It records
how retail context was used, rejects unsupported exact-target MSRP claims, and
requires any weighted retail-to-resale conversion to identify supporting used
resale sources and explain the conversion. Raw MSRP cannot simply be averaged
into resale prices. Context-only retail references can still have zero weight;
neither a fixed retail share nor equal weights are forced. Model names do not
change, and this mode is evaluation-only, not deployed.
Models still choose resale weights/condition adjustments;
the application audits IDs, references and comparable price preservation. It
calculates the weighted mean and nearest-USD-25 rounding using decimal arithmetic,
and flags model estimates inconsistent with that calculation. Source
facts remain model-extracted, not independently verified page or transaction facts.
Its research planning/filtering implementation is shared with the optional runtime
path, but its two-model comparison and arithmetic audit remain evaluation-only and
do not replace the runtime comparable validator. Research can be reused locally
with `--reuse-research` without paying for another search run.
Its source-neutral valuation policy removes the older eBay-sold-only instruction
from the experimental request: supplied resale asking and sold-displayed prices
are eligible on the same terms across websites. This does not modify the runtime
prompt; original prices remain fixed and any asking-to-clearing adjustment must
be explicit.

For a deployed-pricing baseline, `scripts/evaluate_deployed_pricing_case.py`
verifies an ECS task-definition image against an explicit Git revision, extracts
that revision into an isolated temporary directory, and imports its profiler,
evidence validator, identity extractor and final value selector together. It
replays pricing with the saved Gemini identity and original category/size/condition
hints, preserving the deployed request and fresh independent search behavior.
It runs the deployed OpenAI model and a Sol model-only substitution, recording raw
and validated results separately. Unlike the shared-research experiments, it
does not add an allowlist, assessment schema, weights or rounding rule absent from
that deployed revision. It is pricing-only: no fresh identification, production
identity/cache/database operations, mannequin generation or listing writes occur.
The script stores only nonsecret ECS profiler settings; credentials stay out of
artifacts. This baseline tool is evaluation-only and not part of runtime analysis.

### Comparable matching and valuation

The following policy is deployed in release `635ec54`. Exact brand/model/variant matches are
preferred, but supported same-brand similar models are valid resale anchors. The
model compares product type, material, construction, quality tier, collaboration and
edition, explains differences and their price adjustment (or why none is justified),
and reflects inference uncertainty in its confidence/range. Brand alone is not enough;
different-brand references cannot anchor a value. Related-model estimates do not
automatically enter manual review. No supported defensible estimate still means review.
Every comparable records match evidence, condition, asking/sold-display type,
similarity basis and adjustment explanation. The server checks native provider
search titles for the actual comparable's brand/model (not the target's), or uses
the retrieved-URL/model-summary fallback described above, and records
accepted/rejected evidence. This does not independently verify the extracted price
or final payment. It tolerates catalogue/size qualifiers and partial descriptive
overlap as described above, but retains distinctive model-name and brand checks.
Collaboration-to-base-brand normalization is still a separate unresolved limitation;
this title-matching update does not change the brand equality rule.

Local evaluation tooling can capture the exact pricing request, fixed identity and
condition, full provider response (including native search metadata and usage),
pre-validation valuation and post-validation result. Capture is opt-in; production
does not save these additional artifacts. The evaluation runner checkpoints results
after each completed call in owner-readable, Git-ignored local files. Its `--replay`
mode applies the current server evidence rules to the stored pre-validation response
without API calls or loading credentials. This can test validator changes only;
it cannot simulate a new prompt, new search results or a different model response.

The separate local `scripts/evaluate_fixed_comparables.py` experiment can send a
URL-deduplicated union of captured comparables to both pricing models, with identical
identity, condition, evidence and schema and web tools disabled. It requires explicit
`--execute` for paid calls and saves full responses and an evidence hash locally.
Experimental instructions request source weights and adjusted prices and a rounded
weighted-mean estimate; this is not the production pricing algorithm or approval.
Its `--fixed-weights --ids C3,C8,C9,C10` mode uses exactly four selected resale
references at 25% each, strips prior adjustment recommendations, and requests only
per-reference adjusted prices and rationale. Code validates the source IDs and
calculates the mean, rounded to the nearest USD 25 (half-up). Missing/null source
adjustments do not permit reweighting: they leave the experiment incomplete. This
is a local evaluation mode, not a change to production valuation.

The preferred hybrid pricing request receives:

- The Gemini/saved identity and visual-condition information.
- Current user condition, size and description context.
- Pricing instructions, a strict valuation schema and a web-search tool.

This pricing-specific request contains **text and structured identification**, not
original image parts. Separate OCR/full-profile fallback requests can receive images.

The pricing instructions establish the following basis:

- Estimate patient peer-to-peer trade/resale value, targeting roughly 30–60 days,
  rather than liquidation or wholesale trade-in value.
- Prioritize relevant resale evidence, including specialist luxury resale and
  peer-to-peer marketplaces; eBay evidence should be sold listings.
- Distinguish original full retail price from markdown, clearance or outlet prices.
- Value the exact user condition. New is not Like New, and New does not receive an
  inferred tags/new-in-box/full-set premium.
- Do not adjust price for size or season.
- For contemporary NWT apparel, use 45–60% of original MSRP unless sold comparable
  evidence demonstrates a lower value; the supported-resale-evidence policy still
  prevents an unsupported MSRP-percentage fallback.
- Do not apply a blanket 60%-of-retail cap to luxury/heritage products.
- Return a primary condition-specific estimate, available condition-tier bands,
  confidence, rationale and sources.

These are research/model instructions, not a guaranteed sale price or proof that
every returned reference is a completed sale.

Application code merges valuation fields into the profile without allowing pricing
output to replace its persisted brand/model identity.

## 9. Select the final value for the user's condition

The application does not simply take the highest price or the first condition row.

### Additional pricing request for New when necessary

If a New item has neither a priced New primary estimate nor a priced New band, but
has a usable Like New band, the app makes one additional OpenAI **pricing-only** request:

- Preserve product identity.
- Use Like New as reference evidence—not as the final New price.
- Estimate a separate New value with item-specific evidence, not a fixed uplift.
- Require explicit New condition and compatible currency.
- Return no estimate if evidence is insufficient.
- Cap a resulting inferred New estimate's confidence at **20%**.

### Final value selection

The application then selects:

1. A positive primary resale estimate explicitly matching the requested condition.
2. Otherwise, a positive breakdown estimate for that exact condition.
3. Otherwise, an eligible retail-reference-derived resale estimate.
4. If still unavailable, configured market-comparable-provider fallback when enabled.
5. Otherwise, manual pricing review.

### Retail-reference calculation

```text
resale estimate = original retail reference
                × category factor
                × condition multiplier
                × applicable visual-condition adjustment
```

| Category | Factor |
| --- | --- |
| Clothes | 0.72 |
| Shoes | 0.80 |
| Handbag | 0.88 |
| Accessories | 0.75 |

User-condition multipliers are New With Tags 1.10, New 1.00 and Like New 0.90.
Other internally parsed used-condition tiers have lower multipliers. New excludes
the inferred visual tags/packaging premium. Other eligible visual adjustments can
incorporate pristine/packaging signals, capped at 1.18. This fallback has a ±15%
range and confidence capped at 35%.

The 20% cap applies specifically to New-from-LikeNew inference, not every fallback.

### Optional comparable-provider calculation

This is a separate configured valuation service, not the OpenAI web-search call.
When enabled, providers fetch comparable records and a deterministic pricing engine
evaluates them. It is disabled by default; the default provider list includes a stub,
so real-market provider configuration matters.

The saved valuation identifies its basis, selected condition, estimate, currency,
available range, confidence, retail reference and inference provenance.

## 10. Handle an item whose value cannot be determined

If no eligible value is found, the application:

1. Saves the analyzed listing for review without substituting an old price.
2. Marks pricing as pending manual review and tells the user the item needs review.
3. Creates an admin-review incident linked to the listing/item/job.
4. Finds admin-role users through Clerk and sends alerts to their verified primary
   email addresses using the configured email-delivery service.
5. Blocks publishing while manual pricing review is pending.

The user is not asked to enter a value. Owner edits cannot remove the pending-review
requirement or supply a price to bypass it. Alert delivery status is separate from
the item's need for review. Clerk supplies admin identities, not email transport.

## 11. Parallel branch: create the mannequin styling preview

This optional branch applies to **clothes, handbags and shoes**, when enabled.
Shoe support is deployed to staging and production as of November 2, 2026.
It does not need the final valuation or pricing-generated description.

### Plan from original photos

Gemini receives up to six unique originals and identifies product type, photo views,
visible construction constraints, evidence sufficiency and ambiguities needing review.
Verified saved photo-role labels are reused when available. Label-only images inform
identity but are not garment-shape generation references.

A complete usable front and applicable visible construction evidence are required.
Flat-lay and hanger photos are acceptable. Hidden closures/interiors, exact measurements
or unknown fiber composition are not automatically mandatory for a front-view preview.
Insufficient essential visible evidence means no preview is produced from that plan.

### Generate the image

**Deployed November 5, 2026 (`2b1d87c`) to staging and production:** Generation requests a
3:4 portrait image and explicitly requires the mannequin to stand upright, even
when source photos are sideways. The visual review returns an orientation verdict
and evidence. Saving requires both verified clothing coverage and a passed
orientation review with nonempty evidence. Sideways, upside-down, strongly tilted,
missing or uncertain orientation reviews reject the candidate. Existing category
attempts/fallbacks remain in effect; exhausted attempts produce no preview.
Existing saved images are not automatically rotated or regenerated.

All original references inform planning and later inspection. **Only the best verified
front original is sent to image synthesis** in the current strategy.

The prompt asks for a front-facing matte white headless mannequin on a neutral studio
background, preserving visible product construction and appearance. Styling depends on type:

- **Bottoms:** add an opaque neutral supporting T-shirt without obscuring the bottom.
- **Tops/open jackets:** add appropriate supporting clothing/underlayers while preserving the listed item.
- **Dresses/jumpsuits:** preserve intentional shoulders, cutouts, straps and exposed legs.
- **Handbags:** use existing handles/straps on a simply dressed mannequin.
- **Shoes (deployed November 3, 2026):** generate `mannequin_shoes`
  on matte white mannequin feet and ankles with a short section of lower leg.
  Low-cut shoes use a close-up crop
  at the ankles or lower calves, showing only enough lower leg for both mannequin
  legs to continue naturally through the top image border. Upper ends stay outside the camera frame; never generate
  visible cut surfaces, end caps, hollow openings or detached ankle stumps. Keep
  the shoe-focused close-up without knees, thighs,
  torso or full body. Boots allow only enough lower leg to show the complete shaft
  and a minimal section above its opening. Do not add supporting clothing, socks,
  tights or hems. Keep complete toes, heels, soles, straps and shafts visible in a
  natural standing three-quarter pose without crossed feet. Preserve visible shoe
  construction, logos and wear without inventing hidden details. A complete usable
  front or three-quarter shoe view qualifies as front evidence; outsole-only and
  label-only crops do not.

Supporting clothing is not part of the listed product.

### Inspect and save

Gemini compares the candidate against original photos and planned constraints.
Clothing coverage must explicitly pass. For bottoms, inadequate upper-body coverage
triggers stronger corrective instructions and, if needed, a **lower-body-only mannequin**.
Shoes use the `shoe_legs` review mode with one generation attempt per generation
invocation; the background component can retry a failed invocation once. Coverage review
requires footwear close-up framing with short lower-leg sections continuing out
of the image for low-cut shoes, and complete visible footwear;
boots allow sufficient lower leg to retain full shafts. Both legs must continue
through the top image border. An ankle or lower-calf camera crop is allowed;
visible cut surfaces, end caps, hollow openings or
detached stump-like ends fail coverage. Supporting clothing is
neither required nor permitted: added trousers, skirts, dresses, socks, tights or
hems fail coverage. Bare matte white feet and ankles pass. Failed or
uncertain coverage yields no saved preview. Shoe construction differences remain
subject to the same owner review as other previews.

Construction-fidelity differences are recorded for owner review; they are not an
unconditional rejection once clothing coverage passes. The preview is therefore
not a certified exact reconstruction.

A saved preview includes its plan, prompt, references and review result, with an
owner decision initially set to `pending`. Drafts can display it for review. If it
finishes after the listing becomes public, it is not automatically inserted into
the public gallery.

## 12. Parallel branch: clean up original-photo backgrounds

“Image staging” is optional background cleanup—not mannequin generation.

When requested and configured, the system opens/orients the selected original hero,
obtains a foreground mask using Photoroom only, composites
the **original product pixels** over white, and saves a linked display variant.

This path does not use generative replacement to redesign the product. Gallery data
keeps original (`p_img`) and display (`d_img`) images separate. Photo order and hero
selection are preserved. Detail/evidence photos are not sent for cleanup. Disabled,
unavailable or failed Photoroom processing leaves the original unchanged (no rembg
or generative replacement fallback in this branch);
a cleaned version is not required for listing review.

## 13. Assemble the listing for owner review

Results from each branch are saved independently. The item/pricing branch supplies
title, brand/category/model, description, user condition/size, selected value,
detailed analysis, warnings and any manual-review requirement.

Owner-authored descriptions are retained where appropriate. Image branches attach
their own assets without replacing pricing or unrelated user edits. Results from
an obsolete photo set or superseded run are not attached to the updated listing.

The owner can inspect/zoom through photos, review generated previews and correct
listing details. Brand corrections are carried into analysis as user corrections.
Changed photos are new evidence. By default, explicit pricing refresh requests fresh
research while preserving eligible identity. When controlled research is enabled,
pricing refresh instead revalues eligible saved evidence; only expiry or changed
photo/identity/policy inputs starts new research.

**Website deployed and verified November 5, 2026 — release `0043177`:**
Staging API revision 20 and production API revision 191 completed rollout. Live
JavaScript bundle hashes, public health and unauthenticated assistant rejection
passed. Only web assets and the bundled guide were layered onto the existing API
images; backend code, analysis workers, runtime settings and secret references
were preserved. The native mobile implementation remains local to the source
release and requires new app builds; no native builds were requested or deployed.

Web My Closet listing cards (and native mobile cards once rebuilt) prefer the available AI mannequin preview as their primary image,
including previews awaiting the owner’s publication choice. Excluded previews are
not selected. Cards fall back to the original photo when no preview is available
or the preview fails to load. This presentation does not change saved gallery
order or the publication include/exclude requirement.

**Website deployed November 5, 2026 (`2b1d87c`); native mobile source not yet
distributed:** Web marketplace cards (and native mobile cards once rebuilt)
prefer the mannequin preview already in the
public gallery. Pending and excluded assets are not promoted or displayed by
this selection. Original gallery photos remain the fallback; saved gallery order
is unchanged. Native mobile changes require new app builds.

## 14. Publish to Marketplace

**November 7, 2026 — staging Android APK build 4 device-verified; not production deployed:**
The standard native Closet → Listing Details review screen now offers explicit
**Publish with mannequin image** and **Publish without mannequin image** actions
when saved analysis contains synthetic generated assets, including previously
excluded assets. These submit `mannequin_choice=include` or `exclude` together
with the Active update; without synthetic assets it retains plain Publish.
Buttons are disabled while publication is in progress. The backend remains
responsible for persisting the owner decision, filtering the public gallery and
enforcing pending pricing review. This closes the missing-control implementation
gap tracked as QA defect DF-001. Include and exclude publication passed on Pixel
9 Pro XL / Android 15 in runs `d90e45d7-5ee0-4c97-90cc-dcbf37015c46`
and `2e44da67-5358-4c7e-8bcd-5ae3d0b2b828` using candidate commit `c69446f`.
Cross-account UI gallery acceptance remains pending before defect closure.
No production rollout or change to generation/inspection policy is claimed.

The owner chooses whether to publish. Pending manual pricing review must first be
resolved. If generated mannequin assets exist without an owner decision, the owner
must choose whether to include or exclude them.

Included previews can appear in Marketplace; excluded previews stay out of the public
gallery. This disclaimer is associated with the **AI mannequin image**, not every original:

Mobile Edit Listing disclosure placement — December 3, 2026 (implemented locally;
not deployed): photo thumbnails do not show the mannequin disclaimer. Opening a
mannequin image in the expanded gallery shows it below the image; original photos
do not show it. This changes disclosure placement only, not generation, approval,
saved images or publication rules.

> AI-generated styling preview. Garment details, fit, and color may differ from the actual item. Refer to the original photos for accuracy. Additional styling items are not included.

The published value can be used for marketplace/trade matching. Matching also applies
viewer preferences, including the relevant category's size preferences. Matching is
downstream of analysis; it is not another calculation of the item's price.

## 15. Model and information handoffs

| Task | Default model/service | Receives | Returns |
| --- | --- | --- | --- |
| Initial coverage | Gemini `gemini-3.8-flash` | Supplied photos | Category and photo roles |
| Label reading | Gemini; OpenAI OCR fallback | Original-photo evidence | Label text and brand evidence |
| Identification | Gemini `gemini-3.8-flash` | Originals, labels, user context and grounded search | Structured identity/profile |
| Comparable research and hybrid valuation (current active path) | Assigned OpenAI model: `gpt-5` for existing cohort; `gpt-6.1-sol` for new fresh cohort | Structured identity/current facts and approved-domain web search; no image parts in this call | Pricing comparables, retail/resale estimates, bands and references |
| Application-controlled research (disabled locally and in production) | Backend orchestration + assigned OpenAI model | Established identity and application-planned approved-site queries | Filtered, persisted comparable snapshot; subsequent valuation cannot search |
| New-from-LikeNew inference | Same assigned OpenAI pricing model | Existing identity and LikeNew reference band | Separate New estimate or no estimate |
| Mannequin planning/review | Gemini `gemini-3.8-flash` | Originals and, for review, candidate image | Plan, coverage and fidelity assessment |
| Mannequin synthesis | Gemini `gemini-3-pro-image` | Best front original and styling prompt | Preview image |
| Photo cleanup | Configured segmentation service | Original image | Original-pixel white-background variant |
| Listing chat | OpenAI `gpt-5-mini` | Conversation and workflow state | Structured action and response |

The configured default provider order retains hybrid/Gemini/OpenAI alternatives.
With the new database-backed hybrid identity path, pricing failure preserves identity
rather than silently identifying again to obtain a price. Other configurations and
standalone analysis can follow the legacy provider waterfall. Not every historical
result should therefore be assumed to have used the preferred sequence.

## 16. Chatbot entry into this process

### Existing path (default)

Listing chat collects evidence and item facts, helps create the listing, presents
analysis results, accepts corrections and helps publish with user confirmation.
Its structured actions are executed by application code through listing APIs.

Chat is not a separate pricing authority and does not replace the analysis above.
Marketplace search, finding tradeable matches and preparing a trade are later
actions using the resulting listings.

### Tool-using listing agent (implemented locally, disabled by default)

The opt-in agent uses the configured chat model with strict function tools. Its
server-owned loop executes a permitted tool, persists the real outcome and feeds
that outcome back to the model to choose a next tool/question. It pauses for human
input, exact-summary approval, or background analysis rather than keeping an
unbounded request alive. Default limits are six model/tool steps, 1,800 output
tokens per model call, and 90 seconds per turn.

Local recovery update (not deployed to production): repeated identical tool calls
without a changed photo/fact/evidence/draft/job snapshot stop early. When this
happens or the six-step model budget runs out, bounded server recovery checks
coverage if needed and presents the next required photo/fact question or summary
confirmation. If the exact summary was already approved, it can finish creating
the private draft and starting the same guarded analysis job. It does not add an
unbounded model loop, bypass approval, waive missing views, or change evaluation.
Recovery stays within the turn deadline and logs model-step count and reason.
Photo questions explicitly distinguish required views from optional recommended
views. Once required coverage is complete, server question handling moves to
missing category/condition/size or confirmation instead of requesting recommended
photos or waivers. Claiming an upload in text does not change saved evidence. Web/mobile show
selected-but-not-uploaded photos, require uploading them before a text reply, and
clear that selection once upload succeeds, even if the subsequent model turn fails.

Agent uploads add unique originals to the saved set by content hash, up to six
total; they never silently replace existing photos. Duplicate-only uploads leave
coverage and approval intact. Web/mobile show saved thumbnails and explicit remove
controls before draft creation. Removal detaches one owned session photo (not a
storage-object deletion) through a revision-checked, request-idempotent endpoint.
Actual additions/removals invalidate coverage, waivers, approval and photo-inferred
category, then clients request reassessment. Once a draft exists, image changes
continue through the ordinary listing editor. These changes are local only.

Clear standalone answers to the active, version-current category/condition/size
question are recorded through the same validated fact tool using the exact user
message as evidence, then advance directly to the next question or confirmation
without a model call. This prevents a model-generated evidence-quote mismatch
from losing an answer such as `New`. Only explicit recognized condition/category
choices and allowed category sizes qualify; ambiguous answers still use the model. It does not infer facts
from images, change evidence validation, or authorize creation/analysis without
the confirmation control. This intake fix is local only.

Size validation is category-specific and matches the web listing form's allowed
options. For shoes, `10` is not valid; `US 10` is a valid explicit selection.
The agent receives the allowed list, shows it when asking size, and rejects
unsupported values on both direct and model-proposed paths. Model-proposed sizes
must also appear explicitly in the user message; no inferred US/EU conversion is
permitted. Confirmation, draft creation and analysis start reject an invalid saved
size. Invalid historical values are not added to form dropdowns or silently fixed.

Explicit migration `0009_listing_agent_sessions` creates owner-scoped session,
request-replay and tool-ledger records. Dedicated DB connections, cross-process
session locks and revision checks prevent concurrent turns from silently
overwriting state. Replaying a request with changed input is rejected. Draft and
job IDs are deterministic per session. A 60-second dispatch lease permits queued
job recovery without dispatching on every poll; existing worker locks deduplicate
concurrent deliveries. No schema changes happen inside tools.

The agent receives uploaded originals bound to its owner/session; client-supplied
workflow stage, photo-role assertions, owner/listing IDs or approval booleans are
not accepted. It invokes the existing coverage service and records facts proposed
from user messages. Confirmation shows those facts and any explicitly unavailable
views; the confirmation control is bound to the current photo/fact/evidence
snapshot. Changing photos invalidates coverage, waivers, approval and any old
photo-inferred category. Coverage timeout skips only the initial check: category
still must be supplied, and full item/pricing analysis still runs.

After approval, shared validated listing creation produces one private draft and
the existing analysis worker pipeline runs unchanged, including subscription and
ownership checks, identity/reuse rules, sticky GPT/Sol assignment, source policy,
manual review and optional parallel imagery. The agent does not invent prices.
Returning/polling reads the actual job and saved listing without another chat-model
call. Missing valuation is shown as needs-review. The local review/publication extension shows current listing details,
value and saved gallery in chat, plus synthetic previews with the AI disclaimer.
When generated assets exist, the user must choose include/exclude explicitly.

Publication requires a separate “Confirm and publish to Marketplace” action with
a `publication_token` bound to the current listing snapshot and successful job.
Analysis approval and chat prose cannot authorize it. The guarded publication tool
rechecks ownership, current successful analysis, category-valid size, positive
valuation and pending pricing review, then uses the normal listing update path
for subscription, mannequin review, gallery normalization, rejection feedback and
publication-email handling. Atomic optional `expected_updated_at` and latest-job
write checks reject a concurrent listing edit or reanalysis; ordinary updates
without these conditions are unchanged.
Request replay and a persisted publication approval permit post-write recovery
without duplicate publication. A successful session becomes `published` and shows
the real Active listing. Manual review blocks publishing; users are not asked to
set a value. Corrections require a fresh review snapshot.
This extension is local only; production and evaluation/model routing are unchanged.
The agent cannot complete trades or charge payments and does not proactively resume a model conversation after
job completion; review cards/status are projected from actual saved state.

Local existing-listing entry: the general assistant's `review_listing` intent
resolves an owned listing by ID/title or numbered closet results and returns a
`review_listing_id` handoff. Both clients explicitly open that listing's owner-scoped
review session; they do not reuse an unrelated last conversation. With this feature
enabled, general-chat publication requests also enter this review boundary.
Review lookup ignores command words such as “review” when matching titles.
Ambiguous targets show actual candidate cards for selection. An unmatched title
shows recent owned drafts, or a clear no-listing message if none exist; the user is
never asked to choose from empty results. Opening review never creates another listing
or analysis job. Saved legacy analysis without a job may be reviewed as persisted
analysis; missing analysis cannot authorize publication.

Local shared context/capability layer: both model paths receive the same Jouft
capability guide covering Closet, Marketplace, listing analysis, images, trades,
shipping, profile and notifications, including unsupported-operation limits.
Listing chat exports its source listing, displayed result IDs/domain, focused item,
session ID, stage and pending-operation type to general chat on web/mobile. It does
not export approval tokens/signatures. General chat owner-checks session metadata
and rechecks referenced record visibility; private other-owner IDs cannot reveal
details/photos. Handoffs clear old general pending-action approvals.

The source owned item and focused Marketplace target are separate. General chat
uses `view_photos` / `view_item`, and the listing agent uses read-only
`view_listing_photos` / `view_listing_details`. A request for an already displayed
matched item's photos cannot reverse the matching direction; an ambiguous group
requires selection. Available photo reads return a gallery action to the existing
full-screen viewer; transient request IDs prevent duplicate opens/reopening on
ordinary session reload. Reads preserve price/analysis and do not grant publication
or trade permission. General own-item matching delegates to the same matching
service as listing chat. This is a shared context contract, not a merger of the
general structured router/client transcript with the persisted listing-tool loop.

Before publication, users describe corrections in chat; there is no embedded edit
form. The `propose_listing_changes` tool validates user-quoted fields and saves an
explicit change/update/set/correct/replace request directly, without a second Save
step. Questions/hypotheticals, unsaved photo changes and unrelated older staged
fields are not implicitly approved. Invalid sizes remain rejected. An invalid saved
size prompts for a correction here in chat, with allowed sizes and a “Change size
to …” example, not a redirect to My Closet. Size-only corrections retain value.
Older/staged
proposals can be resolved by typing “Save changes” or “Discard changes”; the
server binds saving to the current proposal, revision and owner, not publication.
The local review UI collapses photo management, descriptions and prior conversation
by default, keeping the current saved summary and change action visible. Proposals
show saved-to-proposed values with message-based save/discard instructions. Publication is
shown only when the review is publishable and no proposal is outstanding. Chat
replies with an outstanding proposal give the same save/cancel instruction rather
than another confirmation question. Saving remains distinct from publication.
Legacy `apply_listing_changes` controls still require proposal-bound approval.
Title/description/size-only corrections retain the saved value and analysis;
brand/category/condition or confirmed photo changes queue ordinary reanalysis.
This size-only preservation rule is scoped to agent corrections; ordinary listing
creation/evaluation is unchanged. Clear correction requests never authorize publication.
The existing model assignment, identity/reuse and condition-specific pricing rules
remain in force. No price/admin fields can be edited through these tools.

Review photo uploads/removals are staged until the changes are confirmed. They do
not immediately alter saved listing images. Pending corrections merge and are
shown again after photo changes; publication is blocked until changes are confirmed
or explicitly discarded. Keep as draft never publishes or silently saves unsaved
changes. Cancel/discard restores staged photos without editing the saved listing.
Every confirmed edit invalidates publication approval; snapshot/latest-job/write
checks reject stale edits. A fresh review is required after reanalysis. My Closet
remains an alternative editor. These handoff and correction changes are local only.

Explicit chat create intents start a new session using a stable per-intent request
ID, rather than resuming the prior listing conversation. Retries/remounts reuse
that ID, and old drafts/listings are not modified. Review still opens its selected
listing, while ordinary resume can return to saved progress (local implementation).
Current condition questions offer New with tags, New and Like new as quick-reply
buttons in web/mobile chat. A choice sends the same validated message as typing;
it does not bypass evidence, analysis or publication approval. Typed replies remain
available, and quick replies are disabled while busy or photos await upload.

After explicit publication, chat supports the read-only `find_marketplace_matches`
tool, via natural messages or Find matching items / Refresh matches. It delegates
to the existing closet-to-Marketplace matching service: the source must be owned
and Active, targets must be other-owner Active items with positive values, the
existing target-value tolerance applies, and targets must fit the viewer's saved
category and category-specific size preferences. Already-sent offer pairs are
excluded. Cross-category matches use the target category's sizes, not the source's.
Web/mobile display up to 12 real results with total/empty-state information and
item-detail navigation. Clicking a match photo opens the existing full-screen image
viewer/carousel without leaving chat, using original URLs and the thumbnail image
first; duplicate photo URLs are removed. Refresh/reopen rechecks current availability/preferences;
historical message text is not authoritative availability. A private draft gets a
publication prerequisite, never automatic publication. Matching does not create
offers or trades. This extension is local only; regular matching logic is unchanged.

Final chat step (local only): selecting Request trade or asking for a specific
matched item invokes `prepare_trade_request`, which verifies the owned published
source and a currently displayed eligible match. It shows both items, sizes,
conditions and values. A distinct `trade_token` confirmation control is required
for `send_trade_request`; model calls, ordinary chat prose and publication approval
cannot send. Cancel trade request discards only this unsent preparation. Match
cards are hidden during confirmation so the two-item summary is the current action.
Before sending, source/target snapshots and current preferences/match eligibility
are rechecked; changed/removed/own/out-of-band targets require a fresh selection.
The normal offer path still checks entitlement, ownership, Active statuses, values
and duplicate requests, stores normal shipping-profile context and notifies the
other member. It creates a standard pending offer of this source item (sender-side
agreement follows existing offer semantics), not final acceptance or a payment.
The server assigns a stable internal offer ID per approved proposal so a lost
response can recover the exact committed offer without duplicate insertion or
notification. Ordinary public offer requests do not expose this internal ID input.
Chat shows success and Trade Inbox guidance; no accept, cancel-sent-offer, shipping
purchase or payment tools are added. Normal listing creation/evaluation is unchanged.

`LISTING_AGENT_ENABLED` on the API, `VITE_LISTING_AGENT_ENABLED` for web and
`EXPO_PUBLIC_LISTING_AGENT_ENABLED` for mobile are default-off opt-ins. Both client
and server flags must be enabled for the relevant pilot client. Local API/web/Expo
opt-ins were enabled October 19, 2026, using the local backend. The standard form
retains its existing creation and evaluation path, covered with the agent flag
both on and off; local activation does not change pricing models or reuse rules.
No production
activation or paid evaluation has been performed. See
`docs/CHATBOT_AGENT_PLAN.md` for endpoints, implementation limits and release gates.

## 17. User-facing outcomes when a stage does not finish

| Stage | Outcome |
| --- | --- |
| Initial coverage unavailable | Keep photos, obtain category if needed, continue to full analysis |
| Current originals cannot all be read | Do not analyze a misleading partial photo set |
| Pricing completes | Listing available for review even if optional images are still processing |
| No determinable value | Manual review required; do not ask the user to invent a price |
| Full analysis fails | Listing remains saved with analysis-failure/retry handling |
| Mannequin unavailable or insufficient evidence | Use originals; a mannequin is optional |
| Cleanup unavailable | Keep original display images |

Operational timeout/retry mechanics are documented separately in
[execution and consistency notes](analysis-reliability.md).

## 18. Records and implementation entry points

A **listing** is the owner-facing product record. An **analysis job** is one run.
Analysis **item IDs** and **image IDs** identify evidence/results; a rerun can create
a new item ID without creating a new listing. Historical associations retain the
relationship between results, listing and owner.

Stored data includes original images/hashes, photo roles, input facts, product
profile, valuation/references, listing-scoped identity, generated/display assets and
owner image decisions. Complete-analysis reuse copies eligible evidence, not ownership
or publication state.

Primary source locations:

- `apps/api/app/main.py`: photo checking/uploads, listing APIs, direct analysis,
  value selection, manual review, generation and cleanup helpers.
- `apps/api/app/gpt_item_profile.py`: identification/OCR, research, pricing prompts and structured profiles.
- `apps/api/app/product_identity.py`: listing-scoped identification reuse.
- `apps/api/app/pricing_models.py`: persistent pricing-model cohorts and ownership checks.
- `apps/api/app/controlled_research.py`: optional scheduled research, evidence filtering and scoped snapshots.
- `apps/api/app/listing_pipeline.py`: input assembly and the three parallel branches.
- `apps/api/app/mannequin_fidelity.py`: planning, clothing coverage and fidelity review.
- `apps/api/app/pipeline_results.py`: attach component results to the listing.
- `packages/valuation/src/valuation`: optional comparable-provider valuation.
- `apps/web/src/App.jsx`, `apps/mobile/App.js`: creation, review and publication UX.

Main API handoffs:

- `POST /v1/images/classify-roles`: coverage/category.
- `POST /v1/uploads/images`, or presign/confirm under that path: store originals.
- `POST /v1/listings`: create the listing.
- `POST /v1/listings/{listing_id}/analysis-jobs`: request analysis; the local code
  accepts `refresh_pricing=true` to request fresh pricing.
- Owner job-status endpoints and `GET /v1/listings?mine=true`: progress/results.
- Listing update API: owner corrections, image decisions and publication status.
- `POST /v1/analyze`: direct item analysis only; it does not by itself orchestrate
  mannequin generation, cleanup and publication.
