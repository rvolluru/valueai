# GitHub regression gates

The `Application regression` workflow runs on every pull request and push to
`main`, without path filters. It tests the committed source on Python 3.11 and
3.14, runs shared/web/mobile JavaScript tests, builds the web app, and verifies
both generated documentation editions. The expanded workflow also requires built-app
Chromium/mobile WebKit journeys, PostgreSQL 16 recovery and concurrency tests,
native component tests, and item-value privacy tests. Reports are uploaded even on failure.

The stable `Regression gate` check fails if any prerequisite fails, is cancelled,
or is skipped. Production deployment calls this same workflow before AWS access
or image publication. Deployment remains manual; merging does not deploy.

Physical-device and external-provider acceptance are separate release checks.
New tests under `tests` are automatically included except Device Farm,
PostgreSQL, and provider acceptance suites. PostgreSQL runs in its dedicated
disposable CI service; provider and physical-device acceptance require controlled
external environments.
Uncommitted local tests do not run on GitHub until published with their source.

Normal application deployments now use the protected GitHub workflow; see
[GitHub deployment](GITHUB_DEPLOYMENT.md) for staging/production selection and validation.
