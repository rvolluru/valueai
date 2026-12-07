# Web trade details — December 6, 2026

Status: deployed and verified in staging and production. Application source: `efcee3d`.

Every web Trades card now provides View trade details, including delivered and
closed exchanges. The dedicated authenticated page refreshes the targeted trade,
shows both items using the selected exchange listing, participant names, dates,
acceptance status, message, reference and shipping progress. Existing listing-detail
and label-download controls remain available. Failed refreshes show Retry without
old trade data; shipping-only failures have separate feedback.

This is an API-service image rollout containing only rebuilt web static assets over
each environment's current API image. Backend code, database schema and migrations,
worker definitions, runtime environment variables and Secrets Manager references
are unchanged. Each frontend's existing Clerk public key was verified before build.
No mobile binary was released, and verification sent no user notifications or
purchased shipping labels.

Validation: four regression tests and isolated full-workspace browser checks at
390px/1280px passed, including navigation, authoritative item selection, fresh data,
error/retry, direct-page reload, Back and horizontal overflow. Web builds passed.

Staging API 39 and production API 218 reached ECS steady state. Health returned 200,
protected exact-trade reads required authentication (401), and the served JavaScript
and CSS matched the corresponding built image byte for byte. Workers retained their
previous task definitions. Rollout records and SHA-256 hashes are in
`docs/releases/evidence/web-trade-details/`.
