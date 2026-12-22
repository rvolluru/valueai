# Deploying Jouft through GitHub

Implemented December 21, 2026. IAM OIDC roles and GitHub deployment environments
are configured. Use the validation-only run below to verify the complete GitHub
connection; its reports and job result are the verification record.
No application rollout is part of this setup task.

Use **Actions → Deploy Application → Run workflow** on `main`:

- Environment: `staging`, `production`, or `both`.
- `validate_only=false`: run required regressions, build the selected commit,
  migrate, deploy API and worker, and verify the target site's public pages.
- `validate_only=true`: run required regressions and verify GitHub/AWS access,
  current runtime bindings, billing/postage modes and frontend/backend Clerk
  consistency. It does not build/push images, run migrations, or update ECS.

CLI equivalent:

```sh
gh workflow run deploy-prod.yml --ref main -f environment=both -f validate_only=false
```

Merges continue to run tests only. Saying "deploy" should dispatch this workflow;
local AWS deployment scripts are implementation/recovery tools, not the normal path.
The same image contains the web frontend and API; the worker uses that image too.
This workflow does not publish Expo/APK/TestFlight builds or apply Terraform.

## Configuration and authentication

GitHub requests short-lived AWS credentials through OIDC. The two roles trust only
`rvolluru/valueai` jobs in their corresponding GitHub environment. Both GitHub
environments allow only the protected `main` branch. The environment variable
`AWS_DEPLOY_ROLE_ARN` selects the role. No new long-lived AWS keys are stored in GitHub.

Build the production frontend using the public Clerk key in `valueai/prod/runtime`
and staging using `valueai/staging/runtime`, both in `us-east-1`. These existing
JSON documents use the key name `JOUFT_PRODUCTION_CLERK_PUBLISHABLE_KEY`; preflight
checks the actual test/live mode and the API's current Clerk issuer rather than
assuming the name determines its mode. Feature build flags follow the existing API
settings. Workers do not serve frontend authentication or Stripe public-key setup;
preflight validates their server-side billing/postage bindings and preserves their
existing unused frontend fields.

Rollouts replace only container image references. Current environment variables,
models, secret references, task roles, commands and other task configuration stay
intact. Staging must retain test-mode Stripe/Shippo and its own runtime secret;
production must retain live mode. Shared staging AI references remain unchanged.
The workflow never writes old GitHub tfvars or API-key secrets into the runtime.

## Gates, migrations, rollback and evidence

The required application regression and privacy workflows complete before the
AWS deployment job. Builds use a unique run/attempt/commit image tag and a source
revision label. A job-level lock prevents overlapping deployments per environment.
Migrations run from the new image using the existing service's network and secret
bindings, before either service changes. Failed migration blocks rollout.

The runtime helper restores prior task definitions when service rollout, health,
authentication or app-shell checks fail. A failed deployed browser smoke also
restores the prior API and worker definitions, provided no newer deployment has
changed those services. The workflow remains failed after rollback. Additive
migrations are not reversed. Review failures instead of repeatedly purchasing labels
or charging users as a deployment test.

Each run uploads sanitized preflight/rollout reports and browser failure artifacts,
and records the source SHA and result in its job summary. Configuration evidence:
[setup](evidence/github-deployment/setup.json).

Bootstrap/reconcile the dedicated roles and environment variables with an existing
authorized operator session, if needed:

```sh
AWS_PROFILE=your-profile python scripts/configure_github_deployment.py \
  --apply --report /tmp/jouft-github-deployment-setup.json
```

The bootstrap refuses unmanaged roles and unexpected existing environment branch
policies. It does not change application services or secret values.
