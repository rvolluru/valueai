# Jouft production-readiness to-do list

Updated December 1, 2026.

The web/API is already deployed in production. This is the remaining public-launch and scale-readiness backlog, not a claim that production has no working features or that every unverified capability is missing. It combines confirmed gaps, user-requested shipping work, pending acceptance and proposed operational checks. It is a scoped baseline from the cited repository records and conversation, not an exhaustive security/compliance certification.

The editable source of task status, owner, target date, dependencies and completion criteria is [the CSV tracker](PRODUCTION_READINESS_TODO.csv). Keep this index synchronized when changing task scope. Priorities and launch gates are proposed for product/release approval; all assigned owners are currently Unassigned and no due dates have been invented.

65 tasks: 26 Open, 22 Verify, 17 Retest. P0 means a proposed public-launch blocker; P1 means important readiness/scale work. Open identifies a confirmed gap or explicitly requested/proposed work; Verify means present status is not established; Retest means implementation or earlier coverage exists but current acceptance evidence is needed. Closed historical defects are not re-added as open implementation work.

## Shipping adjustments requested

Tasks SHIP-02 through SHIP-10 cover package-limit acknowledgement; the sender-responsibility and reimbursement policy; carrier adjustment ingestion; label/sender matching; admin evidence and review; user notification/disputes; authorized collection or a manual reimbursement path; financial reconciliation; and end-to-end tests. Shippo/carrier adjustments bill the purchasing account and are not capped by Jouft's USD 12 customer price. Automatic customer recovery is not implemented.

## Current evidence and boundaries

- December 1 web/API shipping changes are deployed to production and staging; native distribution and authenticated manual acceptance remain pending. See [the release record](releases/DEPLOYMENT_2026-12-01.md).
- Read-only AWS RDS inspection on December 1 confirmed valueai-mvp-postgres is db.t4g.small, StorageEncrypted=false, MultiAZ=true, BackupRetentionPeriod=14, DeletionProtection=true and PubliclyAccessible=false. DB-01 addresses encryption; DB-02 verifies actual restore capability rather than reimplementing existing backups. No infrastructure was modified for this tracker.
- The [Android coverage matrix](qa/ANDROID_AUTOMATION_COVERAGE.md) records implemented scenarios and manual gaps; it does not establish latest-release whole-application acceptance. The [defect register](qa/DEFECT_REGISTER.md) contains pending retests. Older configuration/parity reports need revalidation rather than being assumed current.
- No code, provider keys, deployments, payment collection or shipping purchases are authorized by this documentation task. Existing user preferences remain: Android APK distribution without Play Store submission, and the existing iOS app record.

## To-do index

### Shipping payments

- [ ] **SHIP-01 (P0; Open)** Collect the USD 12 outbound shipping fee — Before public launch.

### Shipping adjustments

- [ ] **SHIP-02 (P0; Open)** Require package accuracy and overage acknowledgement — Before public launch.
- [ ] **SHIP-03 (P0; Open)** Define and review sender overage reimbursement policy — Before public launch.
- [ ] **SHIP-04 (P0; Open)** Ingest carrier invoice adjustments — Before public launch.
- [ ] **SHIP-05 (P0; Open)** Match adjustments to the sender and original label — Before public launch.
- [ ] **SHIP-06 (P0; Open)** Add admin adjustment review and reimbursement queue — Before public launch.
- [ ] **SHIP-07 (P0; Open)** Notify senders of overages and offer a dispute path — Before public launch.
- [ ] **SHIP-08 (P0; Open)** Implement authorized overage collection or manual reimbursement — Before public launch.
- [ ] **SHIP-09 (P0; Open)** Reconcile original postage, adjustments and refunds — Before public launch.
- [ ] **SHIP-10 (P0; Retest)** Test oversized and overweight package outcomes — Before public launch.

### Shipping economics

- [ ] **SHIP-11 (P0; Verify)** Validate USD 12 pricing across contiguous-US routes — Before public launch.
- [ ] **SHIP-12 (P1; Open)** Review carrier and service selection rules — Before public launch.

### Shipping operations

