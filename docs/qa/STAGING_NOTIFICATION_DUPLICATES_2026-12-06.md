# Cross-environment notification duplicates — December 6, 2026

Status: deployed and verified in staging and production. Source: `d966225`.

## Confirmed incident

The reported “3 shipments ready to ship” email was sent by production at **12:41:36 PM America/New_York**, then by staging at **12:50:44 PM** (9 minutes 8 seconds later). Both successful groups had exactly the same three shipment/tracking identities, owner and recipient address. Each environment recorded one provider attempt, not a retry. The members were third shipping-reminder events.

Staging contained copied production trades, user contacts and device tokens. Its enabled background worker independently generated the same business reminder and sent to the copied real address. The prior audit checked uniqueness inside each database; it missed this cross-environment duplication. Zero duplicate event keys did not prove that a customer would receive only one business alert.

## Implemented isolation

- All application SES/SMTP send paths route staging recipients through one policy, including grouped/legacy shipping, billing, listing publication, support replies, match digests and access-request admin mail.
- `STAGING_NOTIFICATION_EMAIL` defaults to `success@simulator.amazonses.com`. An explicit QA inbox can be configured. Empty/invalid configuration suppresses delivery; it never falls back to the original customer.
- Staging pushes cannot use copied device tokens unless their owner is explicitly listed in `STAGING_PUSH_ALLOWED_SUBJECTS`. The default list is empty. Allowed pushes are labeled `[STAGING]`; live staging push health probes are disabled.
- Grouped shipping and raw digest/admin email subjects are labeled `[STAGING]`. Production and local email/push routing are unchanged.
- Shipping tracking remains enabled on the workers at a 900-second interval. Histories, cutover, existing claims and unknown-send holds remain intact. Changing the allowlist or QA inbox does not replay already settled deliveries.
- Shipping delivery and batch logs now include the environment so future investigations can distinguish separate emitters.

## Validation

Twenty-one policy tests cover default/explicit/invalid sandbox routing, all sender families, SES and SMTP envelopes, raw MIME recipients, blocked cloned-token access, allowed QA pushes and disabled staging health pushes. The full backend suite passed: **1,077 tests**. Both staging API and worker credential canaries verified the actual SES envelope was the success simulator before network I/O, received SES acceptance and blocked copied-device pushes. No customer was contacted by these probes.

The deployed staging canary must verify the SES envelope is the simulator **before** the SDK contacts the provider. It uses a reserved nonexistent recipient as input, never a customer address. Production probes verify pass-through policy without sending any messages. Private account identifiers, addresses and tracking numbers are omitted from this report.


## Completed deployment verification

Staging runtime API 37 / worker 26 completed, followed by the documentation-only API 38 guide layer; worker 26 is unchanged by that layer. Production API 217 / worker 83 use the same verified application code with the current guide. All services reached ECS steady state, health returned 200, and protected routes returned 401. Tracking remains enabled only on the workers with a 900-second interval; runtime credentials and other environment settings were preserved.

Independent canaries using both API and worker credentials confirmed staging's actual outbound SES envelope was the success simulator before network I/O, and SES accepted the simulator messages. Copied-device pushes were blocked. Production API and worker probes captured the real sender's envelope without contacting SES and verified its customer recipient and unprefixed production subject were unchanged. No customer was contacted by these checks.

Both environments' ledger audits found zero pre-cutover events eligible/sent and zero duplicate accepted keys. These checks are retained as within-environment safeguards; the cross-environment isolation policy and envelope checks address the reported cause directly. No old events were reset, no business notification history was erased, and no customer reminders were manually resent.

Sanitized incident, role-specific probe, rollout and guide evidence is under `docs/qa/evidence/shipping/staging-isolation-*`. The incident evidence records the matching recipients and shipment identities as booleans; private contacts, account identifiers and tracking numbers are omitted.
