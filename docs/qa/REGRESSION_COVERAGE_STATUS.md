# Regression coverage implementation status

Updated December 21, 2026. Expanded source changes are implemented and verified locally.
Core GitHub gate activation was merged in [PR #1](https://github.com/rvolluru/valueai/pull/1):
`main` now requires the up-to-date `Regression gate`, including for administrators.
The [merged-main run](https://github.com/rvolluru/valueai/actions/runs/50950955016)
passed all jobs; [activation evidence](evidence/regression/2026-12-21/github-gates.json)
records the verified protection settings.
That gate covers the committed host suite on Python 3.11/3.14, shared/web/mobile
JavaScript tests, web compilation, and generated documentation. Expanded browser,
PostgreSQL, native-component and item-value privacy checks still require publishing
their corresponding pending application changes; these local results are not evidence
that those expanded layers ran on GitHub. Staging received a credentials-only
ECS rollout using its existing application images; production was not changed. This document follows up on the
[baseline audit](REGRESSION_TEST_AUDIT.md). It does not certify complete production acceptance.

## Verified results

| Layer | Result | What was exercised |
| --- | --- | --- |
| Host Python | 1,315 passed | All host files; isolated credentials; unexpected provider connections fail tests |
| Shared client + web helpers | 178 passed | Every shared-client and web helper test file |
| Built browser application | 38 passed | Chromium and mobile WebKit; actual React application and assembled FastAPI API |
| Native mounted components | 4 passed | Actual React Native shipping dialog: purchase/progress, success, expired cards, cancellation |
| PostgreSQL 16 | 8 passed | Real disposable database: migrations/restart, advisory locks/disconnect, duplicate purchase, uncertain purchase recovery, outbox deduplication, rollback, duplicate active trades and concurrent trial limits |
| Production public smoke | 6 passed | Home, waitlist, support, terms, privacy and data deletion; no business mutations |
| Staging public smoke | 5 passed, 1 failed | Waitlist crashes on undefined `.map` after loading options |
| Provider sandbox acceptance | 5 passed | Stripe authorization/capture/refund, idempotent retry, two decline cases, real Shippo test quote, and real Stripe → staging HTTPS webhook delivery; sandbox payments refunded; no label purchase |

The browser suite substitutes Clerk only at the identity-provider boundary in a
**separate test build** (`vite.regression.config.mjs`). Its server uses an isolated
SQLite database and blocks provider access. The normal production build does not
include this adapter. These checks do not replace real Clerk sign-in or native
PaymentSheet/device acceptance.

A fixture load check exercises concurrent closet reads over 1,000 listings and a
five-second p95 CI budget. This is a bounded regression check, not capacity planning
or a claim that production can serve 1,000 concurrent members.

## Audit remediation map

| Audit | Implemented change | Remaining evidence or action |
| --- | --- | --- |
| REG-01 Release gates | Reusable `regression.yml` runs Python 3.11/3.14, all JS helpers, web build, browser, real PostgreSQL and native components. Production workflow depends on it. Runtime-preserving rollout runs browser/native guards before AWS calls. Configuration tests protect the dependency. | Core aggregate `Regression gate` protection is enabled on remote `main`; PR #1 publishes the baseline-compatible workflow and makes production deployment depend on it. Publish expanded tests with their pending application changes before requiring those additional layers. |
| REG-02 Browser rendering | Full application browser suite with page-error checks, built assets, public pages, waitlist contract/retry/chips, images, two-account marketplace matches, profile, payment tabs/errors and trades. Mobile WebKit is included. | Expand real-provider authenticated browser acceptance once dedicated fixtures are configured. |
| REG-03 Failing host suite | Corrected stale privacy, retired pricing and publication fixtures; provider calls are mocked and environment-independent. All host tests now pass. | Keep the gate green; do not restore non-admin item values to satisfy old assertions. |
| REG-04 Device Farm | Android release spec selects `android_full`; payment and shipping steps use current controls. Navigation uses current tab labels and section headings rather than accidentally matching footer text. Custom confirmations and expanded mannequin galleries are supported. Added iOS create/analysis/profile/keyboard/payment/trade critical journey. | No new physical-device run was launched. Reviewed current-build fixtures and safe payment-provider settings are required. iOS critical coverage is still narrower than all 21 Android workflows. |
| REG-05 Assembled contracts | Full-app role matrix covers anonymous/member/other member/admin/forged metadata/impersonation, admin exports, private listing fields, ownership and invalid sessions. Browser waitlist uses real middleware. | Continue extending full-app contracts when routes or response shapes change; no claim that every endpoint/role combination is enumerated. |
| REG-06 Payments | Mounted native purchase feedback/disabled-card tests, browser payment tabs and retry, existing provider state-machine tests, explicit Stripe sandbox authorization/capture/idempotency/refund/decline suite and real Shippo quote check. | Both keys are now test-mode. API 47 / worker 34 bind the three staging Stripe fields and are stable, with their existing image digests pinned. Stripe actually delivered a test event and all deliveries were acknowledged; the payment was refunded. Real 3DS/PaymentSheet/customer receipt journeys remain acceptance work. |
| REG-07 PostgreSQL | Eight tests run against a fresh disposable database per test; CI PostgreSQL service is mandatory. Non-loopback/shared database URLs are refused. | Wider multi-process soak/failover and restore drills remain operational acceptance; SQLite concurrency is no longer the only tested backend. |
| REG-08 Account workflow | Browser verifies explicit save, no automatic preference PUT, partial-save error, retry, reload persistence and cancel restoring account/email fields. It exposed and fixed races that erased partial-save errors and could overwrite unsaved drafts during background hydration. Payment tabs and error recovery render correctly. | Broader plan-switch/billing/3DS journeys require the provider acceptance environment. |
| REG-09 Mobile interaction | Mounted native dialog tests plus a physical iOS critical journey and updated Android helpers; browser mobile viewport/accessibility checks. | Actual keyboard/picker/rotation/safe-area behavior needs physical Android/iOS runs. Mobile WebKit is not an iOS native-device pass. |
| REG-10 Notifications | Existing ledger/restart/deduplication/privacy tests now belong to the broad required gate; real PostgreSQL source-event deduplication is tested. | External email/push delivery, OS tap/deep links and delivery-provider failure acceptance need controlled QA recipients/devices. No customer messages were sent. |
| REG-11 AI quality | Deterministic mannequin contract matrix covers all 59 supported category/subcategory combinations, with complete-product closeup rules. Deployment smoke now uses the configured new-listing model instead of a hard-coded unrelated model. Existing evidence/invalidation/fidelity tests are in the full gate. | A reviewed real-image golden corpus and current-provider visual/model evaluation are still required. Prompt tests are not a visual-quality certificate. |
| REG-12 Post-deploy checks | Read-only browser smoke runs after the production workflow and every six hours for both web environments. Critical/serious WCAG A/AA public-page and account checks and a fixture load budget are automated. | The workflow activates only after push. Staging waitlist crash remains open; no application image was deployed in this task; only staging Stripe credential bindings changed. |

## Running the checks

From the repository root:

```sh
.venv/bin/python scripts/run_regressions.py --browser --mobile
```

Install Python development dependencies and run `npm ci` in `apps/web` and
`apps/mobile` first. Install browsers using `npx playwright install chromium webkit`
from `apps/web`. The browser server explicitly uses the root `.venv` interpreter.

For PostgreSQL, use a disposable local container, then run:

```sh
docker run --detach --name jouft-regression-postgres \
  --publish 127.0.0.1:55439:5432 \
  --env POSTGRES_USER=regression --env POSTGRES_PASSWORD=regression \
  --env POSTGRES_DB=jouft_regression postgres:16-alpine
REGRESSION_POSTGRES_URL=postgresql://regression:regression@127.0.0.1:55439/jouft_regression \
  .venv/bin/python scripts/run_regressions.py --browser --mobile --postgres
```

The PostgreSQL fixture creates and drops only uniquely named databases on that
loopback server. Do not supply production or staging database credentials.

Deployed smoke, without submitting forms or creating accounts:

```sh
PLAYWRIGHT_BASE_URL=https://www.jouft.com npm --prefix apps/web run test:smoke
PLAYWRIGHT_BASE_URL=https://staging.jouft.com npm --prefix apps/web run test:smoke
```

Only approved Jouft origins are accepted. Clerk's anonymous development-browser
initialization is allowed; business mutations and account sign-up POSTs are blocked.

Explicit provider acceptance lives in `tests/acceptance/test_provider_sandbox.py`;
it is excluded from the deterministic runner. Supply only dedicated test keys
through `JOUFT_ACCEPTANCE_STRIPE_KEY` and `JOUFT_ACCEPTANCE_SHIPPO_KEY` from a secret
store. Missing or live-mode credentials fail, rather than skipping or silently
falling back. Never put credentials in a fixture, report, command-line argument,
or source file. Stripe authorization/refund tests create test-mode financial objects.

## Release activation and remaining acceptance

Do not declare all audit gaps closed from the passing local counts. In particular:

1. Core gate verification passed in PR #1. Publish the expanded browser,
   PostgreSQL, native-component and item-value privacy checks with their application
   changes and add them to the required aggregate gate. Core host, JavaScript, web
   build and documentation checks already have branch protection configured.
2. Fix/deploy the staging waitlist drift and rerun its smoke test.
3. Complete the two-account payment/trade/receipt and 3DS acceptance journeys.
   Staging Stripe test keys, secret bindings and real webhook transport are now verified.
4. Run Android full and iOS critical suites on newly identified builds. Preserve
   per-case native results, exact build/device identity, screenshots, and failures.
   Blocked/Not Run is not Pass.
5. Complete real-provider email/push, visual AI evaluation, database restore and
   multi-worker soak acceptance with reviewed fixtures.

[Machine-readable results](evidence/regression/2026-12-21/summary.json) contain no
credentials. Full local reports are in `/tmp/jouft-*-regression.log`, the browser
HTML/trace reports, and `output/regression/`. CI uploads its reports even on failure.

## Staging Stripe follow-up verification

The user updated the staging secret and created an enabled test webhook at
`https://staging.jouft.com/v1/stripe/webhook`. The destination uses Snapshot
version `2026-05-27.dahlia` and includes the required event subscriptions.

`configure_staging_stripe.py` validated test-mode keys, preserved every non-Stripe
task setting, pinned the already running image digests, and bound server, public
and webhook keys on both staging services. ECS reached steady state. Terraform
now keeps the staging publishable key in the same runtime secret; staging rollout
helpers preserve these isolated references. Production configuration was not applied.

The real provider test created/refunded a sandbox payment. Stripe's resulting
`charge.succeeded` event has `pending_webhooks=0`; this account has exactly one
enabled destination, the staging endpoint. Invalid signatures are rejected with
HTTP 400. This verifies actual provider-to-app delivery, rather than merely a
locally generated signature. It does not certify subscription invoice compatibility
or customer receipt delivery for every workflow.

- [Runtime configuration evidence](evidence/regression/2026-12-21/staging-stripe-runtime.json)
- [Actual webhook delivery evidence](evidence/regression/2026-12-21/stripe-webhook-delivery.json)
