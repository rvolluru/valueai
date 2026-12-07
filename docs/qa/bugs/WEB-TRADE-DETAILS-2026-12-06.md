# Web Trades cards lack a full trade-details entry point

Status: deployed and verified in staging and production, December 6, 2026.
Application source: `efcee3d`.

The Trades inbox exposed listing-photo details and shipping labels, but no single
screen for the complete exchange, especially for accepted/delivered trades. The
requester's eligible-item picker is a selection workflow, not a trade-details view.

Every trade card now has **View trade details**. It opens
`?tab=trade_details&offer=<offer_id>`, refreshes the authorized trade with status=all
and the targeted offer ID, and fetches shipping details for finalized exchanges.
The page shows You give/You receive, the authoritative selected exchange listing,
participants, current status, acceptance flags, request/update dates, message,
reference, both-leg progress and the user's authorized shipping details. Existing
listing details and label download remain available. Back returns to Trades.

Loading and failed refreshes do not display an old trade snapshot. Retry refetches;
a shipping-only failure leaves the fresh trade visible with a separate error.
No acceptance, proposal, publication or label-purchase behavior changes.

Validation:

- Four shared regression tests cover selected-item resolution, completed trades,
  targeted fresh fetch, absent/failed records, updated progress and shipping errors.
- Isolated full web-workspace browser checks at 390px and 1280px cover card-to-page
  navigation, fresh message, selected item, delivered tracking, failure/retry,
  browser reload, Back and horizontal overflow. Mock APIs only; no real changes.
- Screenshots: `output/qa/web-trade-details/details-390.png` and
  `output/qa/web-trade-details/details-1280.png`.
- Staging API revision 39 and production API revision 218 reached steady state.
  Health returned 200, the protected exact-trade API returned 401 without sign-in,
  and served JS/CSS matched their release-image bytes. Existing runtime settings,
  secret references and worker definitions were retained.
- Rollout evidence: `docs/releases/evidence/web-trade-details/`.
