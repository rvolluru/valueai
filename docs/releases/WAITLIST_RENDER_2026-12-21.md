# Public waiting-list rendering hotfix — December 21, 2026

Historical first hotfix. The removal of the range question was superseded by the
[restoration release](WAITLIST_RANGES_2026-12-21.md), which preserves the question
and allows only its exact static choices through privacy filtering.

Production web/API/worker deployed and verified. API revision 230 and worker
revision 91 each have two tasks and completed ECS deployments. Existing runtime
environment values and secret references were preserved. Staging was not changed.

The public options response intentionally excludes item-value ranges under the
non-admin privacy policy. The frontend still tried to render that missing required
value dropdown, causing the page to crash. The fix removes the obsolete public
question, makes legacy `typical_value` optional/nullable in submissions, and
validates required public options before render so future contract failures show
retry guidance. Historical submitted ranges remain available to admins. The
privacy middleware was not bypassed or weakened.

This is a focused image based on the preceding production release, with only the
access-request API module and rebuilt web assets patched. The local recommendation
MVP and its API/model settings are excluded; packaged and live asset checks verify
that exclusion. No new native build was made.

Verification: 26 access-request API tests, three frontend option-contract tests,
full privacy guard (59 API tests and 122 shared-client tests plus the three
frontend cases), web build, migration/health/auth checks, packaged source hashes,
live OpenAPI/options/bundle checks, and anonymous Chrome browser rendering. The
full public form and submit button render without the old value question.

No production waitlist request, admin email, payment or postage was issued during
verification. Real email/CSV operational acceptance remains in the readiness
tracker. The rendering defect is closed; this is not whole-application acceptance.

See [deployment evidence](evidence/waitlist-render-2026-12-21.json),
[public form screenshot](../qa/evidence/waitlist/2026-12-21/production-form.png), and
[defect report](../qa/bugs/WEB-WAITLIST-2026-12-21.md).
