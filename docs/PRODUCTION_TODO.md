# Jouft production-readiness checklist

Updated December 21, 2026.

Jouft web/API is running in production and staging. This checklist covers remaining
public-launch acceptance and scale readiness. Implemented or deployed functionality
is distinguished from full end-to-end acceptance. Healthy services and passing unit
tests do not establish whole-application readiness.

[The CSV tracker](PRODUCTION_READINESS_TODO.csv) is the editable source for IDs,
status, completion criteria, dependencies, owner and target date. Existing IDs and
columns are retained. All owners remain Unassigned and target dates are blank.
Priorities and release gates are proposed until a release owner approves them.

69 tasks: 27 Open, 1 Blocked, 18 Verify, 22 Retest, 1 Local only.
Priorities: 45 P0, 23 P1, 1 P2.

- **Open:** implementation or an operational decision remains.
- **Blocked:** a known prerequisite prevents acceptance; currently staging payments.
- **Verify:** present capability or configuration needs evidence.
- **Retest:** implementation exists, but current-release acceptance remains.
- **Local only:** implemented locally and not deployed; not a public-launch dependency.
- **P0:** proposed public-launch gate. **P1:** important launch/scale work.
  **P2:** follow-up experiment.

## Highest-priority sequence

| Order | Work | Tracker IDs | Completion evidence |
| --- | --- | --- | --- |
| 1 | Establish staging transactional sandbox | ENV-02, ENV-01 | Dedicated test credentials and signed test webhook for API/worker; verified test modes and two-account fixtures. |
| 2 | Accept one complete two-account money and trade lifecycle | SHIP-01, PAY-01, PAY-02, SHIP-15, COMMS-01 | Charges, declines/authentication, duplicate clicks, timeout/uncertain recovery, labels, refunds, transactions and actual receipt delivery. |
| 3 | Complete package correction and shipping margin operations | SHIP-02 through SHIP-13 | Actual package confirmation, carrier adjustment evidence, sender matching, review/dispute/reimbursement path and reconciled net margin. |
| 4 | Qualify current web and native builds | QA-01 through QA-07, MOB-01 through MOB-03 | Full 21-workflow Android run, current manual cases, physical iOS and browser checks, original defect retests and release sign-off. |
| 5 | Encrypt production storage and prove restoration | DB-01, DB-02 | Encrypted cutover plan, isolated restore drill, measured recovery objectives, validated records and rollback. |
| 6 | Remove shared-connection transaction risk | DB-03 | Bounded connection pool and request-scoped transaction tests under concurrent PostgreSQL traffic. |
| 7 | Finish financial exception/support operations | ADMIN-01 through ADMIN-03, PAY-03, SHIP-06 through SHIP-09 | Audited recovery, cancellation/refund/dispute ownership, queues and reconciliation. |
| 8 | Make releases reproducible and privacy checks mandatory | REL-03, SEC-01 through SEC-05, QA-04 | Reviewed committed source, enforced CI, exact artifact mapping, least privilege and no non-admin item-value exposure. |

## Current evidence and changes since the old checklist

- **Shipping payments are implemented and deployed.** The former flat 12 USD fee
  and fixed 5 lb / 16 x 12 x 8 inch customer allowance are superseded. The current
  customer fee is 6 USD when carrier cost is below 4.50 USD; otherwise carrier cost
  plus 25%, rounded to the nearest whole dollar using half-up rounding. Shippo is
  paid the selected carrier rate. Estimated weight/dimensions inform carrier quotes.
  Margin, accurate packed measurements and adjustment recovery still need acceptance.
  See [shipping release](releases/SHIPPING_PAYMENTS_2026-12-17.md).
- **Payments and card maintenance are deployed.** Selected-card checkout, failed
  charge reasons, transaction history, receipt queuing and card availability checks
  exist. Actual current-build financial/provider/email acceptance is not complete.
  See [payment release](releases/PAYMENT_METHODS_2026-12-18.md).
