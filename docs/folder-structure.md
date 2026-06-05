# Folder Structure — Monorepo

pnpm workspaces. Root manages tooling; apps and packages are independent.

```
portals-allied/
├─ .github/
│  └─ workflows/
│     ├─ ci.yml
│     ├─ deploy-staging.yml
│     └─ deploy-prod.yml
├─ docker/
│  ├─ api.Dockerfile
│  ├─ web.Dockerfile
│  ├─ nginx/
│  │  └─ default.conf
│  └─ postgres/
│     └─ init.sql
├─ docker-compose.yml
├─ docker-compose.dev.yml
├─ docker-compose.prod.yml
├─ .env.example
├─ package.json                  # root scripts
├─ pnpm-workspace.yaml
├─ tsconfig.base.json
├─ turbo.json                    # optional task pipeline
├─ README.md
├─ docs/                         # ← this folder
│
├─ apps/
│  ├─ web/                       # Next.js (App Router)
│  │  ├─ app/
│  │  │  ├─ (public)/
│  │  │  │  ├─ login/page.tsx
│  │  │  │  └─ career/
│  │  │  │     ├─ page.tsx                 # Apply / Login landing
│  │  │  │     ├─ register/page.tsx
│  │  │  │     ├─ verify-otp/page.tsx
│  │  │  │     └─ apply/[type]/page.tsx
│  │  │  ├─ (ceo)/dashboard/…
│  │  │  ├─ (director)/dashboard/…
│  │  │  ├─ (admin)/dashboard/…
│  │  │  │  └─ users/new/page.tsx
│  │  │  ├─ (automation)/dashboard/…
│  │  │  ├─ (supervisor)/dashboard/…
│  │  │  ├─ (intern)/dashboard/…
│  │  │  ├─ api/health/route.ts
│  │  │  ├─ layout.tsx
│  │  │  └─ globals.css
│  │  ├─ components/
│  │  │  ├─ ui/                       # ShadCN primitives
│  │  │  ├─ forms/
│  │  │  ├─ tables/
│  │  │  ├─ charts/
│  │  │  └─ layout/
│  │  ├─ lib/
│  │  │  ├─ api-client.ts             # typed fetch wrapper
│  │  │  ├─ auth.ts                   # session helpers
│  │  │  ├─ query-client.ts
│  │  │  ├─ rbac.ts                   # client-side gating (uses shared map)
│  │  │  └─ socket.ts
│  │  ├─ hooks/
│  │  ├─ middleware.ts                # route protection per group
│  │  ├─ public/
│  │  ├─ next.config.mjs
│  │  ├─ tailwind.config.ts
│  │  ├─ postcss.config.js
│  │  ├─ tsconfig.json
│  │  └─ package.json
│  │
│  └─ api/                       # Express
│     ├─ src/
│     │  ├─ index.ts                  # bootstrap
│     │  ├─ app.ts                    # express app factory
│     │  ├─ server.ts                 # http + socket.io
│     │  ├─ config/
│     │  │  ├─ env.ts                 # zod-validated env
│     │  │  └─ logger.ts
│     │  ├─ db/
│     │  │  └─ prisma.ts
│     │  ├─ redis/
│     │  │  └─ client.ts
│     │  ├─ middleware/
│     │  │  ├─ requestId.ts
│     │  │  ├─ authenticate.ts
│     │  │  ├─ authorize.ts           # RBAC
│     │  │  ├─ validate.ts
│     │  │  ├─ rateLimit.ts
│     │  │  ├─ errorHandler.ts
│     │  │  └─ auditLogger.ts
│     │  ├─ modules/
│     │  │  ├─ auth/         (controller, service, routes, schemas)
│     │  │  ├─ users/
│     │  │  ├─ career/
│     │  │  ├─ applicants/
│     │  │  ├─ supervisions/
│     │  │  ├─ assignments/
│     │  │  ├─ submissions/
│     │  │  ├─ attendance/
│     │  │  ├─ evaluations/
│     │  │  ├─ certificates/
│     │  │  ├─ announcements/
│     │  │  ├─ tasks/
│     │  │  ├─ notifications/
│     │  │  ├─ analytics/
│     │  │  └─ audit/
│     │  ├─ services/                  # cross-cutting domain services
│     │  │  ├─ AttendanceService.ts
│     │  │  ├─ EvaluationService.ts
│     │  │  ├─ AnalyticsService.ts
│     │  │  ├─ NotificationService.ts
│     │  │  ├─ IdentityService.ts
│     │  │  ├─ AuditService.ts
│     │  │  └─ EmailService.ts
│     │  ├─ queues/
│     │  │  ├─ index.ts                # BullMQ setup
│     │  │  ├─ email.worker.ts
│     │  │  ├─ evaluation.worker.ts
│     │  │  └─ certificate.worker.ts
│     │  ├─ realtime/
│     │  │  ├─ socket.ts
│     │  │  └─ rooms.ts
│     │  ├─ routes/index.ts
│     │  └─ utils/
│     ├─ prisma/
│     │  ├─ schema.prisma
│     │  ├─ migrations/
│     │  └─ seed.ts
│     ├─ tests/
│     │  ├─ unit/
│     │  └─ integration/
│     ├─ tsconfig.json
│     ├─ Dockerfile
│     └─ package.json
│
├─ packages/
│  ├─ shared/                    # types, zod schemas, rbac map, constants
│  │  ├─ src/
│  │  │  ├─ enums.ts
│  │  │  ├─ rbac.ts
│  │  │  ├─ schemas/             # zod
│  │  │  ├─ dto/                 # TS types
│  │  │  └─ index.ts
│  │  └─ package.json
│  ├─ ui/                        # shared ShadCN extensions (optional)
│  └─ config/                    # eslint, tsconfig, tailwind presets
│     ├─ eslint-config/
│     ├─ tsconfig/
│     └─ tailwind-preset/
│
└─ scripts/
   ├─ seed-dev.ts
   └─ generate-types.ts
```

## Naming Conventions

- Files: `kebab-case.ts` for utilities, `PascalCase.ts` for class/service modules.
- React components: `PascalCase.tsx`.
- Route handlers (Express): `module.routes.ts`, `module.controller.ts`, `module.service.ts`, `module.schemas.ts`.
- DB models: PascalCase singular (`User`, `InternProfile`).
- Test files: `*.spec.ts` (unit), `*.e2e.spec.ts` (integration).
