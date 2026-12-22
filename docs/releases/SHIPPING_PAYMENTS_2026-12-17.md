# Shipping payments and transaction history — December 17, 2026

Deployed and verified: staging and production web, API and analysis workers. Native source changes remain local; no APK, IPA or store submission was made.

Included: carrier-based customer shipping pricing (minimum rule and whole-dollar rounding), selected-card authorization/capture and recovery, removed former parcel caps, fresh-quote recovery, progress-to-success label dialog, Profile card transaction history, captured-payment receipt emails, trade acceptance notification fix and pending listing/profile/trade UI and sizing changes.

Both environments preserve previous ECS environment values and secret references. The only production secret value changed during rollout was STRIPE_WEBHOOK_SECRET for a newly registered Stripe webhook at https://jouft.com/v1/stripe/webhook. It subscribes to captured/succeeded charges and the existing subscription, invoice, dispute and checkout event types. A signed unpaid zero-amount event returned 200 with receipt_queued=false; no live charge or customer email was created for verification. Actual end-to-end receipt delivery after a real payment was not tested.

Staging ECS has no Stripe credentials attached. Its runtime secret currently contains the same live Stripe key as production; these values were preserved, not enabled in staging. Staging payment/receipt activation requires dedicated test credentials and a matching test webhook. Shippo and Clerk settings were preserved.

The initial rollout rolled back after workers imported the installed package and could not locate the shared Clerk identity-map JSON. The corrected Docker image sets PYTHONPATH=/app/apps/api, so API and workers resolve the same source tree. Both images passed packaged-worker import checks before the successful retry.

Validation: 151 targeted API tests, 21 shared-client tests, production web build, mobile source compilation, additive migrations, healthy/stable ECS API and worker services, protected transaction endpoint returning 401 unauthenticated, updated web bundle content and preserved runtime references. No full native release or live payment QA was performed.

Local simulator: the production app had been launched with a cached test-instance session. Opened the installed com.jouft.app.dev development client on local Metro/API; Marketplace loaded without the Clerk signing-key error.

## Deployment references

- staging: `537595754494.dkr.ecr.us-east-1.amazonaws.com/valueai-staging-api:release-20261218033511`
  - `valueai-staging-api:41`
  - `valueai-staging-analysis-worker:28`
- prod: `537595754494.dkr.ecr.us-east-1.amazonaws.com/valueai-mvp-api:release-20261218033511`
  - `valueai-mvp-api:224`
  - `valueai-mvp-analysis-worker:85`

Source analysis-guide status was updated after rollout verification; the packaged guide in this image reflects the pre-rollout implementation status.