- **Web account/payment UX deployed December 21.** Payments has Payment Methods and
  Transactions tabs. Receive email updates is an ON/OFF account draft saved with
  Save Account; Cancel discards the draft. Keys/settings were preserved in both
  environments. See [release record](releases/ACCOUNT_SETTINGS_2026-12-21.md).
- **Mobile artifacts exist.** December 18 production Android 1.0.0/18 and iOS 1.0.0/9,
  plus staging Android 0.1.0/10 and iOS 0.1.0/75, were built/uploaded. TestFlight
  processing and tester installation were not independently confirmed. Later mobile
  Payments changes remain local and require a new native build and acceptance.
- **Staging payment testing is blocked.** Read-only ECS inspection December 21
  confirms the staging API has no Stripe secret binding. A Shippo binding exists,
  but its effective mode was not re-authenticated in this update. December 18
  records note a live Stripe value inside the staging secret, not attached to
  services. Provision dedicated test values and verify API and worker modes.
- **Production RDS is still unencrypted.** Read-only AWS inspection December 21
  confirms StorageEncrypted=false, MultiAZ=true, 14-day backup retention,
  DeletionProtection=true and PubliclyAccessible=false. Backups exist; a proven
  restore is still required. Staging also remains unencrypted and has zero
  automated backup retention; document intentional test-data recovery separately.
- **Database connection risk remains in source.** get_db is process-cached and
  Database retains a single reconnecting psycopg connection. Request-scoped
  transactions and bounded pooling remain DB-03, not a completed scale feature.
- **Item values are admin-only in the deployed implementation.** Server redaction,
  regression tests and live JSON/share checks exist. Full distributed-client and
  communication acceptance and mandatory remote CI remain SEC-05/REL-03.
- **Style Recommendations is an optional local experiment.** The admin-only MVP
  has feature/privacy tests and a successful live search, but no deployment,
  customer delivery or persisted preference learning. DISC-01 is P2 Follow-up,
  not a public-launch blocker. See [MVP scope](STYLE_RECOMMENDATIONS_MVP.md).
- **Provider defaults need review.** A December 21 local provider request confirmed
  gpt-5-mini is deprecated. The recommendation MVP has a separate working model
  setting. Audit actual assistant/worker/runtime bindings rather than assuming
  every environment uses the source default; AI-04 tracks this.

Status evidence comes from the cited release records, source review and the
explicitly dated AWS inspections. Unchanged Verify/Retest entries have not been
newly certified. The November Android coverage matrix and older defect statuses
remain historical evidence, not current whole-application acceptance.

## Before increasing traffic

Complete realistic load/soak tests and database sizing (DB-04, SCALE-01), prove API
and worker autoscaling (SCALE-02), and review distributed abuse/rate controls
(SCALE-03). Verify production alarm delivery and recovery ownership (OPS-01 through
OPS-05), budget limits (OPS-06), and complete AI quality/cost telemetry (AI-03).
Review current provider models (AI-04). A healthy endpoint or average-cost estimate
is not proof of peak capacity or unit economics.

## Task index

### Shipping payments

- [ ] **SHIP-01 (P0; Retest)** Retest deployed carrier-rated shipping payments and recovery — Before public launch.

### Shipping adjustments

- [ ] **SHIP-02 (P0; Open)** Confirm actual package details and overage responsibility — Before public launch.
- [ ] **SHIP-03 (P0; Open)** Define and review sender overage reimbursement policy — Before public launch.
- [ ] **SHIP-04 (P0; Open)** Ingest carrier invoice adjustments — Before public launch.
- [ ] **SHIP-05 (P0; Open)** Match adjustments to the sender and original label — Before public launch.
- [ ] **SHIP-06 (P0; Open)** Add admin adjustment review and reimbursement queue — Before public launch.
- [ ] **SHIP-07 (P0; Open)** Notify senders of overages and offer a dispute path — Before public launch.
- [ ] **SHIP-08 (P0; Open)** Implement authorized overage collection or manual reimbursement — Before public launch.
- [ ] **SHIP-09 (P0; Open)** Reconcile original postage, adjustments and refunds — Before public launch.
- [ ] **SHIP-10 (P0; Retest)** Test carrier package corrections and reimbursement outcomes — Before public launch.

