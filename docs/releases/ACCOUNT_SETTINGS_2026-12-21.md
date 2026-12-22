# Account settings release — December 21, 2026

Web and server deployed and verified in production and staging. Native mobile binaries were not rebuilt in this release.

- Account email updates are an ON/OFF setting labeled “Receive email updates”, below account details. Changes are submitted by Save Account; Cancel discards the draft preference.
- Removed the email-updates heading and explanatory paragraphs.
- Payments contains separate Payment Methods and Transactions tabs.
- Saved cards and transaction loading errors have retry guidance and do not appear as successful empty results.

Validation: six API item-value privacy tests, 122 client privacy/regression tests, six subscription/profile regressions, synchronized analysis guide, environment-specific container builds, successful migration tasks, stable ECS services, health 200 and protected-route 401 checks. Live web assets verified for the new label, Save Account, Payments tabs, and removal of old autosave copy.

Existing runtime environment variables and secret references were preserved. No payment, postage purchase, or test email was initiated for verification.

Production: API revision 229, worker revision 90 (two tasks each). Staging: API revision 46, worker revision 33 (one task each). Source includes previously deployed uncommitted work; this release did not create a Git commit.

See [deployment evidence](evidence/account-settings-2026-12-21.json).
