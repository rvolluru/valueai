# syntax=docker/dockerfile:1.7

FROM --platform=$BUILDPLATFORM node:22-alpine AS web-build

WORKDIR /web
COPY apps/web/package.json apps/web/package-lock.json* ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund --loglevel=info
COPY apps/web ./
COPY packages /packages
ARG VITE_CLERK_PUBLISHABLE_KEY=""
ARG VITE_API_BASE_URL=""
ARG VITE_LISTING_AGENT_ENABLED="false"
ARG VITE_ASSISTANT_CONVERSATIONS_ENABLED="false"
ENV VITE_CLERK_PUBLISHABLE_KEY=${VITE_CLERK_PUBLISHABLE_KEY}
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_LISTING_AGENT_ENABLED=${VITE_LISTING_AGENT_ENABLED}
ENV VITE_ASSISTANT_CONVERSATIONS_ENABLED=${VITE_ASSISTANT_CONVERSATIONS_ENABLED}
RUN test -n "$VITE_CLERK_PUBLISHABLE_KEY"
RUN printf 'VITE_CLERK_PUBLISHABLE_KEY=%s\n' "$VITE_CLERK_PUBLISHABLE_KEY" > .env.production.local
RUN if [ -n "$VITE_API_BASE_URL" ]; then printf 'VITE_API_BASE_URL=%s\n' "$VITE_API_BASE_URL" >> .env.production.local; fi
RUN npm run build

FROM python:3.11-slim AS py-deps

WORKDIR /deps
COPY apps/api/requirements.base.txt ./requirements.base.txt
RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.base.txt

FROM python:3.11-slim

WORKDIR /app
# API and workers must resolve the same source tree and shared repository assets.
ENV PYTHONPATH=/app/apps/api
COPY --from=py-deps /usr/local /usr/local
COPY pyproject.toml README.md ./
COPY apps/api ./apps/api
COPY packages ./packages
COPY docs/listing-analysis-guide.html ./docs/listing-analysis-guide.html
COPY docs/index.html docs/system-architecture-guide.html ./docs/
COPY --from=web-build /web/dist ./apps/api/app/static

RUN --mount=type=cache,target=/root/.cache/pip pip install --no-deps .

EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app.main:app", "--app-dir", "apps/api", "--host", "0.0.0.0", "--port", "8000"]
