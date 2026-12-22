# Application regression test audit

Updated: December 21, 2026. Status: audit completed against the local worktree;
This is the baseline audit. Subsequent local remediation and verified results are tracked in
[Regression coverage implementation status](REGRESSION_COVERAGE_STATUS.md); activation and external acceptance remain distinct.

## Conclusion

The application has substantial business-logic coverage, but it does not have an
enforced, comprehensive release regression gate. Passing the focused checks does
not establish that the web screens render, the current mobile workflows work, or
production integrations behave correctly. The waitlist failure is an example of
a gap between isolated API/helper tests and the assembled application.

This audit covers test sources, web and mobile entry points, API routes, database
and worker tests, Device Farm selection, and deployment checks. The API inventory
contains 143 HTTP route decorators across nine modules; this is an inventory,
not a claim that every route has been exercised end to end. The worktree contains
uncommitted changes, so these findings must not be treated as a description of
one immutable deployed release.

## Execution and limitations

- Ran all host Python tests under `tests`, excluding physical-device tests, in an
  isolated SQLite environment with external provider connections blocked.
- Ran all 42 Node test files: 28 shared-client files and 14 web helper files.
  **178 tests passed; none failed or skipped.**
- Default pytest collection discovers 1,274 cases, including device cases. Host
  execution selects 1,219 cases; collecting a device case does not run it on a device.
- Final Python host results: **1,200 passed / 19 failed / none skipped** after
  supplying an isolated dummy email sender. Measured API statement coverage is
  **74.11%**; branch coverage was not collected.
  Coverage includes failing test execution and is not a release acceptance score.
- Local Python is 3.14; the API Docker image uses Python 3.11. A production-runtime
  CI run is still needed. No browser, physical-device, load, or real PostgreSQL
  acceptance run was performed in this audit.
- No live card payments, postage purchases, customer emails, or AI requests were
  authorized by this audit. The network guard caught an attempted call to
  `api.stripe.com`, demonstrating a missing provider mock in the host suite.
- Detailed local logs and coverage are under `/tmp/jouft-regression-audit/`.
  These temporary artifacts are not a durable CI report or evidence for a deployed build.

## Prioritized findings

P0 means required before claiming whole-application release acceptance. P1 means
the next reliability layer; individual affected releases may require it sooner.

| ID | Priority | Confirmed gap | Required regression coverage |
| --- | --- | --- | --- |
| REG-01 | P0 | The active GitHub production workflow has no broad pytest/Node regression gate. The remote workflow inventory does not contain the local privacy workflow. GitHub reports `main` is not protected. | Push and enforce a mandatory regression workflow; require its status before merge/deploy. Run all host Python and all JS helper files, build web, and fail on test failures. Check deployment paths as well as merges. |
| REG-02 | P0 | No mounted web component/browser test suite is configured. Source-text and extracted-function tests can pass while a page crashes or a button is unreachable. | Browser smoke tests for public and authenticated routes, rendered content, console errors, real API response shapes, navigation, loading/error states, and form submission. Test the built artifact, not just source. |
| REG-03 | P0 | The broad Python suite is not green. Several tests still expect regular-user valuation/debug fields or import removed flat-rate helpers. | Repair fixtures and assertions to match current requirements; retain admin pricing assertions and add non-admin absence assertions. Replace retired pricing assertions with current customer pricing rules. Do not restore forbidden fields merely to satisfy old tests. |
| REG-04 | P0 | Device Farm suite selection and current UI have drifted. Android regression YAML selects `android_smoke`; iOS YAML defaults to create-listing. Broad Android payment/shipping scenarios still navigate to retired controls. | Update selectors and user journeys, run all 21 workflows with fixture/sandbox requirements satisfied, and publish per-case results tied to the exact APK. Establish comparable iOS coverage. Blocked/Not Run cases must remain visible. |
| REG-05 | P0 | Isolated router tests frequently bypass the assembled app's auth/privacy middleware. This was the boundary that broke the waitlist response. | Exercise full-app anonymous, owner, other-user, admin, and impersonated access. Assert complete response contracts after middleware for public options, listing/analysis reads, exports, notifications, and assistant responses. Mount clients against those contracts. |
| REG-06 | P0 | Payment safety tests are extensive but mostly mocked. There is no current acceptance evidence here for real Stripe test-mode UI + webhook + database + receipt behavior. | Dedicated sandbox acceptance for setup, 3DS/action required, expired/detached/declined cards, duplicate clicks, provider timeouts, capture/refund recovery, payment history, and receipts. Assert failures never purchase postage or produce duplicate charges. |
| REG-07 | P1 | Concurrency and migration coverage relies heavily on SQLite or simulated PostgreSQL cursors. | Disposable PostgreSQL CI tests for migrations, rollback, advisory/row locks, concurrent acceptance, invitation limits, label purchase/recovery, outbox ownership, worker restarts, and multiple API/worker processes. |
| REG-08 | P1 | Account/subscription/payment tests do not mount the complete save/navigation workflow. Account details and email preference currently save through sequential requests. | Verify partial-save failure/retry, persisted ON/OFF preference after reload, cancel/unsaved changes, payment subtab loading/error states, saved-card confirmation, and preservation of subscription selections when managing cards. |
| REG-09 | P1 | Mobile source assertions do not prove keyboard, picker, modal, image editing, safe-area, or scroll behavior. | Android/iOS interaction tests for keyboard-visible login, birthday picker, image expand/rotate/save, edit-start-at-top, tab labels, modal stacking, accessibility labels, and small/large screen sizes. |
| REG-10 | P1 | Notification/outbox tests validate logic with mocks; external delivery, OS notification interaction, and scheduled multi-worker operation need acceptance evidence. | Test both trade parties, foreground/background/login baseline suppression, deduplication across restarts, unsubscribe enforcement, deep links, grouped shipping events, receipts, and provider bounce/failure handling with controlled QA recipients. |
| REG-11 | P1 | AI tests mostly validate prompts, fixtures, and mocked outputs; those do not establish current model output quality or supported capabilities. | Versioned evaluation fixtures across clothing, shoes, and all accessories; front-view fidelity, condition discrepancies, missing evidence, schema failures, provider/model changes, and edit/invalidation races. Separate deterministic CI from controlled paid evaluations. |
| REG-12 | P1 | Deployment health checks prove HTTP availability and asset references, not working journeys. No automated accessibility/performance acceptance suite was found. | Post-deploy browser smoke on both environments, role-based navigation, public waitlist render, protected-route errors, critical assets, accessible controls, and representative latency/load budgets. |

