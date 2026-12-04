# December 4, 2026 release — verified in staging and production

Source: `2c8c612` (application changes and tests), `52be3a8` (SES reminder template).

This release contains the current web/API/worker changes: listing subcategories and
original-tag sizing, marketplace guidance, profile usability, activity banners,
trade acceptance/shipping controls, parcel estimates, and background shipment
tracking through delivery. Native source is committed and iOS/Android JavaScript
exports compiled, but no new mobile binary/store release is included.

## Validation before rollout

- 1,017 backend tests passed, plus the deployment-preservation regression test.
- 189 client tests passed.
- All 20 migrations applied to a fresh local PostgreSQL database.
- ARM64 staging/production images built; installed API and shared listing-registry
  imports passed inside each image.
- Analysis guide regenerated and `--check` passed.
- Staging Shippo secret verified as test; production verified as live. Secret values
  and existing secret references are preserved.
- SES tracking and drop-off reminder templates created in us-east-1 and sample
  rendering validated. Source lives in `infra/ses/`. Rendering sends no email.

Hardware Device Farm tests need their device/Appium harness; they are not part of
this server/web release certification. Real carrier delivery and device push
receipt have not been observed by this rollout.

## Tracking behavior

The analysis worker owns the hourly shipping poll. Worker task definitions explicitly
set `SHIPPING_REMINDER_ENABLED=true` and `SHIPPING_REMINDER_AUTO_TRACK=true`; API
replicas keep their background loop disabled to avoid an additional polling owner.
Labelled shipments remain eligible after becoming `shipped`; only `delivered` and
`cancelled` are excluded. Drop-off reminders are skipped once a shipment is shipped,
out for delivery, delivered, returned, in exception or cancelled.

Status changes persist shipment progress and attempt in-app, email and registered-
device push notifications to both trade participants. Shipment delivery changes the
progress badge; it does not itself mark the trade completed.

## Rollout status

Staging migrations 0019/0020 succeeded after the first attempt timed out waiting for
an abandoned SELECT transaction. That specific idle session (nearly 12 hours old)
was terminated; no running write transaction was terminated. API 26 / worker 17
started successfully, the worker's background pass was observed, and the served
JavaScript/CSS match the built image byte for byte. All staging services reached steady state; health and sign-in checks passed.

Production migrations 0019/0020 succeeded without session cleanup. API 208 / worker
76 reached steady state, health returned 200, protected assistant reads returned
401, and served JavaScript/CSS match the image byte for byte. Background worker
startup/passes were observed in CloudWatch in both environments.

Initial background reminder attempts exposed missing SES template permissions:
production lacked template resources and staging lacked the application SES policy.
Commit `60555a4` records the policy correction in Terraform. The existing task roles
now allow the Jouft sender identity and seven explicit application template ARNs;
unrelated policies and all runtime credentials were retained. Tracking-template
sends from each environment's task role to `success@simulator.amazonses.com` were
accepted after the correction. This verifies service authorization and SES acceptance,
not delivery to a member's inbox or receipt of a device push.

The standalone analysis guide was republished as a documentation-only image
layer over these verified application images. The final staging API revision is 27
(worker 17); the final production API revision is 209 (worker 76). All four services
reached steady state. Final health/authentication checks and served asset hashes
passed in both environments. Both guides have SHA-256
`b5b333b420d0c756fe9ee4e4056b4c7f390343c30af40fb7f684aa134936502e`.
Worker application images are retained. `build_analysis_guide.py --check`, Terraform
format/validation and the final Git whitespace check passed.

Evidence: `docs/qa/evidence/shipping/final-rollout-2026-12-04.json` and
`docs/qa/evidence/shipping/ses-verification-2026-12-04.json`.

## Follow-up: 15-minute tracking interval

Source `e4475d1` changes the code default, Terraform environment and runtime-preserving
deployment helper to 900 seconds. Eleven targeted tracking/deployment tests passed;
Terraform format/validation and Git whitespace checks passed.

The worker-only environment rollout is verified and stable: staging worker 18 and
production worker 77 explicitly set `SHIPPING_REMINDER_POLL_SECONDS=900`. Application images,
API task definitions, credential references and reminder interval (24 hours) are
retained. This is an environment-only rollout; the source default takes effect in
future image builds, while the explicit task value controls existing images.

Live worker definitions were checked for the 900-second interval; startup background
passes recorded successful SES reminder sends (17 staging, 23 production). Health
checks returned 200 in both environments after rollout.
