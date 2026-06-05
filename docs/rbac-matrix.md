# RBAC Matrix

Permissions are fine-grained strings of the form `<resource>:<action>`. Each role maps to a set. Middleware checks `authorize(permissions...)`. Where finer constraints apply (e.g. supervisor managing only their own interns), service layer enforces ownership.

## 1. Roles

| Code | Description |
|---|---|
| CEO | Chief Executive Officer — full access |
| DIRECTOR | Director — org-wide read, assign supervisors, announcements, tasks |
| ADMIN_HR | HR / Admin — recruitment + account creation |
| AUTOMATION | Automation dept — attendance, grading, certificates |
| SUPERVISOR | Employee supervisor — assigned interns only (≤50) |
| INTERN | Intern — self-scoped read + submissions |
| APPLICANT | Career portal applicant — pre-employee |

## 2. Permission Catalogue

```
user:create  user:read  user:update  user:deactivate
applicant:read  applicant:update  applicant:schedule_interview  applicant:hire
cv:read  cv:download
intern:create  intern:read  intern:update  intern:assign_supervisor
employee:create  employee:read  employee:update
supervision:assign  supervision:revoke
assignment:create  assignment:read  assignment:update  assignment:close
submission:read  submission:grade
attendance:read  attendance:mark  attendance:modify
evaluation:read  evaluation:compute  evaluation:override
presentation:evaluate
certificate:issue  certificate:revoke
announcement:create_public  announcement:create_role  announcement:create_private
task:create  task:assign  task:update
analytics:read_all  analytics:read_scoped
audit:read
notification:send
settings:manage
```

## 3. Role → Permission Matrix

| Permission | CEO | DIRECTOR | ADMIN_HR | AUTOMATION | SUPERVISOR | INTERN |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| user:create | ✅ | — | ✅ | — | — | — |
| user:read | ✅ | ✅ | ✅ | ✅ (scoped) | ✅ (own interns) | self |
| user:update | ✅ | — | ✅ | — | — | self (limited) |
| user:deactivate | ✅ | — | ✅ | — | — | — |
| applicant:read | ✅ | — | ✅ | — | — | — |
| applicant:update | ✅ | — | ✅ | — | — | — |
| applicant:schedule_interview | ✅ | — | ✅ | — | — | — |
| applicant:hire | ✅ | — | ✅ | — | — | — |
| cv:read / cv:download | ✅ | — | ✅ | — | — | — |
| intern:create | ✅ | — | ✅ | — | — | — |
| intern:read | ✅ | ✅ | ✅ | ✅ | ✅ (own) | self |
| intern:update | ✅ | — | ✅ | — | limited | — |
| intern:assign_supervisor | ✅ | ✅ | ✅ | — | — | — |
| employee:create | ✅ | — | ✅ | — | — | — |
| employee:read | ✅ | ✅ | ✅ | — | — | — |
| supervision:assign / revoke | ✅ | ✅ | ✅ | — | — | — |
| assignment:create | ✅ | ✅ | — | — | ✅ (own interns) | — |
| assignment:read | ✅ | ✅ | — | ✅ | ✅ (own) | self |
| assignment:update / close | ✅ | ✅ | — | — | ✅ (own) | — |
| submission:read | ✅ | ✅ | — | ✅ | ✅ (own) | self |
| submission:grade | ✅ | — | — | ✅ | ✅ (own) | — |
| attendance:read | ✅ | ✅ | ✅ | ✅ | ✅ (own) | self |
| attendance:mark | ✅ | — | — | ✅ | — | — |
| attendance:modify | ✅ | — | — | ✅ | — | — |
| evaluation:read | ✅ | ✅ | ✅ | ✅ | ✅ (own) | self |
| evaluation:compute | ✅ | — | — | ✅ | — | — |
| evaluation:override | ✅ | — | — | — | — | — |
| presentation:evaluate | ✅ | — | — | ✅ | ✅ (own) | — |
| certificate:issue | ✅ | — | — | ✅ | — | — |
| certificate:revoke | ✅ | — | — | ✅ | — | — |
| announcement:create_public | ✅ | ✅ | — | — | — | — |
| announcement:create_role | ✅ | ✅ | — | — | — | — |
| announcement:create_private | ✅ | — | — | — | — | — |
| task:create / assign / update | ✅ | ✅ | — | — | scoped | — |
| analytics:read_all | ✅ | ✅ | — | — | — | — |
| analytics:read_scoped | ✅ | ✅ | ✅ | ✅ | ✅ | self |
| audit:read | ✅ | ✅ (read-only) | — | — | — | — |
| notification:send | ✅ | ✅ | ✅ | ✅ | ✅ | — |
| settings:manage | ✅ | — | — | — | — | — |

Legend: ✅ allowed, — denied, *scoped/own* = ownership check enforced in service.

## 4. Hard Rules

- **Director CANNOT** modify attendance or results (explicitly denied even if scope-checked).
- **Admin/HR CANNOT** grade, mark attendance, or issue certificates.
- **Automation CANNOT** create users or assign supervisors.
- **Supervisor CANNOT** touch interns outside their `Supervision` rows; max **50 active interns** per supervisor enforced in `SupervisionService.assign()`.
- **CEO override** of attendance/results requires `reason` and produces an audit entry with `action="OVERRIDE"`.
- **Private announcements** (`scope=USER`) creatable by CEO only.

## 5. Implementation

```ts
// authorize.ts
export const authorize = (...required: Permission[]) =>
  (req, res, next) => {
    const perms = PERMISSIONS_BY_ROLE[req.user.role];
    if (!required.every(p => perms.has(p))) return res.status(403).json(forbidden());
    next();
  };

// ownership.ts (service layer)
assert(await supervisionRepo.isSupervisorOf(req.user.id, internId), 'forbidden');
```

`PERMISSIONS_BY_ROLE` is defined once in `packages/shared/rbac.ts` and imported by both API and Web (web uses it only to hide UI; backend remains the security boundary).
