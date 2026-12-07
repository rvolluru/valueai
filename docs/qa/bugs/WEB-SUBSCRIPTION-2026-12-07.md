# Subscription activation failure feedback

Status: implemented locally; not deployed. December 7, 2026.

The previous invalid `payments` section navigation was already removed. This fix
separates subscription-activation failures from generic payment-loading errors so
background refreshes cannot clear activation feedback. The error panel appears
beside Payment Methods, receives keyboard focus, scrolls into view and describes
how to retry. The payment selector references that error for assistive technology.
A missing-card attempt uses the same location; a new activation attempt clears the
previous error. Failures retain the selected plan, billing cycle and payment method.
No invitation, consent, pricing, payment API or subscription-authorization rule changes.

Validation:

- Four regression tests: declined request, inactive payment response, missing card
  and cancelled confirmation. Failure paths do not apply subscription changes.
- Full web-workspace checks with mock APIs at 390px/1280px: decline a Pro annual
  request using a non-default card; remain in Subscription and preserve all three
  selections, send the intended payload, display/focus the inline error.
- Screenshots: `output/qa/subscription-failure/error-390.png` and
  `output/qa/subscription-failure/error-1280.png`.
- Web build passed. No real card data, payment, subscription or account was changed.
