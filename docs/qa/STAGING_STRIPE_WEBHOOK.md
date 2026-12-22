# Staging Stripe webhook setup

Use the Stripe sandbox/test environment belonging to the same account as the
staging `sk_test_…` and `pk_test_…` keys. The Jouft handler is already implemented:

```text
https://staging.jouft.com/v1/stripe/webhook
```

In Stripe Workbench → Webhooks, create an event destination for **Your account**,
using **Snapshot** payloads and a **Webhook endpoint**. The existing handler reads
`data.object`; thin payloads are not its contract. See
[Stripe's setup documentation](https://docs.stripe.com/webhooks).

Select the events currently handled by Jouft:

```text
checkout.session.completed
checkout.session.expired
customer.subscription.created
customer.subscription.updated
customer.subscription.deleted
invoice.payment_succeeded
invoice.payment_failed
invoice.upcoming
charge.succeeded
charge.captured
charge.refunded
charge.dispute.created
charge.dispute.updated
charge.dispute.closed
payment_method.attached
payment_method.detached
payment_method.updated
payment_method.automatically_updated
payment_method.card_automatically_updated
```

Copy that destination's signing secret (`whsec_…`) into `STRIPE_WEBHOOK_SECRET`
in `valueai/staging/runtime`, **us-east-1**. Do not reuse a production destination's
secret or paste credentials into a ticket/chat. A signing secret's prefix does
not identify test/live mode; use the secret from the actual staging destination.

Keep the snapshot API version aligned with the payloads accepted by the handler.
In particular, current subscription invoice handling reads `invoice.subscription`;
validate invoice payload compatibility before adopting an API version that moves
those fields. Do not assume a successful generic test event verifies invoicing.

AWS secret storage alone does not configure the application. The current staging
ECS task must bind `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` and
`STRIPE_WEBHOOK_SECRET` to this staging secret and restart to load them. Verify
both API keys are test-mode before doing so; preserve other environment settings.

Acceptance requires a successfully signed test event, expected state/receipt
updates, and idempotent replay, not just HTTP reachability. Stripe provider-only
authorization/capture/refund tests do not replace this application-level check.

## Verified deployment status — December 21, 2026

Staging API 47 / worker 34 now load all three Stripe settings from the staging
runtime secret. Both keys are test-mode. A real Stripe test payment produced an
acknowledged HTTPS webhook delivery; the payment was refunded afterward.
The five provider acceptance checks pass. Staging application images and other
settings were preserved; production was not changed.
