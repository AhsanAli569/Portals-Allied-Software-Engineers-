# API Specification — v1

Base URL: `/api/v1`
Content-Type: `application/json`
Auth: `Authorization: Bearer <accessToken>` (refresh via HttpOnly cookie)
Errors: RFC7807 `application/problem+json`

```json
{ "type":"about:blank", "title":"Forbidden", "status":403, "detail":"…", "code":"RBAC_DENIED", "traceId":"…" }
```

Pagination: `?page=1&pageSize=20` → `{ data:[…], meta:{ page, pageSize, total } }`
Sorting: `?sort=field,-otherField`
Filtering: `?filter[status]=PASSED`

## 1. Auth

| Method | Path | Body | Auth | Notes |
|---|---|---|---|---|
| POST | `/auth/login` | `{email,password}` | — | Returns `{accessToken,user}` + sets `rt` cookie |
| POST | `/auth/refresh` | — (cookie) | cookie | Rotates refresh token |
| POST | `/auth/logout` | — | any | Revokes refresh token |
| POST | `/auth/change-password` | `{current,newPassword}` | any | Required when `mustChangePassword` |
| GET  | `/auth/me` | — | any | Current user + permissions |

## 2. Career (Public + Applicant)

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/career/register` | public | `{name,fatherName,cnic,dob,mobile,email,password}` → sends OTP |
| POST | `/career/otp/verify` | public | `{email,code}` |
| POST | `/career/otp/resend` | public | `{email}` |
| POST | `/career/login` | public | Applicant login |
| GET  | `/career/me` | applicant | Applicant profile |
| PATCH| `/career/profile` | applicant | Complete profile |
| POST | `/career/documents` | applicant | multipart: CV / certificates |
| GET  | `/career/positions` | public | Open positions |
| POST | `/career/applications` | applicant (verified+profileCompleted) | `{type:'INTERN'\|'EMPLOYEE', position, coverLetter?}` — triggers auto-ack email |
| GET  | `/career/applications/mine` | applicant | List own applications |

## 3. Admin / HR

| Method | Path | Perm | Description |
|---|---|---|---|
| GET | `/admin/applicants` | applicant:read | List & filter |
| GET | `/admin/applicants/:id` | applicant:read | Detail + documents + apps |
| GET | `/admin/applicants/:id/cv` | cv:download | Signed URL |
| PATCH | `/admin/applications/:id` | applicant:update | Update status / notes |
| POST | `/admin/applications/:id/schedule-interview` | applicant:schedule_interview | `{interviewAt,notes}` |
| POST | `/admin/applications/:id/hire` | applicant:hire | Creates User + Intern/Employee profile, allocates roll/employee ID, returns generated credentials |
| POST | `/admin/users` | user:create | Manual create-user (non-applicant path) `{role, profile…}` |
| POST | `/admin/users/:id/reset-password` | user:update | Returns temp password + sets `mustChangePassword` |
| PATCH | `/admin/users/:id` | user:update | |
| POST | `/admin/users/:id/deactivate` | user:deactivate | |

### Hire response example
```json
{
  "user": { "id":"…", "email":"…", "role":"INTERN" },
  "internProfile": { "rollNumber":"16112005", … },
  "tempPassword": "Xx9!…",
  "mustChangePassword": true
}
```

## 4. Supervision

| Method | Path | Perm |
|---|---|---|
| POST | `/supervisions` | supervision:assign  `{supervisorId,internId}` (≤50 active check) |
| DELETE | `/supervisions/:id` | supervision:revoke |
| GET  | `/supervisions` | role-scoped |
| GET  | `/supervisors/:id/interns` | intern:read (scoped) |

## 5. Assignments & Submissions

| Method | Path | Perm |
|---|---|---|
| POST  | `/assignments` | assignment:create |
| GET   | `/assignments` | assignment:read (scoped) |
| GET   | `/assignments/:id` | assignment:read |
| PATCH | `/assignments/:id` | assignment:update |
| POST  | `/assignments/:id/close` | assignment:close |
| POST  | `/assignments/:id/submissions` | intern self | multipart: file + text |
| GET   | `/assignments/:id/submissions` | submission:read |
| POST  | `/submissions/:id/grade` | submission:grade | `{marks,feedback}` — triggers EvaluationService.recompute |

## 6. Attendance  *(authority: AUTOMATION, CEO override)*

| Method | Path | Perm |
|---|---|---|
| POST  | `/attendance` | attendance:mark | `[{internId,date,status}]` bulk |
| PATCH | `/attendance/:id` | attendance:modify | `{status,editReason}` |
| GET   | `/attendance` | attendance:read (scoped) |
| GET   | `/attendance/summary/:internId` | attendance:read | Returns `AttendanceSummary` DTO |

## 7. Evaluation

| Method | Path | Perm |
|---|---|---|
| GET  | `/evaluations/:internId` | evaluation:read | DTO: `{attendanceScore, assignmentsScore, presentationScore, totalMarks, status, certificateEligible}` |
| POST | `/evaluations/:internId/recompute` | evaluation:compute | Forces recompute |
| POST | `/evaluations/:internId/override` | evaluation:override | CEO only, `{field,value,reason}` |
| POST | `/evaluations/:internId/presentation` | presentation:evaluate | `{score,notes}` |

## 8. Certificates

| Method | Path | Perm |
|---|---|---|
| POST   | `/certificates/:internId/issue` | certificate:issue | 422 if not eligible |
| POST   | `/certificates/:internId/revoke` | certificate:revoke | `{reason}` |
| GET    | `/certificates/:internId` | evaluation:read | Returns signed URL |

## 9. Announcements & Tasks

| Method | Path | Perm |
|---|---|---|
| POST | `/announcements` | by scope | `{scope:'PUBLIC'\|'ROLE'\|'USER', roleTarget?, userTarget?, title, body, expiresAt?}` |
| GET  | `/announcements` | any | Auto-filtered to caller |
| POST | `/tasks` | task:create | |
| GET  | `/tasks` | scoped | |
| PATCH| `/tasks/:id` | task:update | |

## 10. Notifications

| Method | Path |
|---|---|
| GET   | `/notifications` |
| POST  | `/notifications/:id/read` |
| POST  | `/notifications/read-all` |

Realtime: `socket.on('notification.new', payload)`.

## 11. Analytics

| Method | Path | Perm |
|---|---|---|
| GET | `/analytics/overview` | analytics:read_all or scoped |
| GET | `/analytics/interns` | scoped |
| GET | `/analytics/attendance` | scoped |
| GET | `/analytics/evaluations` | scoped |

All numbers computed server-side; frontend renders only.

## 12. Audit

| Method | Path | Perm |
|---|---|---|
| GET | `/audit` | audit:read | filters: `entity, entityId, actorUserId, action, from, to` |

## 13. System

| Method | Path |
|---|---|
| GET | `/healthz` | liveness |
| GET | `/readyz`  | readiness (DB+Redis) |
| GET | `/version` | build info |

## 14. Validation

Every endpoint validates input via a Zod schema in `packages/shared/schemas/*` shared with the web client. Example:

```ts
export const HireApplicantBody = z.object({
  applicationId: z.string().uuid(),
  designation: z.string().min(2),
  startDate: z.coerce.date(),
});
```