### Shipping economics

- [ ] **SHIP-11 (P0; Verify)** Validate carrier-rated shipping margin across contiguous-US routes — Before public launch.
- [ ] **SHIP-12 (P1; Open)** Review carrier and service selection rules — Before public launch.

### Shipping operations

- [ ] **SHIP-13 (P0; Open)** Handle carrier-ineligible or unquotable parcels before purchase — Before public launch.
- [ ] **SHIP-14 (P1; Verify)** Verify contiguous-US addresses beyond state text — Before public launch.
- [ ] **SHIP-15 (P0; Retest)** Retest create, reprint and 30-day replacement end to end — Before public launch.
- [ ] **SHIP-16 (P1; Open)** Resolve legacy labels with unknown purchase dates — Before public launch.
- [ ] **SHIP-17 (P1; Open)** Monitor unused-label refunds and the refund window — Before public launch.

### Shipping UX

- [ ] **SHIP-18 (P1; Open)** Define holidays and carrier-specific label age policies — Follow-up.

### Shipping protection

- [ ] **SHIP-19 (P1; Verify)** Review insurance and high-value-item coverage — Before public launch.

### Environment safety

- [ ] **ENV-01 (P0; Blocked)** Configure staging Stripe sandbox and verify transactional test modes — Before public launch.
- [ ] **ENV-02 (P0; Open)** Separate production and staging provider secrets — Before public launch.

### Payments

- [ ] **PAY-01 (P0; Retest)** Verify subscription and trial lifecycle — Before public launch.
- [ ] **PAY-02 (P0; Retest)** Verify payment webhook and reconciliation reliability — Before public launch.

### Trade operations

- [ ] **PAY-03 (P0; Verify)** Define cancellation, dispute and reimbursement operations — Before public launch.

### Release acceptance

- [ ] **QA-01 (P0; Retest)** Run the complete 21-workflow Android suite on current build — Before public launch.
- [ ] **QA-02 (P0; Retest)** Complete remaining manual QA cases and category coverage — Before public launch.
- [ ] **QA-03 (P0; Retest)** Run cross-browser and mobile-web acceptance — Before public launch.
- [ ] **QA-04 (P0; Retest)** Verify privacy and cross-account isolation — Before public launch.
- [ ] **QA-05 (P0; Retest)** Close outstanding defect retests — Before public launch.
- [ ] **QA-07 (P0; Open)** Run controlled production smoke and release sign-off — Before public launch.

### Accessibility

- [ ] **QA-06 (P1; Retest)** Perform keyboard, screen-reader and large-text review — Before public launch.

### Mobile delivery

- [ ] **MOB-01 (P0; Open)** Release current mobile changes and verify Android install/upgrade — Before public launch.
- [ ] **MOB-02 (P0; Open)** Release current iOS changes through the existing TestFlight app records — Before public launch.
- [ ] **MOB-03 (P1; Retest)** Exercise second Android OS and physical iOS devices — Before public launch.

### Database

- [ ] **DB-01 (P0; Open)** Move production RDS data to encrypted storage — Before public launch.

### Disaster recovery

- [ ] **DB-02 (P0; Verify)** Prove database restore and recovery objectives — Before public launch.

### Database reliability

- [ ] **DB-03 (P0; Open)** Replace shared request DB connection lifecycle — Before public launch.

### Database capacity

- [ ] **DB-04 (P1; Verify)** Size database and connection limits under load — Before scale.

### Observability

- [ ] **OPS-01 (P0; Verify)** Verify production alarms and on-call delivery — Before public launch.

### Recovery

- [ ] **OPS-02 (P0; Retest)** Document and test rollback with schema compatibility — Before public launch.
- [ ] **OPS-03 (P0; Retest)** Verify background-job recovery and DLQ replay — Before public launch.

### Release configuration

