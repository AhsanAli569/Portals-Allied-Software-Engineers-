# Database Schema — Prisma / PostgreSQL

> Authoritative schema sketch. Final `schema.prisma` is generated from this in Phase 0.

## 1. Conventions

- All tables: `id` UUID v7 primary key, `createdAt`, `updatedAt`.
- Soft-delete via `deletedAt` only where business-justified (Users, Applicants, Submissions).
- Monetary/score fields: `Decimal(6,2)`.
- Enums declared in Prisma; exported via `packages/shared`.

## 2. Enums

```prisma
enum Role {
  CEO
  DIRECTOR
  ADMIN_HR
  AUTOMATION
  SUPERVISOR
  INTERN
  APPLICANT          // career portal pre-employment
}

enum ApplicationType   { INTERN EMPLOYEE }
enum ApplicationStatus { SUBMITTED UNDER_REVIEW SHORTLISTED INTERVIEW_SCHEDULED REJECTED HIRED }
enum AttendanceStatus  { PRESENT ABSENT LATE LEAVE HOLIDAY }
enum AssignmentStatus  { DRAFT PUBLISHED CLOSED }
enum SubmissionStatus  { PENDING SUBMITTED LATE GRADED RESUBMIT }
enum EvaluationStatus  { IN_PROGRESS PASSED FAILED INCOMPLETE }
enum NotificationKind  { INFO SUCCESS WARNING ERROR ANNOUNCEMENT TASK }
enum AnnouncementScope { PUBLIC ROLE USER }      // private announcements use USER
enum CertificateStatus { NOT_ELIGIBLE ELIGIBLE ISSUED REVOKED }
```

## 3. Core Identity

### User
- `id` UUID
- `email` unique, citext
- `passwordHash`
- `role` Role
- `isActive` Boolean
- `mustChangePassword` Boolean
- `lastLoginAt` DateTime?
- `createdByUserId` FK → User
- Relations: `internProfile?`, `employeeProfile?`, `refreshTokens[]`

### RefreshToken
- `id`, `userId`, `tokenHash`, `userAgent`, `ip`, `expiresAt`, `revokedAt?`

### IdentitySequence  *(monotonic counters; no recycling)*
| key | nextValue | startedAt |
|---|---|---|
| INTERN_ROLL | 16112005 | … |
| EMPLOYEE_ID | 18032005 | … |

Allocations served via `SELECT … FOR UPDATE` inside transaction; never decremented. Allocated values written to `IdentityAllocation(key, value, ownerUserId, createdAt)` for audit and recovery.

## 4. Profiles

### EmployeeProfile
- `id`, `userId` unique
- `employeeId` String unique (e.g. `18032005`+)
- `firstName`, `lastName`, `fatherName`, `cnic` unique, `dob`, `mobile`
- `designation`, `department`, `joinedAt`
- `supervisorId` FK → EmployeeProfile? (for managing supervisor chains)

### InternProfile
- `id`, `userId` unique
- `rollNumber` String unique (e.g. `16112005`+)
- `firstName`, `lastName`, `fatherName`, `cnic` unique, `dob`, `mobile`
- `programTrack`, `startDate`, `endDate`
- `supervisorId` FK → EmployeeProfile  (the supervisor; max 50 enforced in service)
- `evaluationStatus` EvaluationStatus default IN_PROGRESS
- `certificateStatus` CertificateStatus default NOT_ELIGIBLE

## 5. Career Portal

### Applicant   *(separate identity, no portal access beyond career)*
- `id`, `email` unique citext, `passwordHash`
- `name`, `fatherName`, `cnic` unique, `dob`, `mobile`
- `emailVerifiedAt` DateTime?
- `profileCompleted` Boolean

### OtpToken
- `id`, `applicantId`, `codeHash`, `purpose` (EMAIL_VERIFY|PASSWORD_RESET), `expiresAt`, `consumedAt?`, `attempts`.

### ApplicantDocument
- `id`, `applicantId`, `kind` (CV|CERTIFICATE|OTHER), `fileKey`, `fileName`, `mimeType`, `size`.

### Application
- `id`, `applicantId`, `type` ApplicationType, `position` String
- `coverLetter` Text?, `status` ApplicationStatus default SUBMITTED
- `reviewedByUserId` FK → User?, `reviewNote`
- `interviewAt` DateTime?

## 6. Org & Assignments

