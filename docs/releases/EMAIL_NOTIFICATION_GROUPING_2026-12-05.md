# Shipping email grouping — December 5, 2026

Status: deployed and verified in staging and production. Application source: `a639b5d`.

Shipping alerts now collect by account and category for five minutes, then send on the next 15-minute worker pass. Ready-to-ship labels and reminders share one summary. In-transit, out-for-delivery, delivered and exception updates have separate summaries. Each message lists the relevant trades, carrier, tracking details and available labels. Up to 100 shipments appear in one message; larger queues continue in later windows. In-app and push alerts remain immediate.

Migration 0023 adds durable group guards and membership without changing the notification cutover or replaying history. Membership freezes before provider I/O. Explicit provider rejection retries the same group; uncertain acceptance holds the parent and every member for operator review. Each original delivery retains its expiry, attempt history and audit state. Superseded, cancelled or advanced shipments are filtered immediately before sending. SES SDK automatic retries remain disabled.

Validation: 1,046 backend tests passed; all nine focused grouping/provider tests passed. A real PostgreSQL test with eight concurrent connections produced one group of eight shipments and one email attempt. No business email was sent during these tests.

## Deployment verification

Migration 0023 completed in both environments. Runtime rollout: staging API 33 / worker 23; production API 213 / worker 80. ECS reported both services stable in both environments. Health returned 200; protected routes returned 401. The worker owns tracking with a 900-second interval, while the API loop remains disabled. Existing runtime credentials and environment settings were preserved.

Both environments accepted a two-item grouped HTML/text email through the SES simulator. Both database audits reported zero pre-cutover deliveries eligible/sent and zero duplicate accepted delivery keys. The SES SDK total-attempt setting remains one. Exact served JavaScript and CSS hashes matched the release images. No real-user email was sent by the simulator checks.

The grouped preview is `docs/qa/evidence/shipping/grouped-ready-to-ship-preview.html`. Structured rollout, simulator/audit and asset evidence is in the adjacent `email-group-*` evidence files. The guide publication uses an API-only documentation image over this verified runtime; workers remain unchanged.

Final guide rollout: staging API 34 / production API 214, both stable with health 200 and protected routes 401. Workers remain staging 23 / production 80. Post-restart read-only audits again showed zero historical eligible/sent deliveries and zero duplicate accepted delivery keys; delivery counts remained unchanged. Local API health returned 200.
