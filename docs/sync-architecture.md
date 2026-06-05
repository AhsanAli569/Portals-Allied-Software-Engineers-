# Sync Architecture — Single Source of Truth

Goal: every portal sees the same numbers, computed once on the backend, propagated in realtime.

## 1. Principles

1. **Backend computes, frontend renders.** No score/percentage math in the web app.
2. **One write path per fact.** Attendance writes via `AttendanceService`. Submission grading via `EvaluationService`. Direct DB writes from controllers are forbidden.
3. **Recompute on event.** Whenever an input changes, the relevant materialized rollup is refreshed.
4. **Realtime push + cache invalidation.** Clients receive socket events and TanStack Query invalidates affected keys.

## 2. Data Flow

```
Mutation (HTTP)
   │
   ▼
Module Controller ──▶ Module Service ──▶ Domain Service (Attendance/Evaluation/…)
                                              │
                            ┌─────────────────┼──────────────────┐
                            ▼                 ▼                  ▼
                    Prisma transaction   Redis cache bust   Event emitted on
                    (writes + rollup)                       bus (Redis pub/sub)
                                                                 │
                                          ┌──────────────────────┼─────────────────────┐
                                          ▼                      ▼                     ▼
                                  Socket.IO rooms        BullMQ workers           AuditService
                                  (notification.new,     (downstream recomputes,  (append-only)
                                   attendance.updated,   email, certificate)
                                   evaluation.updated)
```

## 3. Recompute Triggers

| Change | Triggers |
|---|---|
| `AttendanceRecord` created/updated | `AttendanceService.refreshSummary(internId)` → `EvaluationService.recompute(internId)` |
| `Submission.grade` set | `EvaluationService.recompute(internId)` |
| `PresentationEvaluation` created | `EvaluationService.recompute(internId)` |
| `Supervision` change | Invalidate scoped analytics caches |
| Override (`evaluation:override`) | Recompute + audit "OVERRIDE" |

## 4. Evaluation Formula (canonical)

```ts
const attendanceScore   = clamp((presentDays / totalWorkingDays) * 20, 0, 20);
const meetsAttendance   = (presentDays / totalWorkingDays) >= 0.70;

const assignmentsScore  = clamp(sum(submissions.marks) / sum(submissions.maxMarks) * 70, 0, 70);
const presentationScore = clamp(latestPresentation?.score ?? 0, 0, 10);

const totalMarks        = round2(attendanceScore + assignmentsScore + presentationScore);

const status =
  !meetsAttendance ? 'FAILED'           // attendance < 70 ⇒ Fail + Incomplete + cert not eligible
  : totalMarks < 60 ? 'FAILED'
  : 'PASSED';

const certificateEligible = meetsAttendance && totalMarks >= 60;
```

Stored atomically into `EvaluationComponent` per intern; never derived client-side.

## 5. Realtime Channels

| Event | Payload | Rooms |
|---|---|---|
| `notification.new` | `{id,kind,title,body,link}` | `user:{id}` |
| `attendance.updated` | `{internId, summary}` | `user:{internUserId}`, `supervisor:{supId}`, `role:CEO`, `role:AUTOMATION` |
| `evaluation.updated` | `{internId, component}` | same as above + `role:DIRECTOR` |
| `assignment.new` | `{assignmentId, audience}` | targeted intern rooms |
| `announcement.new` | `{id,scope}` | `role:*` or `user:*` |
| `task.assigned` | `{taskId}` | `user:{assignee}` |

## 6. Client-Side Sync (TanStack Query)

- Each domain has stable query keys (`['evaluation', internId]`, `['attendance','summary',internId]`).
- Socket listeners call `queryClient.invalidateQueries({queryKey})` rather than patching local state, ensuring the next render reads server truth.
- Stale time tuned per resource (analytics 60 s; lists 30 s; mutable detail 0 s).

## 7. Caching (Redis)

- `analytics:overview:role:{role}` — TTL 60 s, busted on relevant events.
- `attendance:summary:{internId}` — written by service after refresh; read-through on GET.
- `evaluation:component:{internId}` — same.
- All cache keys versioned (`v1:`) for safe rollouts.

## 8. Concurrency & Idempotency

- All recompute transactions use **`SELECT … FOR UPDATE`** on the intern's `EvaluationComponent` row.
- Mutation endpoints accept optional `Idempotency-Key` header; stored in Redis 24h.
- Outbox pattern (lightweight): events written to `OutboxEvent` table in same TX, dispatcher worker publishes to socket/bus — guarantees no lost notifications on crash.

## 9. Failure Modes

| Failure | Mitigation |
|---|---|
| Worker crashes mid-recompute | Retried by BullMQ with exponential backoff; idempotent operations |
| Socket disconnect | Client refetches on reconnect via TanStack Query's `refetchOnReconnect` |
| Redis outage | Sockets fall back to single-node; cache misses hit DB; queues pause |
| DB constraint violation | Surfaced as 409 with problem+json |

## 10. Override Semantics

CEO `evaluation:override` writes directly to `EvaluationComponent` with `overrideReason`; subsequent recomputes **respect override flag** until cleared. Audit entry includes before/after.