## Concrete test drift to repair

### Device Farm selectors

In `tests/devicefarm/tests/test_android_workflows.py`:

- `shipping_quote_label` taps **Get Shipping Quote** even though the standalone
  quote action has been removed from the intended workflow.
- `payment_add_default_remove` opens **Subscription** to add/manage cards; the
  current mobile code places them in **Payments → Payment Methods**.
- The cardholder-name step is conditional on the control existing. It cannot
  detect the absence of a required name field. First define the desired billing
  collection contract, then assert it explicitly.

The suite already has useful safeguards: sandbox verification, disposable-account
requirements, cleanup, and a complete-run mode that treats Blocked/Not Run cases
as incomplete. Preserve those protections while repairing the journeys.

### Host failures

The initial isolated run produced **1,190 passed / 29 failed**. Ten failures were
associated with sender configuration being deliberately blanked by the audit;
the tests instantiate settings without supplying a sender and therefore depend
on environment/default configuration. A second run supplies a harmless dummy
sender while retaining the network block to distinguish these setup dependencies
from persistent failures. That run finished with **1,200 passed and 19 failed**:

| Failure group | Cases | Interpretation |
| --- | ---: | --- |
| Missing valuation/debug fields in non-admin responses | 12 | Assertions conflict with current privacy boundaries; use appropriate admin fixtures for pricing checks and retain non-admin redaction assertions. |
| Removed flat-rate helper imports | 2 | Tests target retired implementation. |
| Publication rejected for manual review | 2 | Diagnose fixtures against current review rules. |
| Missing admin correction evaluation case | 1 | Requires targeted contract/implementation diagnosis. |
| Expired-card subscription request reaches unmocked Stripe | 1 | Provider isolation is incomplete; expected 402 becomes 503 under the network guard. |
| Principal fixture lacks `auth_type` | 1 | Incomplete test double. |

These are observed local test failures, not 19 confirmed production bugs.

The initial persistent-failure candidates include:

- Two imports of removed `_apply_shippo_flat_rate_quote` in
  `tests/test_api_integration.py`.
- Analysis/listing tests accessing `valuation`, `estimated_value`, or `debug` from
  non-admin responses. Current privacy requirements intentionally hide these.
- Publish tests receiving manual-review HTTP 409 rather than expected success;
  determine whether fixtures satisfy current publication rules before declaring
  an application defect.
- An expired-card subscription test returning HTTP 503 after an unmocked Stripe
  attempt rather than its expected HTTP 402.
- An admin correction test missing expected `evaluation_case` output, and a
  pricing-review principal fixture missing `auth_type`. These need targeted
  diagnosis; a broad failing test is not by itself proof of a production defect.

## Workflow coverage matrix

Existing logic tests are valuable. The gaps below concern missing integration or
acceptance layers, not an assertion that the underlying feature has no tests.

