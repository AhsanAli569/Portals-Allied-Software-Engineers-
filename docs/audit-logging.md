# Audit Logging

Append-only, tamper-evident, queryable record of every privileged action.

## 1. What Gets Audited

**Always:**
- Auth events: `LOGIN_SUCCESS`, `LOGIN_FAILURE`, `LOGOUT`, `REFRESH`, `PASSWORD_CHANGE`, `PASSWORD_RESET`.
- User lifecycle: `USER_CREATED`, `USER_UPDATED`, `USER_DEACTIVATED`, `ROLE_CHANGED`.
- ID allocation: `ROLL_ALLOCATED`, `EMPLOYEE_ID_ALLOCATED`.
- Applicant lifecycle: status changes, hire.
- Attendance: `ATTENDANCE_MARKED`, `ATTENDANCE_MODIFIED` (with `editReason`), `ATTENDANCE_OVERRIDE` (CEO).
- Evaluation: `SUBMISSION_GRADED`, `PRESENTATION_EVALUATED`, `EVALUATION_RECOMPUTED`, `EVALUATION_OVERRIDE`.
- Certificate: `CERTIFICATE_ISSUED`, `CERTIFICATE_REVOKED`.
- Supervision: `SUPERVISOR_ASSIGNED`, `SUPERVISOR_REVOKED`.
- Announcements/tasks: create/update/delete.
- Settings + feature flags: every change.

**Excluded:** read-only GETs (kept in app log only), low-value list endpoints.

## 2. Record Shape

```ts
type AuditLog = {
  id: string;             // ULID for natural ordering
  at: Date;               // server time, UTC
  actorUserId?: string;   // null for system/cron
  actorRole?: Role;
  ip: string;
  userAgent: string;
  action: string;         // e.g. "ATTENDANCE_MODIFIED"
  entity: string;         // e.g. "AttendanceRecord"
  entityId: string;
  before?: Json;          // snapshot pre-change (diffed)
  after?: Json;           // snapshot post-change
  meta?: Json;            // reason, requestId, traceId
};
```

PII minimization: passwords/OTP/tokens never stored; redaction filter applied to `before/after`.

## 3. Capture Mechanism

Two complementary mechanisms:

### 3.1 Service-level `AuditService.record(...)`
Called explicitly inside domain services where business meaning is known (preferred — produces high-quality entries with proper `entity` + diffs).

```ts
await AuditService.record({
  actor, action: 'ATTENDANCE_MODIFIED',
  entity: 'AttendanceRecord', entityId: rec.id,
  before, after, meta: { reason },
});
```

### 3.2 Middleware fallback
`auditLogger` middleware (after-response) records generic entries for mutating routes that didn't explicitly audit (action = `HTTP_<METHOD>_<ROUTE>`). Serves as a safety net.

## 4. Storage & Performance

- Table `AuditLog` partitioned **monthly** by `at` (PostgreSQL native partitioning).
- BRIN index on `at`, btree on `(entity, entityId)`, btree on `(actorUserId, at)`.
- Writes batched through BullMQ `audit.flush` queue (in-memory buffer → bulk insert every 250 ms or 500 records).
- Retention: **24 months** hot, then exported to cold storage (S3 parquet) and pruned. Configurable.

## 5. Integrity

- Append-only via DB role permissions (`audit_writer` can INSERT only; no UPDATE/DELETE).
- Optional **hash chain**: each row stores `prevHash` + `rowHash = sha256(prevHash || canonical(row))` for tamper detection; verifier job runs nightly.

## 6. Access

- `GET /api/v1/audit` — CEO full, Director read-only.
- Filters: `entity`, `entityId`, `actorUserId`, `action`, `from`, `to`, pagination.
- UI in CEO and Director portals: searchable table + detail drawer showing before/after JSON diff.

## 7. Correlation

- Every request gets `requestId` (ULID) injected by `requestId` middleware and propagated to:
  - response header `X-Request-Id`
  - pino logs
  - audit `meta.requestId`
- `traceId` from OpenTelemetry context when enabled.

## 8. Examples

### CEO modifies attendance
```json
{
  "action":"ATTENDANCE_OVERRIDE",
  "entity":"AttendanceRecord","entityId":"…",
  "actorUserId":"…","actorRole":"CEO",
  "before":{"status":"ABSENT"},
  "after":{"status":"PRESENT"},
  "meta":{"reason":"Approved leave correction","requestId":"…"}
}
```

### Hire (creates user + allocates ID)
Two linked entries with same `requestId`:
1. `USER_CREATED` on `User`.
2. `ROLL_ALLOCATED` on `IdentityAllocation` with `meta.value="16112005"`.

## 9. Alerts

- Repeated `LOGIN_FAILURE` (>5/min/email) → notification to HR.
- Any `EVALUATION_OVERRIDE` or `ATTENDANCE_OVERRIDE` → notification to Director.
- Hash-chain mismatch from verifier → ops alert + email to CEO.
