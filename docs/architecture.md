# Architecture — Allied Software Engineers Portals

## 1. Overview

A multi-portal internal platform for **Allied Software Engineers** delivering seven role-based portals (CEO, Director, Admin/HR, Automation, Employee/Supervisor, Intern, Career) on a **single backend** with a **single source of truth** for attendance, evaluation, analytics, and notifications.

- **Monorepo** (pnpm workspaces) containing `apps/web`, `apps/api`, `packages/shared`, `packages/ui`, `packages/config`.
- **Frontend**: Next.js (App Router) + TypeScript + Tailwind + ShadCN UI + React Hook Form + Zod + TanStack Query.
- **Backend**: Express.js + TypeScript + Prisma + PostgreSQL + Redis + Socket.IO.
- **Infra**: Docker, Docker Compose, NGINX reverse proxy, GitHub Actions CI/CD.

## 2. High-Level Diagram

```
                  ┌──────────────────────────────────────────┐
                  │            NGINX Reverse Proxy           │
                  │   /          → Next.js (apps/web)        │
                  │   /api       → Express (apps/api)        │
                  │   /socket.io → Socket.IO (apps/api)      │
                  └──────────────┬───────────────────────────┘
                                 │
       ┌─────────────────────────┼──────────────────────────┐
       │                         │                          │
┌──────▼──────┐         ┌────────▼─────────┐       ┌────────▼────────┐
│  Next.js    │         │  Express API     │       │  Socket.IO      │
│  App Router │◀────────│  REST + RBAC     │──────▶│  Realtime hub   │
│  RSC + CSR  │  HTTPS  │  Services Layer  │  Pub  │  Rooms per user │
└─────────────┘         └─────┬─────┬──────┘       └────────┬────────┘
                              │     │                       │
                       ┌──────▼─┐ ┌─▼──────┐         ┌──────▼──────┐
                       │ Prisma │ │ Redis  │◀────────│  BullMQ     │
                       │   ORM  │ │ cache/ │         │  workers    │
                       └────┬───┘ │ pubsub │         └─────────────┘
                            │     └────────┘
                       ┌────▼─────┐
                       │ Postgres │
                       └──────────┘
```

## 3. Layers

### 3.1 Presentation (Next.js)
- App Router with **role-segmented route groups**: `(ceo)`, `(director)`, `(admin)`, `(automation)`, `(supervisor)`, `(intern)`, `(career)`.
- Server Components for read-heavy dashboards; Client Components for forms and realtime.
- All forms validated via **Zod schemas** imported from `packages/shared` (single source of validation truth).
- Data access via **TanStack Query** with typed API client.

### 3.2 API Gateway (Express)
- Versioned at `/api/v1`.
- Middleware pipeline:
  1. `requestId` + `pino` structured logging
  2. `helmet`, `cors`, `rate-limit`
  3. `authenticate` (JWT access token)
  4. `authorize(roles, permissions)` (RBAC)
  5. `validate(zodSchema)`
  6. Controller → Service → Repository (Prisma)
  7. `errorHandler` (RFC7807 problem+json)
  8. `auditLogger` (after-response hook)

### 3.3 Services (Single Source of Truth)
Centralized domain services consumed by **every** portal. Frontend never recomputes.

- **AttendanceService** — daily marking, percentage calculation, threshold checks (<70% ⇒ fail).
- **EvaluationService** — assignment scoring, presentation scoring, total = Attendance(20) + Assignments(70) + Presentation(10), pass/fail logic, certificate eligibility.
- **AnalyticsService** — aggregated KPIs per portal (counts, averages, trends).
- **NotificationService** — in-app, email, realtime push.
- **IdentityService** — auto-generated Roll Numbers (start `16112005`) and Employee IDs (start `18032005`), monotonic, unique forever.
- **AuditService** — append-only audit trail.

### 3.4 Persistence
- **PostgreSQL** primary store via Prisma.
- **Redis** for: session/refresh-token denylist, rate limiting, BullMQ queues, Socket.IO adapter, short-lived OTP storage.
- **Object storage** (S3-compatible / local volume in dev) for CVs, certificates, submissions.

### 3.5 Realtime
- Socket.IO with Redis adapter.
- Rooms: `user:{id}`, `role:{role}`, `intern:{id}`, `supervisor:{id}`.
- Events: `notification.new`, `attendance.updated`, `evaluation.updated`, `announcement.new`, `task.assigned`.

### 3.6 Background Jobs (BullMQ)
- `email.send` — transactional + OTP + application-received auto-reply.
- `evaluation.recompute` — recompute totals when attendance/marks change.
- `certificate.generate` — PDF certificate when intern passes.
- `analytics.rebuild` — periodic snapshots.
- `audit.flush` — batch audit writes.

## 4. Authentication & Authorization

- **JWT access tokens** (15 min) + **refresh tokens** (7 days, rotated, stored hashed in DB, denylist in Redis).
- **HttpOnly Secure SameSite=strict cookies** for refresh; access token in Authorization header.
- **RBAC** via `role` + permission tags resolved at middleware level; see `rbac-matrix.md`.
- **Career portal** uses a separate `Applicant` identity (pre-employee) with **OTP email verification**.

## 5. Single-Source-of-Truth Principles

1. All result/attendance math lives in backend services.
2. Frontend receives **computed DTOs only** (e.g., `totalMarks`, `percentage`, `status`, `certificateEligible`).
3. Zod schemas shared via `packages/shared` for request validation on both ends.
4. Enums (Role, AttendanceStatus, EvaluationStatus) defined once in Prisma and re-exported.

## 6. Portal Summary

| Portal | Audience | Key Capabilities |
|---|---|---|
| CEO | CEO | Full read/write, override attendance & results, private announcements |
| Director | Directors | Assign supervisors, announcements, tasks (no result edits) |
| Admin/HR | HR | CV review, applicant pipeline, interview scheduling, account creation |
| Automation | Automation dept | Attendance, grading, certificate issuance |
| Supervisor | Employee supervisors | Manage up to 50 interns, assignments, evaluation |
| Intern | Interns | View assignments/marks/attendance, upload submissions |
| Career | Public | Register, OTP, apply as intern/employee |

## 7. Non-Functional Requirements

- **Security**: OWASP ASVS L2, bcrypt(12) for passwords, argon2id optional, CSRF for cookie flows, strict CSP.
- **Performance**: p95 API < 300 ms for cached endpoints; Redis caches analytics.
- **Availability**: target 99.5% in single-node deployment; HA-ready (stateless API + Redis-backed sockets).
- **Auditability**: every privileged mutation produces an audit record.
- **Observability**: structured logs (pino), `/healthz` and `/readyz`, OpenTelemetry-ready hooks.

## 8. Phased Delivery

| Phase | Scope |
|---|---|
| 0 | Monorepo, scaffolds, auth, RBAC, Admin create-user, ID generation |
| 1 | Career portal + OTP + applicant flow + HR review |
| 2 | Intern + Supervisor portals, assignments, submissions |
| 3 | Automation portal: attendance + evaluation services + certificates |
| 4 | Director + CEO portals: analytics, announcements, overrides |
| 5 | Realtime, notifications, audit UI, hardening, deployment |

See `migration-strategy.md` for incremental rollout details.
