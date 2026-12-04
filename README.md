# ValueAI MVP

Production-leaning AWS cloud MVP for fashion item analysis from user-uploaded images:

- Brand prediction (OCR-first, logo classifier fallback)
- Condition grading + issue tags
- Valuation estimate (market comps + condition adjustment; stub comps provider included)
- Categories: `clothes`, `shoes`, `handbag`

## Repo layout

For remaining public-launch and scale-readiness work, see the
[production to-do list](docs/PRODUCTION_TODO.md) and its editable
[CSV tracker](docs/PRODUCTION_READINESS_TODO.csv). The tracker distinguishes
confirmed gaps from verification and retest tasks; proposed launch gates need
release-owner approval.

For the complete listing workflow, model handoffs, reuse decisions, pricing,
mannequin generation and owner review, see [Listing analysis process](docs/LISTING_ANALYSIS_PROCESS.md).
The [HTML reader edition](docs/listing-analysis-guide.html) can be downloaded and
opened in any browser, shared as a single file, or printed/saved as PDF. Regenerate
it from the Markdown with `python3 scripts/build_analysis_guide.py`.

- `apps/api` FastAPI service (`/v1/analyze`, `/v1/health`, `/v1/version`)
- `packages/brand` OCR/fuzzy brand pipeline + fusion thresholds
- `packages/condition` cropper + category/condition model interfaces/stubs
- `infra/terraform` ECS Fargate + ALB + S3 + RDS + IAM (minimal)
- `scripts` training stubs and dataset validators
- `docs` API, labeling guide, AWS deployment notes

## Local run

```bash
python3 -m pip install -e '.[dev]'
cp .env.example .env
make run
```

`make run` and the background dev launcher apply pending versioned database migrations
before starting the server. To run them separately, use `make migrate`; use
`make schema-check` for a read-only readiness check. API requests and background jobs
never create or alter tables. See [database migrations](docs/DATABASE_MIGRATIONS.md).

For background dev server with hot reload (no manual restart per code change):

```bash
make backend-dev-start
make backend-dev-logs
```

Useful controls:

```bash
make backend-dev-status
make backend-dev-restart
make backend-dev-stop
```

Then open the built-in UI at:

- `http://127.0.0.1:8000/`

## Local test

```bash
make test
```

## Train YOLO Logo Model (Logos in the Wild v2)

```bash
python3 -m pip install -e '.[ml]'
make train-logo-yolo-litw
```

This downloads `LogosInTheWild-v2.zip`, prepares YOLO labels under
`data/logo_yolo_litw`, and trains a YOLO model.

After training, set in `.env`:

```bash
BRAND_LOGO_MODEL_TYPE=yolo
BRAND_ENABLE_LOGO_CLASSIFIER=true
BRAND_FORCE_LOGO_CLASSIFIER=true
BRAND_LOGO_YOLO_WEIGHTS_PATH=<path-to-best.pt>
```

## Docker Compose (API + Postgres + MinIO)

```bash
docker compose up --build
```
