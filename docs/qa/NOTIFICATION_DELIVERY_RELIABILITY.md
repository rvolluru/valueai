# Notification replay investigation and verification

December 4, 2026. Server/web and workers are deployed and verified in staging and
production. Updated mobile binaries were built and verified; existing installations
must update.

## Confirmed design gaps

Shipping workers start a pass on restart. Previously, each replica could read the
same shipment before sending; reminder timestamps were written only afterward.
Tracking refresh and notification insertion were separate, UUIDs were random, and
there was no durable dispatch claim. Old failed sends retained eligibility after
configuration repairs. Web/native snapshot polls could independently manufacture
alerts also represented by server notification history. Native polling could also
schedule a local OS notification alongside remote push.

The prior sequential-success tests did not cover those restart/concurrency cases.
The deployment log window queried during the initial investigation did not return
matching events; no claim is made that every user-reported replay was individually
attributed from that query. The defects above were confirmed directly in code.

## Implemented protections

- Migration seeds existing history and labels without sending or deleting history.
- Row-locked status update, semantic event, history and queued channels commit together.
- Atomic outbox claims and a shared scan lock handle API/worker and replica races.
- No automatic recovery of possibly accepted sends. Unknowns are visible in the
  admin delivery view and the append-only per-attempt ledger.
- Confirmed rejection retries are bounded; expired and superseded work is not sent.
- SES SDK automatic retries are disabled for sends; transport retries cannot bypass
  the ledger (this also protects the existing daily digest claim).
- Legacy unsent/overdue reminders are suppressed. Known future reminder deadlines
  survive. New reminders are due after 24 hours with a one-hour delivery window.
- Snapshot polling only refreshes UI data. Persisted account/environment cursors
  keep first hydration, stale backlog and already-read activity silent. Only the
  authoritative server path creates activity alerts and background pushes.

## Verification

Regression coverage includes eight simultaneous SQLite connections and eight real
PostgreSQL connections, restart before dispatch, interruption after possible provider
acceptance, retry exhaustion, expiration, cutover seeding, status normalization,
regression/out-of-order updates, superseded intermediate statuses, old reminders,
repeated producer calls, and client reload/history/read/background behavior.

A provider-accepted email/push is not a verified inbox/device receipt. Unknown
provider outcomes remain an operational review case rather than an exactly-once
promise. Mobile source can be compiled here; installed native clients need a new
binary/distribution to receive client-side fixes.

## Deployment verification

The final runtime rollout is staging API 31 / worker 22 and production API 211 /
worker 79, with migration versions 0021/0022 present and the 900-second interval
retained. Both startup/restart audits found zero pre-cutover deliveries eligible/sent
and zero duplicate accepted delivery keys. SES SDK total attempts=1 was checked
inside both environments, and simulator sends were accepted. Health/authentication
and exact served web asset checks passed. The standalone guide was published on December 5 as a documentation-only image
layer (staging API 32, production API 212); final revisions are recorded in the release
record `docs/releases/NOTIFICATION_DELIVERY_2026-12-04.md`.