| Area | Existing coverage | Missing acceptance layer |
| --- | --- | --- |
| Home, waitlist, help, legal pages | Access-request validation, CSV/export, options contract and middleware regressions | Built-browser public-route matrix; required fields, dropdown chips, Places failure/retry, submission and confirmation, consent, admin notification |
| Login, sessions, admin authorization | Clerk verification, migration and route/privacy tests | Real SDK session restoration, production/test issuer mismatch, OAuth account-creation restrictions, expired session, unauthorized admin deep links |
| Profile and preferences | Username, age, phone clearing, gender independence, marketplace preferences | Complete save/reload/cancel flow and sequential-request failure recovery; shopping preferences retained across gender/session changes |
| Payments and subscriptions | History, receipts, card maintenance, trial limits and shipping payment state-machine tests | Current web/native payment forms, billing collection, 3DS, webhook delivery, automatic card updates, plan/card changes with clear feedback |
| Closet, create/edit/review/publish | Listing agent, analysis pipeline, subcategories, photo refresh, archived closet and review rules | Mounted end-to-end create → analysis → edit → review → publish; photo rotation persistence and approved mannequin selection |
| Marketplace, sizes and matching | Directional preferences, guidance, size normalization and brand helpers | Two-account browser/native flows across US/EU/IT sizes, category/subcategory/brand changes, unknown sizes, stale preferences and restored sessions |
| Trades and candidate selection | Creation guard, groups, candidate browser and acceptance notification tests | Two-account end-to-end selection/acceptance, concurrent stale actions, inventory changes, clear statuses and refreshed trade detail after opening |
| Shipping and tracking | Pricing, estimates, lifecycle, purchase idempotency, uncertain outcomes, tracking and admin tests | Stripe + Shippo sandbox journey; displayed customer amount vs carrier charge, current label-download controls, refresh eligibility and webhook progression |
| Notifications and emails | Delivery ledger, history, grouping, match-feed and staging isolation tests | Controlled external delivery, tap/deep-link behavior, restart/relogin suppression, scheduler execution, accessible and correctly rendered emails |
| Admin tools | Review/corrections, invitations, access requests, shipping admin and recommendation tests | Browser role matrix, export/download, mutation confirmation and audit trail, admin-only valuation visibility on every surface |
| AI assistant and mannequin | Evidence, pricing, identity, assistant tools/status, fidelity and prompt tests | Current-provider quality evaluation, input/edit races, actual rendered front-facing product fidelity across categories |
| Storage, workers and operations | Queue, storage paths, migrations and deployment-helper tests | Real object storage/signed URL lifecycle, upload limits and recovery, production database behavior, multi-worker retries, restore drills and load |

## Recommended release gates

1. **Every change:** all deterministic Python/JS tests, web build, privacy tests,
   and analysis-guide synchronization where applicable. No external credentials
   required; fail unexpected network access.
2. **Every deployable web build:** mounted browser tests for public routes and the
   main signed-in workflows, including regular/admin access and API error states.
3. **Database-sensitive changes:** real PostgreSQL migrations and concurrent
   multi-worker integration tests against an isolated database.
4. **Staging release acceptance:** controlled sandbox transactions and two-account
   trade/notification workflows, using dedicated test-provider credentials.
5. **Mobile release:** current-build Android broad suite and iOS critical journeys;
   expand iOS parity. Record build ID/hash, environment, cases, screenshots,
   failures and Blocked cases. A source change or helper pass is not device evidence.
6. **After deployment:** read-only browser smoke for each environment. Keep
   purchase/email-generating checks confined to explicit QA fixtures and sandbox.

## Evidence and source references

- `scripts/check_item_value_privacy.py`: focused local gate, not the full suite.
- `.github/workflows/item-value-privacy.yml` and `deploy-prod.yml`: local proposed
  gate; active remote workflow inventory was checked separately using GitHub API.
- `scripts/deploy_preserving_runtime.py`: health/auth/HTML post-deploy checks.
- `apps/web/package.json`: no mounted component/browser test runner configured.
- `apps/web/src/lib/mobileLayout.test.mjs` and `subscriptionFailure.test.mjs`:
  source inspection and extracted-function coverage.
- `packages/app-client/src/mobileShippingPurchaseDialog.test.mjs`: mocked
  extracted mobile function, not a mounted native interaction.
- `tests/devicefarm/android-regression-test-spec.yml`, `ios-test-spec.yml`,
  `run_remote.py`, and `tests/conftest.py`: scenario selection and completion rules.
- `docs/qa/ANDROID_AUTOMATION_COVERAGE.md`: November 9 report explicitly says
  whole-application acceptance is blocked. Historical failures need current-build
  retests; this audit does not assert that every historical defect is still present.
- `tests/test_shipping_payments.py`, `test_notification_delivery.py`,
  `test_invitation_trials.py`, and `test_item_value_privacy.py`: examples of strong
  existing business-rule, failure-recovery and privacy coverage to retain.

No application code, deployment, or release acceptance status was changed by this audit.
