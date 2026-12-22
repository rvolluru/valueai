# Style Recommendations — admin MVP

Implemented locally on December 21, 2026. **Not deployed.** Web only; no native mobile build changes.

## Entry and access

Verified admins see **Style Recommendations** as a separate top-menu item
(`?tab=style_recommendations`). The menu is hidden during impersonation. Direct
API requests require a verified Clerk admin role; ordinary users, API keys, and
user-editable unsafe metadata cannot grant access. Select a member from the
500 most recently updated profiles. Member identity stays in Jouft.

## Listed items and trade choices

The profile reads all of the selected member's listing records, including active,
review, traded, and archived listings, plus their accepted/completed/finished trade
choices. It does not alter listings, trade states, or shipment states, run listing
analysis, or generate mannequin images.

For the request sender, the chosen item is the target listing. For the recipient,
it is the selected exchange listing, not all of the sender's offered candidates.
A legacy single-candidate trade can use that single item. Ambiguous multi-candidate
records without a selected item, malformed candidate data, wrong-owner items,
self-trades, and unconfirmed/declined/cancelled trades are excluded.

Signals have separate, provisional weights:

| Source | Meaning | Weight |
| --- | --- | --- |
| Listed | An item the member offered for trade | 1 |
| Confirmed choice | The counterparty item they chose in an accepted trade | 2 |
| Received through trade | The chosen item's incoming shipment is recorded delivered | 3 |

Accepted or even completed offer status alone is not treated as proof of receipt.
Delivery must be recorded on the incoming shipment for the correct offer, listing,
and counterparty. Outgoing delivery does not prove receipt. Returned/cancelled
incoming shipment records are excluded. Delivery records are application evidence,
not an independent guarantee of physical receipt, satisfaction, or current taste.

Repeated listing IDs, normalized category/brand/title pairs, source-item IDs, and
same-brand primary image URLs are deduplicated across listing and trade sources.
The strongest source wins when an acquired item is subsequently relisted. Repeated
trades of the same item do not amplify its signal. This is a heuristic and may
merge separate items with identical titles or miss renamed copies with different
source images.

Category cards show distinct item counts and source breakdowns, brands, color
words, controlled style themes, and trade-choice examples. A theme counts once per
item. Missing subcategories are not invented. Feature counts and weights are
separate; the weights are prioritization rules, not validated preference scores.
One or two distinct items are explicitly described as item-level evidence rather
than a reliable personal style profile. Three or more still produce only
preliminary signals that require member feedback. Discovery remains technically
available with one listing or confirmed-trade signal in a category, including
categories represented only by incoming trade choices.

Listed items may represent tastes the member is moving away from. Brand spelling
aliases normalize case, accents and punctuation; more complex aliases may remain
separate. No demographic preferences are inferred from account identity.

## New-arrival discovery

Discovery is explicit: opening the page or reading a profile does not call a paid
model. **Discover new arrivals** runs one OpenAI Responses request using the
dedicated `STYLE_RECOMMENDATIONS_MODEL` setting (default `gpt-6.1-sol`) and existing OpenAI credential. Only category counts,
brand names, controlled themes, colors, subcategory counts, source counts and
provisional aggregate weights are submitted.
Account identifiers, email addresses, raw listing descriptions, images, analysis,
and valuations are excluded from provider input.

Web search is restricted to Nordstrom, NET-A-PORTER, and reviewed official domains
already present in the app's brand-domain registry for the profile's brands.
No scraped catalog, partner feed, affiliate integration, or Size.ly data is used.
The model may propose familiar brands and stylistic alternatives. A returned card
must have a provider-retrieved HTTPS product URL on an allowed hostname, belong
to a category with listing or confirmed-trade signals, and match a known brand or controlled style theme. Known
collection/search-page paths are excluded. URL provenance establishes retrieval,
not independent verification of every product fact or the model's page typing.

Ranking awards 30 times a brand’s average source weight for a matching brand,
15 times each matched theme’s average source weight, and 10 for source-reported
new-arrival evidence. Received/chosen evidence therefore has more influence per
item than listing-only evidence. Explanations identify the relevant source instead
of assuming listed brands are desired purchases. Scores are ordering heuristics,
not probabilities or purchase predictions. At most eight cards appear. Each explains
its brand/theme match and links directly to the retailer. Prices are omitted.

A **Source-reported new arrival** badge requires a nonempty model-reported
freshness statement and a retrieved, allowed-domain evidence URL. The association
is model-reported; it is not an independently verified launch date. Other cards
explicitly say **New-arrival status unverified**. Size availability, stock, and fit
are not verified. The UI asks the admin to check these at the retailer.

## Reliability and limits

- Product search has a 45-second provider timeout and at most three tool calls.
- Unconfigured credentials return 503; failed/incomplete provider responses return
  502 with safe retry guidance. No seed or fabricated recommendations replace failures.
- Empty grounded results are an explicit empty state.
- Successful searches, including empty results, are cached for six hours per
  user/profile/category/model fingerprint, capped at 100 entries per API process.
- Each admin can initiate three uncached searches per minute per API process.
  This is not a distributed billing quota across ECS replicas.
- Profile refresh clears displayed recommendations; changed profile fingerprints
  invalidate cached results. Switching members/categories prevents older requests
  from replacing the newly selected member's results.
- No recommendations or emails are sent to members. No preferences, feedback,
  clicks, or recommendation history are persisted. Learning from explicit member
  feedback and authorized catalog feeds are future work.

## Verification

`tests/test_style_recommendations.py` covers deduplication, aggregate-only provider
input, price redaction, grounded URLs, brand/theme matches, freshness handling,
admin/non-admin access, account selection, caching, provider errors, both trade
directions, chosen-item scoping, incoming delivery evidence, cancelled/returned
exclusion, cross-source deduplication and stronger-source ranking.
Run it alongside `scripts/check_item_value_privacy.py`, web navigation regressions,
and the web production build before release.


A local live-provider smoke check on December 21 used the previously read 85-record
closet sample and returned three grounded clothing candidates from Alice + Olivia
and Hervé Léger. This verifies the search path, not complete catalog coverage.
Desktop and narrow-screen layout checks use an isolated QA fixture, not live
member sessions. No staging or production deployment was performed.

The December 21 trade-signal extension remains local. Accepted selections and
recorded incoming deliveries are displayed separately. The earlier three-product
live search predates this extension and does not certify the updated trade-weighted
recommendation output. The expanded feature suite has 27 passing cases.

A read-only query against the selected production account found 15 raw eligible
trade-item records before deduplication: 14 confirmed selections without incoming
delivery confirmation and one with an incoming delivery record. No trade, listing,
shipment or provider state was changed.
