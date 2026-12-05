# Notification delivery hardening — verified in staging and production

Application commits: `d98420a`, `b3855dd`, `ff0be14`, `299aa79`, `e79c9bd`.
Native client source: `d98420a` (later commits change server logic/docs only).

## Behavior

- Stable domain event identities survive restarts, wording changes and repeated
  producer calls. Distinct billing source events/proposals remain distinct.
- Shipping status, durable history and outbox channels commit together. Replicas
  share the scan lock; individual channel claims are atomic across API/workers.
- SDK-internal SES send retries are disabled. Explicit provider rejections have a
  three-attempt limit and five-minute backoff; unknown/interrupted acceptance is
  held for review. Attempt history is durable, with an authenticated admin view.
- Existing history/labels are seeded without sending or deleting history. Legacy
  unsent/overdue reminders do not catch up on restart. Known future deadlines remain.
  Tracking/push events expire after six hours; reminders have a one-hour window.
- Superseded states/labels and reminders after handoff/cancellation are skipped.
  Replacement labels use their new purchase time; manual handoff does not overwrite
  the carrier timestamp. Fresh late events use ingestion time for foreground cursors.
- Client snapshot polls only refresh data. Persisted account/environment cursors
  keep initial hydration, old/read activity and reloads quiet. Remote push owns
  background OS delivery; foreground polling does not schedule a second local push.
- The 900-second background interval is retained. SES acceptance is not proof of
  inbox/device delivery; held unknowns require provider reconciliation, not blind retry.

## Verification

1,038 backend tests and 193 client tests passed. Eight real PostgreSQL connections
produced one transition, two history entries and four unique channel attempts.
Tests cover crash/restart windows, simultaneous workers, retry exhaustion, expiry,
cutover backfill, copy changes, recurring billing source IDs, status aliases,
out-of-order/regressing scans, replaced labels and foreground/background hydration.
Hardware Device Farm tests require a device/Appium harness and were not run here.

Migrations 0021/0022 succeeded locally, on staging and in production. The final
runtime rollout is staging API 31 / worker 22 and production API 211 / worker 79.
All four services reached steady state. Startup/restart audits in both environments
found zero pre-cutover events eligible/sent and zero duplicate accepted delivery
keys. SES SDK total attempts=1 was verified in both environments, and simulator
sends were accepted using each environment's task role. Health returned 200,
unauthenticated audit reads returned 401, and JavaScript/CSS match the release
images byte for byte. The local API also returned 200 after additive migration.

The documentation-only guide rollout completed on December 5, 2026. Final task
revisions are staging API 32 / worker 22 and production API 212 / worker 79. All four
services are stable, final health/authentication/asset checks passed, and guide hashes
match the generated reader edition. Worker images are retained. No user notification history was deleted or marked read by
backfill. There is no automatic re-drive of an unknown provider outcome.

## Mobile delivery

Both APKs and IPAs completed. ZIP integrity, package/bundle IDs, API origins and Clerk
configuration were verified. Production APK signing matches the previous release.
Existing installations must update: building/submitting does not replace installed apps.

| Environment | Android | iOS/TestFlight submission |
|---|---|---|
| Staging | [0.1.0, code 5](https://expo.dev/artifacts/eas/fd3J_k62wXeWOeKN21QmNzeQZw3qCf6SRllPsbL2x3s.apk) | 0.1.0 (71); submission `ffbe15f5-4e51-4e09-98a8-ba66774f7577` FINISHED; ASC `6791465341` |
| Production | [1.0.0, code 14](https://expo.dev/artifacts/eas/MABEk0GqBm3mFa0GfrW3NTq7qbJnQLI_K8y2awuByHk.apk) | 1.0.0 (5); submission `1078eb25-e241-4fdf-8e34-90202e47e82c` FINISHED; ASC `6826942359` |

These are the existing Expo APK and TestFlight channels. No Google Play or public
App Store release was requested or performed. EAS submission completion verifies
upload acceptance; individual Apple processing/tester availability is not claimed.

Deployment evidence: `docs/qa/evidence/shipping/notification-replay-verification-2026-12-04.json`.
Binary verification: `docs/qa/evidence/shipping/notification-mobile-release-2026-12-04.json`.
