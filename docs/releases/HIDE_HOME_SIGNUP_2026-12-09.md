# Hide public Create Account — December 9, 2026

Deployed and verified on production. Removed the Create Account tab from the web
Sign In dialog. Log In and Join waiting list remain available. This hides the UI
entry point; it does not disable account creation at Clerk or change OAuth policy.

The isolated release source is `8e923a0`, one line removed from the previously
verified production web source (`a318faa`). Pending shipping payments, label UI,
size/reference and Gemini admin-review work was excluded. The deployment uses a
static web layer over the current production API image; API code, worker definition,
environment and secret references are unchanged. Staging and mobile are unchanged.

Production API task revision 219 reached steady state. Health and protected API
checks passed; served JS/CSS exactly match the release image. Live browser checks
at 390 and 1280 pixels verified the missing Create Account button and retained
Log In and waiting-list controls. No credentials or registration forms were submitted.

Evidence: [production verification](evidence/hide-home-signup/prod-2026-12-09.json).
