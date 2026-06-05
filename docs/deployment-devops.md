# Deployment & DevOps

> **Local Docker is not used.** Developers run Node directly (`pnpm dev`) and point `DATABASE_URL` at either (a) a locally-installed PostgreSQL, or (b) a free cloud Postgres (Neon, Supabase, Railway, Aiven). Redis is **optional in Phases 0–2** (refresh tokens stored in DB). All Docker/CI/CD work happens in **GitHub Actions** (which provides Postgres/Redis as service containers) and on the production server.

## 0. Local Development (no Docker)

Prereqs: Node ≥ 20, pnpm ≥ 9, and one of:
- PostgreSQL 16 installed locally, **or**
- A free hosted Postgres (recommended: [Neon](https://neon.tech) — copy connection string into `DATABASE_URL`).

```powershell
pnpm install
copy .env.example .env            # then fill DATABASE_URL etc.
pnpm --filter @portals/api prisma:migrate
pnpm --filter @portals/api seed
pnpm dev                          # runs web + api concurrently
```

Web: http://localhost:3000  · API: http://localhost:4000/api/v1

## 1. Environments

| Env | Purpose | Branch | URL pattern |
|---|---|---|---|
| local | Developer machines | any | `http://localhost` |
| dev | Shared dev sandbox | `develop` | `dev.portals.allied.local` |
| staging | UAT mirror of prod | `release/*` | `staging.portals.allied.example` |
| prod | Production | `main` (tag `v*`) | `portals.allied.example` |

## 2. Topology (single-node, HA-ready)

```
            ┌──────── NGINX (TLS, gzip, rate limit) ────────┐
            │  :80 → 443 redirect                           │
            │  443 → /         → web (Next.js) :3000        │
            │  443 → /api      → api  (Express) :4000       │
            │  443 → /socket.io→ api  (sticky upgrade)      │
            └────────────────────────────────────────────────┘
                       │              │
                       ▼              ▼
                  web container   api container ──▶ workers container
                                       │
                            ┌──────────┼──────────┐
                            ▼          ▼          ▼
                        postgres    redis    object-storage
                                                (MinIO / S3)
```

All services run via Docker Compose in dev/staging; can be lifted to Kubernetes (Helm chart) for HA.

## 3. Docker Compose (excerpt — final files in `/docker`)

```yaml
services:
  postgres:
    image: postgres:16
    environment: { POSTGRES_USER: app, POSTGRES_PASSWORD: app, POSTGRES_DB: portals }
    volumes: [pgdata:/var/lib/postgresql/data]
  redis:
    image: redis:7-alpine
    command: ["redis-server","--appendonly","yes"]
    volumes: [redisdata:/data]
  minio:
    image: minio/minio
    command: server /data --console-address ":9001"
    volumes: [miniodata:/data]
  api:
    build: { context: ., dockerfile: docker/api.Dockerfile }
    env_file: .env
    depends_on: [postgres, redis, minio]
  workers:
    build: { context: ., dockerfile: docker/api.Dockerfile }
    command: node dist/queues/index.js
    env_file: .env
    depends_on: [api]
  web:
    build: { context: ., dockerfile: docker/web.Dockerfile }
    env_file: .env
    depends_on: [api]
  nginx:
    image: nginx:1.27-alpine
    ports: ["80:80","443:443"]
    volumes:
      - ./docker/nginx/default.conf:/etc/nginx/conf.d/default.conf:ro
      - ./certs:/etc/nginx/certs:ro
    depends_on: [web, api]
volumes: { pgdata: {}, redisdata: {}, miniodata: {} }
```

## 4. NGINX Highlights

- TLS termination (Let's Encrypt via certbot sidecar).
- `proxy_pass` to web/api with `proxy_set_header` for `X-Real-IP`, `X-Forwarded-*`.
- Sticky upgrade for `/socket.io` (`proxy_http_version 1.1`, `Upgrade`, `Connection`).
- Static caching for `/_next/static`.
- Rate-limit zone for `/api/auth/*` (5 req/s/IP burst 10).

## 5. Configuration

- All env config loaded via `apps/api/src/config/env.ts` with **Zod** validation; build fails if missing.
- `.env.example` lists every variable; secrets never committed.
- Production secrets via Docker secrets / cloud secret manager.

Key vars:
```
DATABASE_URL
REDIS_URL
JWT_ACCESS_SECRET / JWT_REFRESH_SECRET
ACCESS_TOKEN_TTL=15m / REFRESH_TOKEN_TTL=7d
S3_ENDPOINT / S3_BUCKET / S3_ACCESS_KEY / S3_SECRET_KEY
SMTP_URL or RESEND_API_KEY
EMAIL_FROM="Allied SE <no-reply@allied.example>"
PUBLIC_WEB_URL / PUBLIC_API_URL
CORS_ORIGINS
NODE_ENV / LOG_LEVEL
```

## 6. CI/CD — GitHub Actions

### `ci.yml` (PR + push)
- Install pnpm, cache.
- Lint (`eslint`), typecheck (`tsc -b`), unit + integration tests.
- Spin up `postgres` and `redis` service containers for API tests.
- Build web + api Docker images (no push on PR).
- Upload coverage artifact.

### `deploy-staging.yml` (on push to `release/*`)
- Build & push images to GHCR with tag `staging-<sha>`.
- SSH to staging host → `docker compose pull && docker compose up -d`.
- Run `prisma migrate deploy` against staging.
- Smoke test `/healthz`, `/readyz`.

### `deploy-prod.yml` (on tag `v*`)
- Manual approval (environment protection).
- Build & push images tagged `vX.Y.Z` + `latest`.
- DB backup pre-deploy.
- `prisma migrate deploy`.
- Rolling restart: web first (zero-downtime via two replicas behind NGINX), then api, then workers.
- Post-deploy smoke + Sentry release marker.

## 7. Migrations

- `prisma migrate dev` locally only.
- CI generates migration diff check (no drift).
- `prisma migrate deploy` in pipelines; non-destructive policy: expand → migrate code → contract (separate PRs).

## 8. Backups & DR

- Postgres: nightly `pg_dump` + WAL archiving (PITR) to S3, retention 30 days.
- MinIO/S3: versioning + lifecycle to glacier after 90 days.
- Redis: AOF; not source of truth — safe to lose.
- Restore runbook in `docs/runbooks/` (Phase 5).

## 9. Observability

- Logs: pino JSON → stdout → collected by docker logging driver → Loki (optional).
- Metrics: `prom-client` exposes `/metrics` (request count, latency, queue depth, recompute time).
- Tracing: OpenTelemetry SDK behind a flag.
- Healthchecks:
  - `GET /healthz` — process up.
  - `GET /readyz` — DB+Redis reachable; used by NGINX upstream checks.
- Alerts: high 5xx rate, queue backlog, audit hash mismatch.

## 10. Security Ops

- TLS only; HSTS preload.
- Container images scanned (`trivy`) in CI; fail on HIGH/CRITICAL.
- Dependabot weekly.
- Principle of least privilege DB roles: `app_rw`, `audit_writer` (insert-only), `migrator` (DDL).
- Regular key rotation: JWT secrets quarterly, S3 keys quarterly.

## 11. Cost / Sizing (initial)

| Component | Spec |
|---|---|
| App host | 4 vCPU / 8 GB RAM |
| Postgres | 2 vCPU / 4 GB / 100 GB SSD |
| Redis | 1 vCPU / 1 GB |
| Object storage | starts 50 GB |

Scaled later by splitting api/workers and adding replicas.
