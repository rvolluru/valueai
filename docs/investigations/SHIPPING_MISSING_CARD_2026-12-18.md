# Production shipping purchase: missing saved card

Investigated December 18, 2026. Local error-classification fix implemented, not deployed.

The failed purchase for offer `a4fb2c22-c7c2-4832-92e0-fc0112a191ac` stopped during Stripe authorization. Its durable record had no payment intent and no provider-start marker. Read-only checks against production Stripe returned a valid live customer, but `resource_missing` for the selected saved PaymentMethod. Listing all of that customer's payment intents returned no intent associated with this purchase and no further pages. Shippo was never invoked by this attempt.

The old code classified every Stripe invalid-request response as uncertain, hiding an actionable stale-card error behind the duplicate-purchase safeguard.

The local fix treats only HTTP 400/404 `invalid_request_error` / `resource_missing` for `customer` or `payment_method`, without an embedded intent, during new PaymentIntent creation as a definite pre-postage rejection. Users must add a valid card. Lookup/capture failures and timeouts retain fail-closed reconciliation behavior. No raw Stripe errors or item valuations are exposed.

Validation: 53 shipping-payment and purchase-flow tests passed, including new missing-resource cases and lookup/capture safeguards. Production recovery archives the rejected purchase rather than discarding its audit history; it does not buy postage, authorize/capture payment, or modify the saved card.
