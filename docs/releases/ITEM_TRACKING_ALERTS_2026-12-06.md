# Item and username in shipping alerts — December 6, 2026

Status: deployed and verified in staging and production. Source: `731de34`.

New shipping tracking alerts use the outbound listing title and its sender's public username. Example: **Prada Broccato Top Handle Bag from @pradalover is delivered.** In-transit, out-for-delivery, return and delivery-issue messages use corresponding grammar. Push and in-app history share the same frozen notification body. The status title and trade navigation remain unchanged. No native build is needed for this server-generated copy.

The shipment's `from_listing_id` supplies the item; `from_subject` supplies the username, so both participants see the correct sender for each leg. Missing values fall back to “An item” and “the sender”; shipping legal names, emails and internal account IDs are not used. Whitespace is normalized and very long titles are shortened. These reads occur within the existing shipment transition transaction.

Event identity, batching, expiry, retry and dispatch claims are unchanged. Existing history and already-delivered pushes are not rewritten or resent. Email formatting and listing analysis behavior are unchanged.

Validation: 71 focused shipping tests passed, including both shipment directions, status grammar, missing data and long titles. An eight-connection PostgreSQL race produced one transition and two correctly named pushes with no replay. The full backend suite passed: 1,056 tests. Both deployed images passed the read-only copy and ledger checks.

Deployment: staging API 36 / worker 25; production API 216 / worker 82. Both services reached ECS steady state in both environments. Health returned 200 and protected routes returned 401. The read-only probes confirmed the item/username wording and zero pre-cutover deliveries eligible/sent or duplicate accepted delivery keys. They sent no real user pushes. Worker tracking remains at 900 seconds; existing credentials, grouping and runtime settings were preserved. Rollout/audit evidence is in `docs/qa/evidence/shipping/item-alert-*`.