- [ ] **SHIP-13 (P0; Open)** Provide an explicit path for packages over allowance — Before public launch.
- [ ] **SHIP-14 (P1; Verify)** Verify contiguous-US addresses beyond state text — Before public launch.
- [ ] **SHIP-15 (P0; Retest)** Retest create, reprint and 30-day replacement end to end — Before public launch.
- [ ] **SHIP-16 (P1; Open)** Resolve legacy labels with unknown purchase dates — Before public launch.
- [ ] **SHIP-17 (P1; Open)** Monitor unused-label refunds and the refund window — Before public launch.

### Shipping UX

- [ ] **SHIP-18 (P1; Open)** Define holidays and carrier-specific label age policies — Follow-up.

### Shipping protection

- [ ] **SHIP-19 (P1; Verify)** Review insurance and high-value-item coverage — Before public launch.

### Environment safety

- [ ] **ENV-01 (P0; Verify)** Reverify staging Stripe and Shippo test modes — Before public launch.
- [ ] **ENV-02 (P0; Verify)** Separate production and staging provider secrets — Before public launch.

### Payments

- [ ] **PAY-01 (P0; Retest)** Verify subscription and trial lifecycle — Before public launch.
- [ ] **PAY-02 (P0; Verify)** Verify payment webhook and reconciliation reliability — Before public launch.

### Trade operations

- [ ] **PAY-03 (P0; Verify)** Define cancellation, dispute and reimbursement operations — Before public launch.

### Release acceptance

- [ ] **QA-01 (P0; Retest)** Run the complete 21-workflow Android suite on current build — Before public launch.
- [ ] **QA-02 (P0; Retest)** Complete remaining manual QA cases and category coverage — Before public launch.
- [ ] **QA-03 (P0; Retest)** Run cross-browser and mobile-web acceptance — Before public launch.
- [ ] **QA-04 (P0; Retest)** Verify privacy and cross-account isolation — Before public launch.
- [ ] **QA-05 (P0; Retest)** Close outstanding defect retests — Before public launch.

### Accessibility

- [ ] **QA-06 (P1; Retest)** Perform keyboard, screen-reader and large-text review — Before public launch.

### Release acceptance

- [ ] **QA-07 (P0; Open)** Run controlled production smoke and release sign-off — Before public launch.

### Mobile delivery

- [ ] **MOB-01 (P0; Open)** Build and distribute current Android APK — Before public launch.
- [ ] **MOB-02 (P0; Open)** Update existing iOS app in TestFlight — Before public launch.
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

- [ ] **OPS-02 (P0; Verify)** Document and test rollback with schema compatibility — Before public launch.
- [ ] **OPS-03 (P0; Retest)** Verify background-job recovery and DLQ replay — Before public launch.

### Release configuration

- [ ] **OPS-04 (P1; Open)** Add deployment configuration drift checks — Before public launch.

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

- [ ] **COMMS-01 (P0; Verify)** Verify transactional email delivery and sender configuration — Before public launch.
- [ ] **COMMS-02 (P0; Retest)** Retest daily feed and unsubscribe enforcement — Before public launch.

### Notifications

- [ ] **COMMS-03 (P1; Retest)** Verify push and deep-link navigation on distributed builds — Before public launch.

### Documentation

- [ ] **REL-01 (P1; Open)** Refresh stale platform and defect documentation — Before public launch.

### Launch decision

- [ ] **REL-02 (P0; Open)** Assign owners and approve release gates — Before public launch.

## Staging Shippo update — December 1

The staging API and worker now read the test Shippo key from the staging runtime secret. Read-only provider authentication passed and both services stabilized. See [the sanitized configuration record](releases/STAGING_SHIPPO_TEST_2026-12-01.md). ENV-01 remains Verify because Stripe sandbox and transactional-suite acceptance are still separate outstanding checks.

## Completion process

Assign a named owner and target date in the CSV. Confirm dependencies and current evidence, implement the scoped change, and attach validation/release references before marking Done. For tests, preserve Fail/Blocked/Not Run until retested or explicitly dispositioned. Launch approval requires reviewed public-launch gates and documented exceptions; scale gates must be approved before increasing traffic. Update this tracker with implementation/deployment status rather than equating code existence, a healthy endpoint or one device pass with acceptance.
