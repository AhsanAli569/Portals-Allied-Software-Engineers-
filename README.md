# Allied Software Engineers — Portals

Monorepo for the Allied Software Engineers internal portals platform (CEO, Director, Admin/HR, Automation, Supervisor, Intern, and public Career portal).

> **Phase 0** scaffold: auth, RBAC, admin create-user flow with auto-generated Roll Numbers (start `16112005`) and Employee IDs (start `18032005`).

## Architecture docs

All design lives in [`/docs`](./docs):

- [`architecture.md`](./docs/architecture.md)
- [`db-schema.md`](./docs/db-schema.md)
- [`rbac-matrix.md`](./docs/rbac-matrix.md)
- [`api-spec.md`](./docs/api-spec.md)
- [`folder-structure.md`](./docs/folder-structure.md)
- [`sync-architecture.md`](./docs/sync-architecture.md)
- [`notification-architecture.md`](./docs/notification-architecture.md)
- [`audit-logging.md`](./docs/audit-logging.md)
- [`deployment-devops.md`](./docs/deployment-devops.md)
- [`migration-strategy.md`](./docs/migration-strategy.md)

## Stack

- **Web** — Next.js (App Router), TypeScript, Tailwind, ShadCN-style UI, React Hook Form, Zod, TanStack Query
- **API** — Express, TypeScript, Prisma, PostgreSQL, JWT (access + refresh), RBAC, structured logging, audit
- **DevOps** — GitHub Actions (CI + deploy). **No local Docker required.**

## Prerequisites

- Node.js **20+**
- pnpm **9+** (`npm i -g pnpm`)
- A PostgreSQL database. Either:
  - Install Postgres 16 locally, **or**
  - Use a free hosted DB (recommended: [Neon](https://neon.tech), Supabase, Railway).

## Quick start (local, no Docker)

```powershell
# 1. Install dependencies
pnpm install

# 2. Configure environment
copy .env.example .env
# Edit .env: set DATABASE_URL and JWT secrets

# 3. Generate Prisma client + run migrations
pnpm --filter @portals/api prisma:generate
pnpm --filter @portals/api prisma:migrate

# 4. Seed CEO + identity sequences
pnpm seed

# 5. Run web + api together
pnpm dev
```

- Web: http://localhost:3000
- API: http://localhost:4000/api/v1/healthz

### First login

Use the credentials from your `.env` (`SEED_CEO_EMAIL` / `SEED_CEO_PASSWORD`). You'll be prompted to change the password. Then from the dashboard the CEO can create an Admin/HR user, and HR can create interns/employees with auto-generated IDs.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Run web + api in parallel |
| `pnpm build` | Build all packages |
| `pnpm typecheck` | TS typecheck across repo |
| `pnpm lint` | Lint all packages |
| `pnpm test` | Run all tests |
| `pnpm seed` | Seed CEO + identity sequences |
| `pnpm --filter @portals/api prisma:studio` | Open Prisma Studio |

## CI / CD

GitHub Actions handles everything Docker-related:

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml) — lint, typecheck, API tests against Postgres + Redis service containers, build web + api
- [`.github/workflows/deploy-staging.yml`](.github/workflows/deploy-staging.yml) — build & ship images to GHCR + SSH deploy on `release/*`
- [`.github/workflows/deploy-prod.yml`](.github/workflows/deploy-prod.yml) — same for tags `v*.*.*`, gated by environment protection

## Roadmap

See [`docs/migration-strategy.md`](./docs/migration-strategy.md). Current: **Phase 0** complete. Next: **Phase 1 — Career portal & recruitment**.
