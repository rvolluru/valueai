# Deploy Jouft on AWS

## Architecture

- API + inference: ECS Fargate (CPU)
- Storage: S3 (uploads + debug artifacts)
- DB: RDS PostgreSQL
- LB: ALB with HTTPS
- Auth: Clerk JWT authentication and server-verified admin authorization

No AWS Textract/Rekognition or vector DB is used.

Cost-focused default in this repo:

- ECS service runs in public subnets with public IPs (behind ALB)
- RDS remains in private subnets
- NAT Gateway is omitted to reduce monthly cost

Tradeoff:

- Lower cost for MVP/demo environments
- Less strict network posture than private-subnet ECS + NAT/VPC endpoints

## Local-first run

1. Install deps:

```bash
python3 -m pip install -e '.[dev]'
```

2. Start local API (SQLite + local disk storage):

```bash
cp .env.example .env
make run
```

3. Optional Docker Compose (Postgres + MinIO + API):

```bash
docker compose up --build
```

4. Test:

```bash
make test
```

## Infrastructure provisioning (separate from application releases)

1. Create an AWS credentials profile with permissions for VPC, ECS, ALB, IAM, S3, RDS, CloudWatch Logs in the target account.
2. Copy and edit vars:

```bash
cd infra/terraform
cp terraform.tfvars.example terraform.tfvars
```

Set one of these in `terraform.tfvars`:

- `aws_profile = "your-target-profile"` if your local AWS CLI profile already points to the target account.
- `aws_assume_role_arn = "arn:aws:iam::<target-account-id>:role/<role-name>"` if you need Terraform to assume a role into the target account.

Verify account before apply:

```bash
AWS_PROFILE=your-target-profile aws sts get-caller-identity
```

3. Apply:

```bash
terraform init
terraform apply
```

4. After infrastructure exists, release application images through the protected GitHub workflow below.
5. Do not apply old Terraform variables to an existing service as part of an ordinary application release.

## Application releases through GitHub Actions

Use **Actions → Deploy Application → Run workflow** on protected `main`.
Select `staging`, `production`, or `both`. Merges run tests only; deployments
require an explicit dispatch. Use `validate_only=true` to verify setup without
building an image, running migrations, or changing application services.

The workflow requires regression/privacy checks, authenticates with environment-scoped
AWS OIDC roles, reads public frontend build configuration from the target AWS
Secrets Manager runtime secret in `us-east-1`, builds/pushes the selected source
commit, migrates before service updates, and rolls out API and worker while
preserving existing settings and secret bindings. Failed deployment checks roll
back task definitions. Application releases do not apply Terraform.

The GitHub environments `staging` and `production` contain the non-secret variable
`AWS_DEPLOY_ROLE_ARN` and allow only `main`. Normal application releases no longer
consume GitHub-stored AWS access keys, public Clerk keys, API keys or tfvars.
Runtime secret values remain in AWS Secrets Manager.

See [GitHub deployment instructions](qa/GITHUB_DEPLOYMENT.md) for commands,
OIDC bootstrap, validation, rollback and run evidence. Direct local AWS rollouts
are reserved for explicitly requested recovery/administrative work.
