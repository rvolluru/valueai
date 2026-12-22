# WEB-PROFILE-2026-12-21 — background refresh clears save failure

- Classification: Application
- Severity: Medium; priority P1
- Owner: Codex
- Status: Fixed locally; not deployed
- Environment: local web browser regression (Chromium and mobile WebKit)
- Found: December 21, 2026 while adding account save/retry coverage

## Reproduction and cause

Change an account field and the email preference, then save. Let profile details
save successfully and fail the email-preference PUT. If the delayed profile
hydration request completes afterward, the profile-change effect clears the
partial-save error. The screen shows only “Unsaved changes”, obscuring which
operation failed and what the user must retry.

The assembled browser trace confirmed profile PUT 200, email-preference PUT 503,
and a subsequent profile GET 200 before the failure text disappeared.

## Fix and verification

Retain a failed-save marker across background profile hydration. Reset it on the
next explicit save, cancel, or section change. Hydration/unsaved-state effects
cannot erase a save failure. Successful save notifications retain their existing
behavior.

The browser test deliberately holds the second profile GET, fails email saving,
then releases that GET and checks the error remains. It then retries, verifies
account/email persistence after reload, and restores the fixture through the same
save flow. Both Chromium and mobile WebKit pass this controlled race.

Acceptance: deploy the web change, then verify the error remains until the user
retries, cancels, or leaves the section. No production deployment was made here.

The same delayed background hydration could also overwrite unsaved account input.
Automatic hydration now preserves dirty drafts; explicit save/cancel reloads retain
their intended behavior. A second controlled browser test releases the delayed
GET while the user has unsaved input, verifies the draft remains, and verifies
Cancel restores server data. Both browser projects pass.
