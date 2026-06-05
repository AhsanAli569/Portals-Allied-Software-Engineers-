# Portals — Operations Runbook

Last updated: Phase 7.

This runbook is the first thing on-call should open during an incident.
It assumes the production stack is the one defined in `docker-compose.prod.yml`
(or its managed equivalent: Postgres + Redis + the two app containers).

---

## 1. Architecture at a glance

```
                              ┌──────────────────┐
  Browser ───────HTTPS────────▶  Next.js (web)   │  port 3000
                              │  Container       │
                              └────────┬─────────┘
                                       │  fetch /api/v1/*
                                       ▼
                              ┌──────────────────┐
                              │  Express API     │  port 4000
                              │  + Socket.IO     │
                              └────────┬─────────┘
                                       │
                ┌──────────────────────┼──────────────────────┐
                ▼                      ▼                      ▼
        ┌──────────────┐       ┌──────────────┐        ┌──────────────┐
        │  Postgres    │       │   Redis      │        │  SMTP relay  │
        └──────────────┘       └──────────────┘        └──────────────┘
```

Notification fan-out goes API → Redis adapter → all API replicas → Socket.IO
clients. Email is queued in the `EmailOutbox` table and drained by the in-
process worker every 30s.

---

## 2. Health endpoints

| Endpoint                        | Purpose                                                  |
|---------------------------------|----------------------------------------------------------|
| `GET /api/v1/healthz`           | Liveness — process up; returns `{status, uptime}`        |
| `GET /api/v1/readyz`            | Readiness — checks Postgres + Redis; 503 if DB is down   |
| `GET /metrics`                  | Prometheus scrape; gated by `METRICS_AUTH_TOKEN` if set  |

Wire `readyz` to the load balancer; wire `healthz` to the container runtime.

---

## 3. Common incidents

### 3.1 "Site is down" / 5xx spike

1. Check `/api/v1/readyz` — `checks.db` tells you immediately whether the DB
   is the culprit.
2. Look at Sentry for the top-frequency error in the last 15 min.
3. If a single endpoint is failing → roll back the most recent deploy:
   `docker compose pull api && docker compose up -d api` pinned to the
   previous SHA tag (`ghcr.io/.../portals-api:<sha>`).
4. If DB-bound → see §3.3.

### 3.2 Login storms / brute force

- The auth limiter is **15 req/min per (IP + email)** in production.
  Lookups are visible in the `portals_http_client_errors_total{code="..."}`
  metric.
- If a single IP is hot, block it at the proxy.
- If credentials look compromised, force-rotate by setting
  `mustChangePassword=true` for that user via SQL:
  ```sql
  UPDATE "User" SET "mustChangePassword" = true WHERE email = 'victim@x.com';
  ```

### 3.3 Postgres slow / out of connections

- Confirm via `SELECT count(*) FROM pg_stat_activity;`.
- The Prisma client uses a default pool of ~10 per process; if API is scaled
  to N replicas the upper bound is `10 * N`. Scale Postgres connections /
  `max_connections` accordingly.
- Long-running queries: `SELECT pid, now()-query_start AS dur, state, query
  FROM pg_stat_activity ORDER BY dur DESC LIMIT 10;`
- Kill with `SELECT pg_cancel_backend(<pid>);` (or `pg_terminate_backend`).

### 3.4 Redis unavailable

- The system degrades gracefully: Socket.IO falls back to in-memory adapter
  (single-replica delivery only). Notifications still write to the DB.
- Restart Redis and the API will reconnect on its next event without a
  redeploy. Verify with `/api/v1/readyz`.

### 3.5 Email outbox backed up

- Look at `SELECT count(*), status FROM "EmailOutbox" GROUP BY status;`
- If `PENDING` is large, the worker is starved (process restart loop) or SMTP
  is rejecting. Inspect `lastError` on the rows.
- The worker auto-retries with exponential backoff up to a max attempt count;
  manually re-queue with `UPDATE "EmailOutbox" SET status='PENDING',
  attempts=0 WHERE status='FAILED' AND createdAt > now()-interval '1 day';`

### 3.6 Socket.IO disconnects in waves

- Verify the LB has WebSocket upgrade enabled on `/socket.io` (sticky session
  not required when Redis adapter is healthy).
- Bell badge in the UI auto-reconnects.

---

## 4. Deploy / rollback

Tags pushed to GHCR by the `Docker Publish` workflow:

```
ghcr.io/<owner>/portals-api:<sha>      # immutable
ghcr.io/<owner>/portals-api:latest     # main only
ghcr.io/<owner>/portals-api:v1.4.0     # release tags
```

Rolling deploy:

```bash
docker compose -f docker-compose.prod.yml pull api web
docker compose -f docker-compose.prod.yml up -d migrator   # applies migrations
docker compose -f docker-compose.prod.yml up -d api web
```

Rollback:

```bash
IMAGE_TAG=<previous-sha> docker compose -f docker-compose.prod.yml up -d api web
```

`migrator` is a one-shot container that runs `prisma migrate deploy` and exits.
**Never** run `prisma migrate dev` against production.

---

## 5. Backups & restore

See `docs/BACKUP.md` for details. tl;dr:

```bash
# Backup
docker compose exec db pg_dump -U portals -Fc portals > "backup-$(date +%F).dump"

# Restore (drops + recreates)
docker compose exec -T db pg_restore -U portals -d portals --clean --if-exists < backup.dump
```

Take a fresh backup **before every migration** in production.

---

## 6. Secrets rotation

- `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`: rotate by re-deploying with new
  values. All issued tokens become invalid → users will be logged out, which
  is the intended behaviour after a credential compromise.
- `METRICS_AUTH_TOKEN`: rotate any time; Prometheus must be updated in sync.
- SMTP creds: change in env + redeploy; email worker picks them up on restart.

---

## 7. Useful one-liners

```bash
# Tail structured logs (JSON) and pretty-print
docker compose logs -f api | npx pino-pretty

# Open a psql shell
docker compose exec db psql -U portals portals

# Force the email outbox tick
docker compose exec api node -e "import('./apps/api/dist/services/EmailService.js').then(m => m.EmailService.processOutbox())"

# Scrape metrics
curl -H "Authorization: Bearer $METRICS_AUTH_TOKEN" http://api:4000/metrics
```
