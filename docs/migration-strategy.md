# Migration Strategy — Phased Delivery & DB Evolution

Two dimensions: **product phases** (feature rollout) and **schema migrations** (Prisma evolution policy).

## 1. Product Phases

### Phase 0 — Foundation (this phase)
**Deliverables**
- pnpm monorepo with `apps/web`, `apps/api`, `packages/shared`, `packages/config`.
- Next.js app: layout, Tailwind, ShadCN, login page.
- Express API: env validation, logging, error handler, health endpoints.
- Prisma schema for: `User`, `RefreshToken`, `EmployeeProfile`, `InternProfile`, `IdentitySequence`, `IdentityAllocation`, `AuditLog` skeleton.
- PostgreSQL + Redis via Docker Compose.
- JWT access + rotating refresh tokens, password hashing (bcrypt 12).
- RBAC middleware + permission map in `packages/shared`.
- Admin/HR **create-user flow** (manual path) with auto-generated roll number (start `16112005`) and employee ID (start `18032005`).
- Seed CEO account.

**Exit criteria**: login works for seeded CEO; CEO can promote a user to ADMIN_HR; HR can create an intern and an employee with auto IDs; all gated by RBAC; audit entries written.

### Phase 1 — Career Portal & Recruitment
- Public landing: Login / Apply as Intern / Apply as Employee.
- Applicant registration + OTP email verification.
- Profile completion, CV + certificate upload.
- Application submission (per type) with auto-ack email.
- HR review pipeline: list, detail, status changes, interview scheduling.
- HR "Hire" action → creates `User` + profile + allocates roll/employee ID + sends `account-created` email.

### Phase 2 — Intern & Supervisor Portals
- Supervisor dashboard: assigned interns (≤50 cap enforced).
- Assignments CRUD; targeted publishing.
- Intern dashboard: assignments list, submission upload, feedback view.
- Grading by supervisor; `EvaluationService` stub recompute (assignments component only).

### Phase 3 — Automation Portal (Attendance + Evaluation + Certificates)
- Daily attendance marking (bulk).
- Attendance summary materialization + threshold logic (<70% fail).
- Full `EvaluationService` (attendance 20 + assignments 70 + presentation 10).
- Presentation evaluation entry.
- Certificate issuance (PDF) when eligible; revoke.

### Phase 4 — Director & CEO Portals
- Director: supervisor assignment, announcements (public/role), tasks, analytics read-all, audit read-only.
- CEO: full access, attendance/evaluation overrides, private announcements, full audit.
- AnalyticsService dashboards.

### Phase 5 — Realtime, Notifications, Hardening, Deployment
- Socket.IO with Redis adapter end-to-end.
- NotificationService across all events (in-app + email + socket).
- Outbox + BullMQ workers in production mode.
- Audit hash chain + verifier job.
- Observability (metrics, tracing).
- NGINX TLS, GitHub Actions deploy-prod, backup runbooks.

Each phase ends with: green CI, updated docs, demo build, sign-off.

## 2. Schema Migration Policy

**Expand → Migrate → Contract** (no breaking changes in a single deploy).

1. **Expand** — add new columns/tables, nullable or with defaults. Deploy.
2. **Migrate** — backfill data via idempotent script (or worker). Deploy app code that reads/writes both shapes.
3. **Contract** — remove old columns/tables. Deploy.

Rules:
- Never `DROP` in same release that introduces the replacement.
- All migrations reviewed in PR; CI runs `prisma migrate diff` to detect drift.
- Migrations are **forward-only**; rollbacks via new corrective migrations (and DB restore for emergencies).
- Destructive migrations require explicit `--allow-destructive` flag in the deploy job and an approval.

## 3. Data Seeding

- `prisma/seed.ts` seeds:
  - One CEO user (env-provided credentials in dev; secure prompt in prod).
  - `IdentitySequence` rows initialized to `16112005` / `18032005`.
  - Default settings + feature flags.
- Idempotent: safe to re-run.

## 4. Identity Counter Migration Safety

- `IdentitySequence` writes happen inside transactions with row-level lock; concurrent allocations are serialized.
- A safety check on app boot logs the next values and verifies they are ≥ the largest existing allocation.
- Never alter sequence start in a migration without an explicit ops ticket; counter is **append-only forever**.

## 5. Backward Compatibility for Clients

- API versioned at `/api/v1`. Breaking changes go to `/v2` and run side-by-side for ≥1 release.
- Shared DTOs in `packages/shared` are semver-bumped; web app pins version.
- Socket event names are namespaced and additive; deprecated events emit for ≥1 release with a deprecation log.

## 6. Feature Flags

- `FeatureFlag` table read at boot + via admin UI (Phase 5).
- Each new portal/feature behind a flag: `careerPortal`, `automationPortal`, `realtime`, `certificates`.
- Allows partial enablement per environment.

## 7. Cutover Plan (if migrating from any existing system — placeholder)

If a legacy spreadsheet/system exists:
1. Export legacy data → CSV.
2. Map fields → run `scripts/import-legacy.ts` in staging.
3. Verify counts, spot-check 10 random records per entity.
4. Freeze legacy writes; run final import; flip DNS.
5. Keep legacy read-only mirror for 30 days.

## 8. Rollback Strategy

- Tagged Docker images allow instant rollback to previous `vX.Y.Z`.
- DB rollback only via restore from latest backup (PITR) — minimized by the expand/contract policy.
- Migrations include a `README.md` in each migration folder describing intent and rollback notes.

## 9. Definition of Done (per phase)

- All new endpoints have Zod schemas + unit tests + at least one integration test.
- RBAC matrix updated; permission tests cover allow/deny per role.
- Audit entries verified for new mutations.
- Docs updated in `/docs`.
- CI green; staging deployed; stakeholder sign-off recorded.
