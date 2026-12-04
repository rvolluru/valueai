# Staging Shippo test configuration — December 1, 2026

The user-provided Shippo test key was saved as `SHIPPO_API_KEY` in AWS Secrets
Manager `valueai/staging/runtime` in `us-east-1`. The value is intentionally not
recorded in this repository or report. Other secret fields were retained.

Staging API revision 25 and worker revision 16 now bind that key through ECS
Secrets Manager injection. Their application images and other runtime fields
were retained. The staging execution role received the narrowly scoped inline
policy `JouftStagingRuntimeSecretRead`, allowing `secretsmanager:GetSecretValue`
only on the staging runtime secret. Initial permission simulation returned
implicit deny; after the policy change it returned allowed. Record this binding
and policy in future infrastructure reconciliation; do not overwrite staging
with production shipping credentials.

The supplied key has the Shippo test prefix. A read-only carrier-account request
authenticated successfully with HTTP 200. No labels, refunds or charges were
created for verification. Production services and secrets were not modified.

Rollout status: API revision 25 and worker revision 16 both reached ECS steady
state. Staging health returned HTTP 200.

This resolves the missing Shippo binding noted in the older DF-003 report, but
does not certify Stripe sandbox configuration or the full transactional QA suite.
ENV-01 remains Verify until those remaining checks pass.
