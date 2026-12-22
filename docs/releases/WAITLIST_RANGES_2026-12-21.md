# Restore self-reported signup ranges — December 21, 2026

Production web/API and worker deployed and verified: API revision 231, worker 92,
two tasks each and completed ECS deployments. Existing environment variables and
secret references were preserved. Staging was not changed. The recommendation
MVP remains local and was explicitly excluded from this focused image.

The earlier render fix unnecessarily removed the Typical value of pieces you'd
trade question. This release restores that required public form input with its
five predefined self-reported ranges. Submitted responses remain stored for admin
review/export. The API retains optional/nullable compatibility for older clients
and historical records; no stored records were rewritten.

A shared immutable choice constant is used by the API and privacy middleware.
Only a successful GET of the exact `/v1/access-request-options` path can preserve
its root `typical_values`, and only when the response matches that full constant
exactly. All remaining fields and nested data are still redacted. Other paths,
methods and noncanonical ranges are not exempt. Actual listing valuations and
submitted preference records remain protected from non-admin disclosure. Verified
admins retain authorized access. Repository instructions clarify this distinction.

Validation: privacy guard passed 60 API tests, three frontend contract tests and
122 shared-client tests; web build passed. New regressions verify static choices,
continued redaction of nested/actual values, wrong paths and methods, noncanonical
choices, API-key/non-admin requests, and retained verified-admin access.

Packaged source hashes and web assets were verified. Live options return the
exact five choices. Anonymous Chrome rendering confirms the question is present,
required, and has all five options, without loading or render errors. No production
submission/admin email/payment/postage was issued for verification.

See [release evidence](evidence/waitlist-ranges-2026-12-21.json) and
[production screenshot](../qa/evidence/waitlist/2026-12-21/production-form-restored-ranges.png).
