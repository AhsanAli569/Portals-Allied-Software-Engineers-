# Notification Architecture

Three delivery channels orchestrated by a single `NotificationService`: **in-app**, **email**, **realtime (socket)**. Optional SMS later.

## 1. Components

```
Caller (controller / service / worker)
        │   NotificationService.notify({ to, kind, template, data, channels })
        ▼
┌──────────────────────────────────────────┐
│         NotificationService              │
│  1. Resolve recipients (users/roles)     │
│  2. Render templates (server-side)       │
│  3. Persist Notification rows            │
│  4. Enqueue email jobs (BullMQ)          │
│  5. Emit socket events                   │
└──────────────────────────────────────────┘
        │                 │
        ▼                 ▼
   BullMQ (email)    Socket.IO (Redis adapter)
        │                 │
        ▼                 ▼
   Email provider    Connected clients
   (SMTP/Resend)     (per-user rooms)
```

## 2. NotificationService API

```ts
notify({
  to: { userIds?: string[]; roles?: Role[]; broadcast?: boolean },
  kind: NotificationKind,
  title: string,
  body: string,
  link?: string,
  channels?: ('inapp'|'email'|'socket')[],   // default ['inapp','socket']
  email?: { template: string; data: Record<string, any> },
  dedupeKey?: string,                          // suppress duplicates within window
});
```

- Resolves recipients via repositories (e.g. `usersByRole`).
- Persists `Notification` rows in a single batched insert.
- Emits `notification.new` per user room.
- Enqueues `email.send` jobs for each recipient if `email` provided.

## 3. Channels

### 3.1 In-App
- Stored in `Notification` table; counted via `GET /notifications?unread=true`.
- Read state per notification (`readAt`).

### 3.2 Realtime (Socket.IO)
- Namespace: default; rooms: `user:{id}`, `role:{ROLE}`.
- Auth handshake validates access token (same JWT as REST).
- Redis adapter so multiple API replicas share rooms.

### 3.3 Email
- Provider abstraction `EmailService` with adapters: `SmtpAdapter`, `ResendAdapter`.
- Templates in `apps/api/src/services/email/templates/` (MJML or React Email).
- Required templates:
  - `otp-email-verify`
  - `application-received` *("Thank you for applying at Allied Software Engineers. Your application has been received and is under review.")*
  - `interview-scheduled`
  - `account-created` (delivers username + temp password securely)
  - `password-reset`
  - `assignment-published`
  - `submission-graded`
  - `announcement-public`
  - `certificate-issued`

- All sends logged to `EmailLog` (status, providerId, error).

## 4. Domain Event → Notification Map

| Event | Recipients | Channels | Template |
|---|---|---|---|
| Applicant registered | applicant | email | `otp-email-verify` |
| Application submitted | applicant + HR role | email + inapp | `application-received` |
| Interview scheduled | applicant | email + inapp | `interview-scheduled` |
| Applicant hired | new user | email | `account-created` |
| User created by HR | new user | email | `account-created` |
| Assignment published | targeted interns | inapp + socket + email | `assignment-published` |
| Submission graded | intern | inapp + socket + email | `submission-graded` |
| Attendance modified by CEO/Automation | intern + supervisor | inapp + socket | — |
| Evaluation status change | intern + supervisor + HR | inapp + socket | — |
| Announcement (public) | all users | inapp + socket + (optional email) | `announcement-public` |
| Announcement (role) | role members | inapp + socket | — |
| Announcement (private, CEO) | target user | inapp + socket + email | — |
| Task assigned | assignee | inapp + socket | — |
| Certificate issued | intern | inapp + email | `certificate-issued` |

## 5. OTP Flow (Career)

1. `/career/register` → create `Applicant`, generate 6-digit OTP, store `OtpToken{codeHash, expiresAt=+10m, attempts=0}`, enqueue email.
2. `/career/otp/verify` → compare hash, decrement attempts on miss, lock after 5; on success set `emailVerifiedAt`.
3. Resend rate-limited: 1/min, 5/hour per email+IP.

## 6. Preferences (future-ready)

`NotificationPreference(userId, channel, category, enabled)` — read by service before dispatch. Defaults: all on. UI later in Phase 5.

## 7. Reliability

- Email and socket emits performed **after DB commit** via Outbox pattern.
- BullMQ retries: 5 attempts, exponential backoff (1m, 5m, 15m, 1h, 6h).
- Failed emails alert via `audit` + ops channel.

## 8. Security

- Tokens (OTP, password-reset) stored hashed (HMAC-SHA256).
- Email rendering escapes user-controlled fields.
- Socket events never include sensitive payloads beyond IDs + summaries; clients fetch detail via API.
