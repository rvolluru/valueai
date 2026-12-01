# December 1, 2026 — Production and staging shipping release

Commit: `67d0f307d4fed3bb3d250c5ec493ff6173f40f5d`.
Production workflow: https://github.com/rvolluru/valueai/actions/runs/46723180947 — succeeded.
Staging: separate ARM64 build and ECS rollout using its existing Clerk publishable key and runtime configuration.

| Environment | API revision | Worker revision | Result |
| --- | --- | --- | --- |
| Production | 207 | 75 | Stable, health 200 |
| Staging | 24 | 15 | Stable, health 200 |

The release enforces contiguous-US address saves, adds confirmed replacement of unused labels at least 30 days old with durable purchase/refund history, shows a styled five-business-day shipping reminder, prevents alerts when old labels load, and hides the Trade Inbox Report Trade Issue button. Staging also receives the previous production shipping changes. Production applies migration 0018; staging applies 0016–0018 before rollout.

Environment values and AWS secret references were compared with the predeployment baseline and are unchanged for all four services. Native source is committed but requires separate mobile builds; this deploy updates web/backend only.

Validation: 185 backend tests and 7 shared/web shipping action tests passed; web build and native Babel compilation passed. Both live bundles contain the expected new UI and omit the old report button handler. Health returns 200; unauthenticated shipping admin endpoints return 401. No live postage, refunds or customer payment operations were executed for verification. Authenticated manual UI acceptance remains pending.

The shipping deadline counts Monday–Friday, not holidays. Legacy labels lacking purchase records require support. Refresh buys new postage only after explicit confirmation and an accepted old-label refund request; the refund is not guaranteed. Separate customer shipping-fee collection remains unimplemented.
