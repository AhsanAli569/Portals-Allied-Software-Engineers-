# Prisma migrations

This directory holds the SQL migrations Prisma generates from `schema.prisma`.

## Bootstrapping a brand-new environment

The schema in this repo has been built up across phases 1–7 but the initial
migration files are intentionally **not** committed to keep the diff history
focused on schema changes that ship after launch. Before the very first
production deploy, generate the baseline migration locally:

```bash
pnpm --filter @portals/api prisma migrate dev --name init
git add apps/api/prisma/migrations
git commit -m "chore(db): baseline migration"
```

After that initial commit, the standard flow is:

```bash
# Edit schema.prisma, then:
pnpm --filter @portals/api prisma migrate dev --name <change-summary>
```

## Production / CI

`prisma migrate deploy` only applies committed migrations and never modifies
the schema. Both the `migrator` service in `docker-compose.prod.yml` and the
CI pipeline run it in non-interactive mode.

```bash
pnpm --filter @portals/api prisma migrate deploy
```

> **Never** run `prisma migrate dev` against a shared / production database —
> it can drop and recreate the schema if drift is detected.

## Drift / shadow database

If `migrate dev` complains about drift on a developer machine, the safest
recovery is:

1. Take a `pg_dump` of the local DB if anything matters there.
2. `pnpm --filter @portals/api prisma migrate reset` (drops everything,
   re-applies all migrations, runs the seed).

Drift on production is fixed manually under change control — see
`docs/RUNBOOK.md`.