- [ ] **OPS-04 (P1; Open)** Extend configuration-preserving rollouts with drift and test-mode checks — Before public launch.
- [ ] **REL-03 (P0; Open)** Commit reviewed source and enforce release/privacy CI — Before public launch.

### Operational runbooks

- [ ] **OPS-05 (P1; Open)** Write incident, provider-outage and customer-support runbooks — Before public launch.

### Cost control

- [ ] **OPS-06 (P1; Verify)** Set budgets and per-provider usage alerts — Before scale.

### Capacity

- [ ] **SCALE-01 (P1; Open)** Run realistic load and soak tests — Before scale.
- [ ] **SCALE-02 (P1; Verify)** Validate API and worker autoscaling behavior — Before scale.

### API resilience

- [ ] **SCALE-03 (P1; Verify)** Audit request limits and abuse controls — Before scale.

### Security

- [ ] **SEC-01 (P0; Verify)** Review authorization and admin privileges — Before public launch.
- [ ] **SEC-02 (P0; Verify)** Review secret handling and rotation procedure — Before public launch.
- [ ] **SEC-03 (P0; Verify)** Verify file and image access controls — Before public launch.
- [ ] **SEC-04 (P1; Verify)** Run dependency and application security review — Before public launch.

### Privacy

- [ ] **PRIV-01 (P0; Verify)** Define retention and deletion across records and media — Before public launch.
- [ ] **SEC-05 (P0; Retest)** Certify admin-only item values across every surface — Before public launch.

### Policy and consent

- [ ] **PRIV-02 (P0; Verify)** Review user-facing terms and consent records — Before public launch.

### Listing quality

- [ ] **AI-01 (P0; Retest)** Validate analysis and mannequin quality across categories — Before public launch.

### Listing safety

- [ ] **AI-02 (P0; Retest)** Verify pending/failed previews cannot silently replace approved images — Before public launch.

### Analysis operations

- [ ] **AI-03 (P1; Open)** Add quality and cost monitoring for analysis providers — Before scale.

### Admin operations

- [ ] **ADMIN-01 (P0; Retest)** Verify admin financial and recovery controls — Before public launch.
- [ ] **ADMIN-02 (P1; Open)** Consolidate operational review queues — Before public launch.

### Admin audit

- [ ] **ADMIN-03 (P1; Verify)** Review audit trails and exports for sensitive actions — Before public launch.

### Admin support

- [ ] **ADMIN-04 (P1; Retest)** Verify waitlist export and admin email workflow — Before public launch.

### Email

- [ ] **COMMS-01 (P0; Retest)** Verify transactional email delivery and sender configuration — Before public launch.
- [ ] **COMMS-02 (P0; Retest)** Retest daily feed and unsubscribe enforcement — Before public launch.

### Notifications

- [ ] **COMMS-03 (P1; Retest)** Verify push and deep-link navigation on distributed builds — Before public launch.

### Documentation

- [ ] **REL-01 (P1; Open)** Refresh stale platform and defect documentation — Before public launch.

### Launch decision

- [ ] **REL-02 (P0; Open)** Assign owners and approve release gates — Before public launch.

### Provider configuration

- [ ] **AI-04 (P1; Verify)** Audit deprecated model defaults and effective provider models — Before public launch.

### Recommendations

- [ ] **DISC-01 (P2; Local only)** Evaluate and optionally release admin Style Recommendations MVP — Follow-up.

## Completion process

Assign an accountable owner and target date in the CSV. Resolve named dependencies,
implement the scoped change, and attach validation and artifact references before
marking Done. Preserve original failed/blocked/not-run results and close defects
only after their acceptance criteria pass on the specified candidate build.

A local fix is not a deployment, and a deployment is not complete acceptance.
Require reviewed public-launch gates and named, documented exceptions before
sign-off. Follow [the defect workflow](qa/DEVICE_FARM_DEFECT_WORKFLOW.md).

This update changes documentation only. It does not authorize credential changes,
infrastructure migration, live payments/postage, external messages, commits or
deployment. Existing distribution preferences remain: downloadable Android APKs
without Google Play submission, and existing environment-specific iOS app records.