### Supervision   *(snapshot of supervisor↔intern; enforced ≤50 active per supervisor)*
- `id`, `supervisorId` FK → EmployeeProfile, `internId` FK → InternProfile
- `assignedByUserId` FK → User
- `startedAt`, `endedAt?`
- Unique `(supervisorId, internId, endedAt IS NULL)`

### Assignment
- `id`, `title`, `description`, `createdByUserId` (supervisor or director)
- `audience` enum {INTERN_INDIVIDUAL, INTERN_GROUP, ALL_INTERNS}
- `maxMarks` Decimal(6,2) default 100
- `dueAt`, `status` AssignmentStatus

### AssignmentTarget
- `assignmentId`, `internId` (composite PK) — defines who must submit

### Submission
- `id`, `assignmentId`, `internId`, `fileKey?`, `text?`, `submittedAt`
- `status` SubmissionStatus, `marks` Decimal(6,2)?, `feedback` Text?
- `gradedByUserId?`, `gradedAt?`
- Unique `(assignmentId, internId)` (latest version; history in `SubmissionHistory`)

## 7. Attendance  *(authority = Automation/CEO)*

### AttendanceRecord
- `id`, `internId` FK → InternProfile
- `date` Date
- `status` AttendanceStatus
- `markedByUserId` FK → User
- `editedByUserId?`, `editReason?`
- Unique `(internId, date)`

### AttendanceSummary  *(materialized rollup, refreshed by service)*
- `internId` PK, `presentDays`, `absentDays`, `lateDays`, `leaveDays`, `totalWorkingDays`
- `percentage` Decimal(5,2)
- `meetsThreshold` Boolean  (computed: percentage ≥ 70)
- `updatedAt`

## 8. Evaluation

### EvaluationComponent  *(per-intern aggregated by service)*
- `internId` PK
- `attendanceScore` Decimal(5,2)     // out of 20
- `assignmentsScore` Decimal(5,2)    // out of 70
- `presentationScore` Decimal(5,2)   // out of 10
- `totalMarks` Decimal(5,2)          // sum, max 100
- `status` EvaluationStatus
- `certificateEligible` Boolean
- `computedAt`

### PresentationEvaluation
- `id`, `internId`, `evaluatedByUserId`, `score` Decimal(5,2), `notes`, `evaluatedAt`

### Certificate
- `id`, `internId` unique, `serialNo` unique, `issuedByUserId`, `issuedAt`, `fileKey`, `status` CertificateStatus

## 9. Communications

### Announcement
- `id`, `authorUserId`, `title`, `body`
- `scope` AnnouncementScope
- `roleTarget` Role? (when scope=ROLE)
- `userTarget` UserId? (when scope=USER — private, CEO only)
- `publishedAt`, `expiresAt?`

### Task    *(director-created action items)*
- `id`, `title`, `description`, `assignerUserId`, `assigneeUserId`, `dueAt`, `status`, `priority`

### Notification
- `id`, `userId`, `kind` NotificationKind, `title`, `body`, `link?`, `readAt?`, `createdAt`

## 10. Audit

### AuditLog  *(append-only; partitioned monthly)*
- `id`, `at`, `actorUserId?`, `actorRole?`, `ip`, `userAgent`, `action`, `entity`, `entityId`, `before` JSONB?, `after` JSONB?, `meta` JSONB?

Indexes: `(entity, entityId)`, `(actorUserId, at)`, `(action, at)`.

## 11. System

### Setting  (key/value JSONB)
### FeatureFlag  (key, enabled, rolloutPct, audienceJson)
### EmailLog   (to, subject, template, payload, status, providerId, error?, sentAt)

## 12. Indexing Highlights

- `User.email` unique.
- `InternProfile.rollNumber` unique; `EmployeeProfile.employeeId` unique.
- `AttendanceRecord(internId, date)` unique + composite index on `(date)`.
- `Submission(assignmentId, internId)` unique.
- `Supervision` partial unique on active rows: `WHERE ended_at IS NULL`.
- `AuditLog(at)` BRIN; `(entity, entityId)` btree.

## 13. ID Generation Algorithm

```ts
// IdentityService.allocate(key)
await prisma.$transaction(async (tx) => {
  const row = await tx.identitySequence.findUnique({ where: { key }, /* FOR UPDATE */ });
  const value = row.nextValue;
  await tx.identitySequence.update({ where: { key }, data: { nextValue: value + 1 } });
  await tx.identityAllocation.create({ data: { key, value, ownerUserId } });
  return value.toString();
});
```

Seeds:
- `INTERN_ROLL.nextValue = 16112005`
- `EMPLOYEE_ID.nextValue = 18032005`
