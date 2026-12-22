# Saved payment methods and subscription clarity — December 18, 2026

Server and web deployed and verified in production and staging on December 18,
2026. Android APKs are available; both iOS uploads completed (Apple processing and
installation required). Production card maintenance and webhook subscriptions are
enabled. Staging Stripe remains unconfigured; its credentials were not changed.

The release includes durable invalid-card flags, refreshed card details and
expiration reminders, independent saved-card/subscription actions, and customer-safe
failed-transaction explanations. Item valuations remain admin-only; actual card
charges, subscription prices, shipping fees and receipts remain visible to their
owners.

- Confirmed missing/detached cards become unavailable and lose default status.
  Card declines, including insufficient funds, do not permanently invalidate cards.
- Signed card webhooks retrieve current Stripe state to tolerate duplicates and
  out-of-order events. Subscription and shipping payments refresh old expiration
  details before blocking them.
- The analysis worker checks for maintenance work hourly, with durable daily card
  check timestamps. One account-service email is queued per card/expiry within 30
  days of expiration. Delivery uses the existing at-most-once ledger, and obsolete
  pending reminders are suppressed. This does not guarantee a future charge succeeds.
- Card saves/removals/default changes explicitly confirm their persistence and do
  not reset a pending plan choice. Existing Free plans have no redundant apply
  action. Paid subscription changes still require explicit confirmation.
- Failed transactions show reviewed reason/action messages from Stripe charge
  codes. Unknown or sensitive reasons get a neutral fallback. Raw provider/risk
  details are not exposed; existing failed charges do not require a backfill.

Validation before deployment: 139 API/payment/migration/notification/privacy tests
passed; 122 shared-client tests and web/iOS exports also passed. Verification uses mocks
or read-only requests; no test payment or postage purchase is issued.

Runtime credentials and settings are preserved independently for staging and
production. Staging previously had no Stripe credentials attached; this release
must not attach the live key from a secret or otherwise enable live staging charges.
Webhook subscriptions are extended only after the new handler is live, preserving
all existing receipt/payment events.

Application source includes previously deployed uncommitted changes. Release
artifacts must be identified by image digest/build ID and source hashes rather
than attributing this working tree to the older Git HEAD shown by build metadata.

## Native artifacts verified

All four builds finished. API origins, public Clerk instance, bundle identifiers,
versions and updated UI markers were verified from the downloaded artifacts.
Android signatures are valid and match the previous release. No Play Store
submission or public App Store release was made.

| Environment | Platform | Version / build | Artifact |
| --- | --- | --- | --- |
| production | ANDROID | 1.0.0 / 18 | [Download](https://expo.dev/artifacts/eas/jrj4RETEkIvFojUALYY2UpproJrdOe7zCx957iCeBl4.apk) |
| production | IOS | 1.0.0 / 9 | [Download](https://expo.dev/artifacts/eas/e_vkjaIr1PHBtocMdCB79qBnWgQvpaQ3S5oMjfjcjTc.ipa) |
| staging | ANDROID | 0.1.0 / 10 | [Download](https://expo.dev/artifacts/eas/_kvKzqZFcdL0KDGNoA8YW6lY4FUSfPVA8HYw3qIZLyA.apk) |
| staging | IOS | 0.1.0 / 75 | [Download](https://expo.dev/artifacts/eas/b9mSgxAsKmQoEKBUo8r9Z0x4jyMiI9xcxtvY80b9bSE.ipa) |

Both iOS binaries were successfully uploaded to the existing App Store Connect
apps: production `6826942359` (`com.jouft.app`), staging `6791465341`
(`com.jouft.app.dev`). Apple processing/tester availability is external and was not
independently confirmed. Users must install the updated native build; no OTA
update was configured.

## Verified runtime

| Environment | API task revision | Analysis worker revision | Health |
| --- | --- | --- | --- |
| Production | 228 | 89 | 200; services stable |
| Staging | 45 | 32 | 200; services stable |

Both rollouts applied/verified migration `0024_payment_method_availability`.
Environment values and secret references match the preceding task definitions.
Live web bundles contain the new subscription-state and failed-payment interfaces;
transaction and payment-method routes require authentication. Production's native
API origin also passed health/auth checks. Non-admin listing JSON and public share
privacy were verified live in both environments.

The existing production webhook now subscribes to attached, updated, automatically
updated and detached PaymentMethod events. Existing payment/receipt event
subscriptions were preserved. Read-only production diagnostics confirmed that the
daily maintenance check has executed. No verification payment, carrier transaction,
or synthetic receipt was created. The guard for non-card webhook events was tested
and included in the final image before enabling card event subscriptions.

The packaged image documentation predates final rollout confirmation; this
repository release record and its evidence JSON contain the verified status.
See [deployment evidence](evidence/payment-methods-2026-12-18.json).
