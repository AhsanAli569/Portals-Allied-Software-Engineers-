# Backup & Restore

The Postgres database is the single source of truth. Everything else
(Redis, the email outbox, Socket.IO state) is rebuildable from it.

## Frequency

| Tier        | Cadence        | Retention |
|-------------|----------------|-----------|
| Logical dump (pg_dump) | every 6 h     | 14 days   |
| Daily snapshot         | 03:00 UTC     | 30 days   |
| Weekly archive         | Sundays       | 1 year    |

In managed Postgres (RDS / Cloud SQL / Neon) use the platform's PITR + daily
snapshots and skip the manual pg_dump tier.

## Manual backup

```bash
TS=$(date -u +%Y%m%dT%H%M%SZ)
docker compose -f docker-compose.prod.yml exec -T db \
  pg_dump -U portals -Fc -Z9 portals > "portals-${TS}.dump"
```

`-Fc` (custom format) is required for parallel restore. `-Z9` compresses
heavily — Prisma migrations + audit logs compress well.

## Restore (full)

> **Destructive.** Drops every table before reloading. Take a fresh backup of
> the current state first if there is any doubt.

```bash
# Drop + recreate inside the running container
docker compose -f docker-compose.prod.yml exec -T db \
  pg_restore -U portals -d portals --clean --if-exists --no-owner < portals-YYYYMMDD.dump
```

## Restore (single table)

```bash
docker compose -f docker-compose.prod.yml exec -T db \
  pg_restore -U portals -d portals --data-only -t "Notification" < portals-YYYYMMDD.dump
```

## Verifying a backup

After restore:

```bash
# Row counts vs. the previous environment
docker compose exec db psql -U portals -c "\
  SELECT 'User' AS t, count(*) FROM \"User\" UNION ALL \
  SELECT 'InternProfile', count(*) FROM \"InternProfile\" UNION ALL \
  SELECT 'Certificate', count(*) FROM \"Certificate\" UNION ALL \
  SELECT 'Announcement', count(*) FROM \"Announcement\" UNION ALL \
  SELECT 'Task', count(*) FROM \"Task\";"

# Run migrations to ensure schema is at HEAD
docker compose -f docker-compose.prod.yml up migrator
```

Then exercise the smoke flow: login as CEO, post an announcement, create a
task, confirm the dashboard renders. The Playwright E2E suite covers this:

```bash
E2E_API_URL=https://api.portal.example.com \
E2E_WEB_URL=https://portal.example.com \
E2E_NO_SERVER=1 \
pnpm --filter @portals/e2e test
```

## Disaster recovery target

- **RPO** (data loss budget): 6 hours.
- **RTO** (recovery time): 1 hour.

Quarterly DR drill: restore the most recent dump into a throw-away namespace,
run the Playwright smoke suite, then tear down.
