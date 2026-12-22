# DF-003 — Staging transaction providers are not configured

- Status: Configuration fixed December 21, 2026; transaction workflows ready for retest.
- Classification: Test data/configuration.
- Severity: High for transaction-suite coverage; repair priority: P1.
- Owner: Unassigned (credential/configuration owner needed).
- Verified: November 7, 2026, read-only inspection.
- Environment: Staging API task definition `valueai-staging-api:22`.
- Affected cases: QA-042, QA-044–QA-049 and transaction-dependent workflows.

## Observed

The staging ECS API container has no explicit Stripe/Shippo environment or secret
injections. A one-off task using that same task definition loaded application
settings and reported:

- `stripe_secret_key`: missing.
- `stripe_publishable_key`: missing.
- `shippo_api_key`: missing.
- Shippo flat-rate quoting enabled; that does not supply a Shippo token or enable label purchase.

[Sanitized evidence](../evidence/configuration/staging-payment-shipping.json).
No keys were printed, credentials changed, labels purchased or payments initiated.

## Expected / next action

Supply dedicated Stripe test-mode secret/publishable keys and a Shippo test token
through the approved staging configuration mechanism. Confirm webhook/test plan
configuration where relevant, deploy the scoped staging configuration, then verify
actual runtime test modes before enabling controlled transaction recipes.

Credential storage location alone does not determine provider mode. Missing
credentials are not sandbox credentials. Do not copy production/live transaction
keys into staging to unblock this suite. Production configuration was not changed.

## Retest acceptance

1. Runtime keys identify Stripe test mode and Shippo test mode without exposing values.
2. Read-only provider probes authenticate successfully in test mode.
3. Controlled payment setup and shipping quote/label cases pass using test data.
4. Record configuration revision, device run IDs and sandbox evidence; only then enable the transaction gate.

Related suite prerequisite: second account `rajesh_mid@yahoo.co.in` selected by user;
its password must be supplied through Secrets Manager. Real-email verification, if
requested by Clerk, needs a supported flow; the reserved test OTP is not valid for
this address. No password or account security settings were changed.


November 9 recheck: the running staging API remains revision 22 with Stripe secret,
publishable key and Shippo token missing. Local test-mode provider credentials
were found and authenticated successfully (Stripe balance `livemode=false`, Shippo
HTTP 200 with a test-prefixed token), but they have not been injected into staging.
No live or production credentials were substituted. Dedicated account B credentials
and observer authentication are separate missing test prerequisites. This report
remains Blocked; local provider-key validity does not mean staging is configured.

## December 21, 2026 coverage-work prerequisite check

The `valueai/staging/runtime` secret in **us-east-1** currently contains live-mode
Stripe secret/publishable keys and a test-mode Shippo key. This check inspected
credential modes only; it does not assert which fields are currently bound to ECS.
No credentials were changed and no Stripe payment was attempted. The separate
real Shippo test-mode quote acceptance passed without purchasing postage.

Stripe sandbox and the full native transaction journeys remain Blocked until a
dedicated test-mode Stripe secret is identified/configured. The user was asked for
its AWS secret name and region, not for credentials in chat. Missing/live keys
fail the explicit provider acceptance preflight and are never treated as Pass.

After the user's first key update, verification found the publishable key is
test-mode but `STRIPE_SECRET_KEY` is still live-mode. Staging ECS also has no
Stripe secret/publishable/webhook bindings in its current task definition. The
provider tests refused the live server key before sending any Stripe request.
The matching test server key and staging bindings are still needed.

## Configuration fixed and provider transport verified — December 21, 2026

Both Stripe keys now use test mode, and the staging test webhook is enabled.
API task definition 47 and worker 34 bind all three staging Stripe fields, retain
their existing application image digests, and have reached steady state. Every
non-Stripe task setting was compared with the prior definitions and preserved.
Five real provider checks pass, including actual Stripe HTTPS webhook delivery to
staging and refund cleanup. An invalid webhook signature is rejected. No real
funds moved and no production service was changed.

The configuration blocker is resolved. QA-042, QA-044–QA-049 still require their
current-build native/two-account acceptance runs; provider transport success is
not a blanket pass for those workflows. See
[verification evidence](../evidence/regression/2026-12-21/staging-stripe-runtime.json) and
[webhook delivery](../evidence/regression/2026-12-21/stripe-webhook-delivery.json).
