# WEB-WAITLIST-2026-12-21 — public waiting-list page crashes

- Classification: Application UI/API contract
- Severity: High
- Repair priority: P1
- Owner: Codex
- Status: Closed — production rendering verified December 21, 2026
- Environment: production web, `https://www.jouft.com/request-access`
- Reported: December 21, 2026

## Observed failure and cause

The public HTML responds 200 and references deployed JavaScript assets. The public
`/v1/access-request-options` response excludes `typical_values` under the mandatory
non-admin item-value privacy policy. AccessRequestPage still renders a required
Typical value dropdown and calls `.map` on that missing property, crashing the
form. This is a frontend/API contract regression, not a missing `/request-access`
server route.

## Focused fix

- Remove the obsolete public item-value question and its draft field.
- Stop publishing item-value options. Keep historical submitted ranges private to
  admins and accept optional legacy `typical_value` submissions for compatibility.
- Accept new submissions that omit that field. No stored historical records are
  removed or rewritten.
- Validate the remaining public options before rendering. Malformed/incomplete
  responses show a retry error instead of reaching a failing form render.
- Extend the permanent privacy release guard with public waitlist API and client
  contract regressions. Do not exempt the endpoint from privacy filtering.

## Validation and acceptance

- 26 access-request API tests pass, including no-value-field submission under the
  actual privacy middleware, admin-only access, legacy compatibility and stored
  data checks. Admin email sends are mocked.
- Three frontend option-contract tests pass for privacy-safe options, ignored
  legacy fields and visible failure for incomplete responses.
- Full privacy guard and web production build pass.
- Isolated production image is based on the preceding production image; it patches
  the access-request module and rebuilds the web bundle without the unrelated
  local Style Recommendations MVP. Packaged checks confirm the MVP is excluded.
- Production anonymous Chrome rendering passed. API revision 230 and worker 91
  reached completed ECS steady state. Live options and OpenAPI confirm the
  removed public field and optional legacy submission contract.
- See [release verification](../../releases/WAITLIST_RENDER_2026-12-21.md) and
  [production screenshot](../evidence/waitlist/2026-12-21/production-form.png).

Rendering acceptance: anonymous visitors can load the page, see all required
inputs and the submit button, including the restored self-reported range question,
without exposing actual listing valuations or causing fatal render errors. Local tests cover submission without the removed field. A live
production request/admin-email delivery is not issued during verification; email
acceptance remains COMMS-01/ADMIN-04.

No native build, staging deployment, live payment/postage or production waitlist
submission is part of this hotfix.


## Follow-up: restore the intended signup question

The first hotfix removed the question while correcting the render crash. The user
clarified that self-reported preference ranges are different from private listing
valuations. The follow-up restores the required public dropdown and static options.
The API remains optional/nullable for compatibility with the briefly released
question-free client and historical records.

The privacy allowance is limited to successful GET `/v1/access-request-options`
responses whose root choices exactly match the shared static constant. All other
fields, nested listings, other routes/methods and noncanonical ranges continue
through full redaction. Tests cover these boundaries and retained admin access.
Production follow-up verified: API 231 / worker 92 stable. Anonymous browser
rendering confirms the required question and all five choices. See
[restoration release](../../releases/WAITLIST_RANGES_2026-12-21.md).

## Regression audit follow-up: staging remains open

December 21, 2026: the new deployed browser smoke passes production, but fails
staging because it crashes with `Cannot read properties of undefined (reading 'map')` at
`https://staging.jouft.com/request-access`. Other public staging pages pass. This
is deployed contract/version drift; the fix is present locally and production was
already verified. No staging deployment was made during the coverage work.

- Staging status: Open, ready for deployment/retest.
- Owner: Codex; priority P1; classification Application/version drift.
- Reproduction: `PLAYWRIGHT_BASE_URL=https://staging.jouft.com npm --prefix apps/web run test:smoke`.
- Observed: 5 passed / 1 failed; the page becomes blank after loading options. The trace records the undefined `.map` exception; the typical-value field cannot be found.
- Expected: required field with a placeholder and five canonical choices, while
  actual listing values remain hidden from non-admins.
- [Public-page screenshot](../evidence/regression/2026-12-21/staging-waitlist-crash.png).
- Acceptance: deploy the matching frontend/API contract to staging and rerun the
  unchanged deployed smoke suite. Preserve production's passing result separately.
