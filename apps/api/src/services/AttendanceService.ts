import type { AttendanceMark, AttendanceSource, Role } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { AuditService } from "./AuditService.js";
import { NotificationService } from "./NotificationService.js";
import { badRequest, conflict, forbidden, notFound } from "../utils/errors.js";

/**
 * Attendance — Phase 3 (single source of truth).
 *
 * Working-day calendar
 *   - For each intern, working days = weekdays (Mon–Fri) between InternProfile.startDate
 *     (inclusive) and min(today, endDate) (inclusive).
 *
 * Status (computed for any (internId, date)):
 *   - MARKED  — a row exists
 *   - PENDING — no row AND date ∈ working days AND (today − date) ≤ PENDING_WINDOW_DAYS
 *   - LOCKED  — no row AND older than the window (supervisor cannot mark)
 *
 * Rules enforced here:
 *   - Future dates can NEVER be marked.
 *   - Supervisors only fill PENDING rows (≤7d old); already-marked rows are immutable to them.
 *   - CEO and AUTOMATION may create or modify any row via override().
 *   - Every mutation writes to AuditLog with before/after.
 */

export const PENDING_WINDOW_DAYS = 7;

// ---------- date helpers (date-only, UTC midnight) ----------
function toUtcDate(input: Date | string): Date {
  const d = typeof input === "string" ? new Date(input + "T00:00:00Z") : new Date(input);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
function todayUtc(): Date {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x;
}
function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function isWeekend(d: Date): boolean {
  const day = d.getUTCDay();
  return day === 0 || day === 6;
}
function diffDays(a: Date, b: Date): number {
  return Math.round((a.getTime() - b.getTime()) / 86_400_000);
}

/** Enumerate working days between [from, to] inclusive, skipping weekends. */
function workingDays(from: Date, to: Date): Date[] {
  const out: Date[] = [];
  if (to < from) return out;
  for (let d = new Date(from); d <= to; d = addDays(d, 1)) {
    if (!isWeekend(d)) out.push(new Date(d));
  }
  return out;
}

export type AttendanceStatus = "PENDING" | "MARKED" | "LOCKED";

export type AttendanceCellDTO = {
  internId: string;
  date: string;
  status: AttendanceStatus;
  mark: AttendanceMark | null;
  source: AttendanceSource | null;
  markedAt: string | null;
  note: string | null;
  /** Can a supervisor act on this cell? (false for MARKED and LOCKED) */
  supervisorCanEdit: boolean;
};

export type SupervisorInternBlock = {
  internId: string;
  rollNumber: string;
  firstName: string;
  lastName: string;
  programTrack: string;
  /** Today's cell (PENDING / MARKED / LOCKED). Marked cells exposed only as a count, mark hidden. */
  today: AttendanceCellDTO | null;
  /** Pending working days strictly before today, within the 7-day window, oldest → newest. */
  pending: AttendanceCellDTO[];
};

export type SupervisorBoardDTO = {
  today: string;
  pendingWindowDays: number;
  interns: SupervisorInternBlock[];
};

function deriveStatus(opts: { recordExists: boolean; date: Date; today: Date }): AttendanceStatus {
  if (opts.recordExists) return "MARKED";
  const age = diffDays(opts.today, opts.date);
  if (age <= PENDING_WINDOW_DAYS) return "PENDING";
  return "LOCKED";
}

function cellFromRecord(r: { internId: string; date: Date; mark: AttendanceMark; source: AttendanceSource; markedAt: Date; note: string | null }): AttendanceCellDTO {
  return {
    internId: r.internId,
    date: isoDate(r.date),
    status: "MARKED",
    mark: r.mark,
    source: r.source,
    markedAt: r.markedAt.toISOString(),
    note: r.note,
    supervisorCanEdit: false,
  };
}
function pendingCell(internId: string, date: Date, today: Date): AttendanceCellDTO {
  const status = deriveStatus({ recordExists: false, date, today });
  return {
    internId,
    date: isoDate(date),
    status,
    mark: null,
    source: null,
    markedAt: null,
    note: null,
    supervisorCanEdit: status === "PENDING",
  };
}

export const AttendanceService = {
  PENDING_WINDOW_DAYS,
  isoDate,

  /**
   * Supervisor board: for each active intern under this supervisor, return TODAY (if working day)
   * plus all PENDING days in the 7-day backdate window.
   * Already-marked previous days are NEVER exposed to the supervisor.
   */
  async getSupervisorBoard(supervisorUserId: string): Promise<SupervisorBoardDTO> {
    const sup = await prisma.employeeProfile.findUnique({
      where: { userId: supervisorUserId },
      select: { id: true },
    });
    if (!sup) throw notFound("Supervisor profile not found");

    const supervisions = await prisma.supervision.findMany({
      where: { supervisorId: sup.id, endedAt: null },
      select: { intern: true },
    });

    const today = todayUtc();
    const windowStart = addDays(today, -PENDING_WINDOW_DAYS);

    const blocks: SupervisorInternBlock[] = [];
    for (const { intern } of supervisions) {
      const start = toUtcDate(intern.startDate);
      const end = intern.endDate ? toUtcDate(intern.endDate) : today;
      const effectiveEnd = end < today ? end : today;

      const allRecent = await prisma.attendanceRecord.findMany({
        where: {
          internId: intern.id,
          date: { gte: windowStart, lte: effectiveEnd },
        },
        select: { date: true },
      });
      const markedSet = new Set(allRecent.map((r) => isoDate(r.date)));

      // Today
      let todayCell: AttendanceCellDTO | null = null;
      if (today >= start && today <= (intern.endDate ? toUtcDate(intern.endDate) : today) && !isWeekend(today)) {
        todayCell = markedSet.has(isoDate(today))
          ? { internId: intern.id, date: isoDate(today), status: "MARKED", mark: null, source: null, markedAt: null, note: null, supervisorCanEdit: false }
          : pendingCell(intern.id, today, today);
      }

      // Pending: previous working days within window, no record present
      const lowerBound = windowStart > start ? windowStart : start;
      const previousDays = workingDays(lowerBound, addDays(today, -1));
      const pending = previousDays
        .filter((d) => !markedSet.has(isoDate(d)))
        .map((d) => pendingCell(intern.id, d, today))
        .filter((c) => c.status === "PENDING")
        .sort((a, b) => (a.date < b.date ? -1 : 1));

      blocks.push({
        internId: intern.id,
        rollNumber: intern.rollNumber,
        firstName: intern.firstName,
        lastName: intern.lastName,
        programTrack: intern.programTrack,
        today: todayCell,
        pending,
      });
    }

    return {
      today: isoDate(today),
      pendingWindowDays: PENDING_WINDOW_DAYS,
      interns: blocks,
    };
  },

  /**
   * Supervisor: mark an unmarked date for an intern.
   * Throws on: not-supervised, future date, weekend, already-marked, > window old (LOCKED).
   */
  async supervisorMark(opts: {
    supervisorUserId: string;
    actorRole: Role;
    internId: string;
    date: string;
    mark: AttendanceMark;
    note?: string;
    ip?: string;
    userAgent?: string;
  }) {
    const today = todayUtc();
    const date = toUtcDate(opts.date);

    if (date > today) throw badRequest("Future attendance cannot be marked");
    if (isWeekend(date)) throw badRequest("Weekends are not working days");

    const sup = await prisma.employeeProfile.findUnique({
      where: { userId: opts.supervisorUserId },
      select: { id: true },
    });
    if (!sup) throw notFound("Supervisor profile not found");

    const supervision = await prisma.supervision.findFirst({
      where: { supervisorId: sup.id, internId: opts.internId, endedAt: null },
    });
    if (!supervision) throw forbidden("You are not the active supervisor for this intern");

    const intern = await prisma.internProfile.findUnique({ where: { id: opts.internId } });
    if (!intern) throw notFound("Intern not found");
    if (date < toUtcDate(intern.startDate)) throw badRequest("Date precedes intern start date");
    if (intern.endDate && date > toUtcDate(intern.endDate)) throw badRequest("Date is after intern end date");

    const age = diffDays(today, date);
    if (age > PENDING_WINDOW_DAYS) {
      throw forbidden(
        `Attendance is locked after ${PENDING_WINDOW_DAYS} days. Contact CEO or Automation to override.`,
      );
    }

    const existing = await prisma.attendanceRecord.findUnique({
      where: { internId_date: { internId: opts.internId, date } },
    });
    if (existing) {
      throw conflict("Attendance already marked — supervisors cannot modify it");
    }

    const source: AttendanceSource = age === 0 ? "SUPERVISOR_MARK" : "SUPERVISOR_BACKDATE";

    const created = await prisma.attendanceRecord.create({
      data: {
        internId: opts.internId,
        date,
        mark: opts.mark,
        source,
        markedByUserId: opts.supervisorUserId,
        note: opts.note ?? null,
      },
    });

    await AuditService.record({
      actorUserId: opts.supervisorUserId,
      actorRole: opts.actorRole,
      ip: opts.ip,
      userAgent: opts.userAgent,
      action: age === 0 ? "ATTENDANCE_MARKED" : "ATTENDANCE_BACKDATED",
      entity: "AttendanceRecord",
      entityId: created.id,
      before: null,
      after: { internId: opts.internId, date: isoDate(date), mark: opts.mark, source },
      meta: { window: "supervisor", ageDays: age },
    });

    // Notify the intern only when the mark is "bad news" (ABSENT) —
    // PRESENT/LEAVE marks would create excessive noise. The intern can always
    // pull their full history from /intern/attendance.
    if (opts.mark === "ABSENT") {
      const intern = await prisma.internProfile.findUnique({
        where: { id: opts.internId },
        select: { userId: true },
      });
      if (intern) {
        await NotificationService.notify({
          userId: intern.userId,
          kind: "ATTENDANCE_MARKED",
          title: `Marked ${opts.mark} for ${isoDate(date)}`,
          body: opts.note
            ? `Your supervisor marked you ${opts.mark.toLowerCase()} for ${isoDate(date)}. Note: ${opts.note}`
            : `Your supervisor marked you ${opts.mark.toLowerCase()} for ${isoDate(date)}.`,
          href: "/intern/attendance",
          data: { date: isoDate(date), mark: opts.mark },
        });
      }
    }

    return cellFromRecord(created);
  },

  /**
   * CEO / Automation override — may create OR modify any row, including LOCKED rows.
   * Future dates still rejected.
   */
  async override(opts: {
    actorUserId: string;
    actorRole: Role;
    internId: string;
    date: string;
    mark: AttendanceMark;
    note: string;
    ip?: string;
    userAgent?: string;
  }) {
    if (opts.actorRole !== "CEO" && opts.actorRole !== "AUTOMATION") {
      throw forbidden("Only CEO or Automation may override attendance");
    }
    const today = todayUtc();
    const date = toUtcDate(opts.date);
    if (date > today) throw badRequest("Future attendance cannot be marked");

    const intern = await prisma.internProfile.findUnique({ where: { id: opts.internId } });
    if (!intern) throw notFound("Intern not found");

    const existing = await prisma.attendanceRecord.findUnique({
      where: { internId_date: { internId: opts.internId, date } },
    });

    let saved;
    if (existing) {
      saved = await prisma.attendanceRecord.update({
        where: { id: existing.id },
        data: {
          mark: opts.mark,
          source: "OVERRIDE",
          markedByUserId: opts.actorUserId,
          markedAt: new Date(),
          note: opts.note,
        },
      });
    } else {
      saved = await prisma.attendanceRecord.create({
        data: {
          internId: opts.internId,
          date,
          mark: opts.mark,
          source: "OVERRIDE",
          markedByUserId: opts.actorUserId,
          note: opts.note,
        },
      });
    }

    await AuditService.record({
      actorUserId: opts.actorUserId,
      actorRole: opts.actorRole,
      ip: opts.ip,
      userAgent: opts.userAgent,
      action: existing ? "ATTENDANCE_OVERRIDDEN" : "ATTENDANCE_OVERRIDE_CREATED",
      entity: "AttendanceRecord",
      entityId: saved.id,
      before: existing
        ? { mark: existing.mark, source: existing.source, markedByUserId: existing.markedByUserId, note: existing.note }
        : null,
      after: { mark: saved.mark, source: saved.source, markedByUserId: saved.markedByUserId, note: saved.note },
      meta: { date: isoDate(date), reason: opts.note },
    });

    return cellFromRecord(saved);
  },

  /**
   * Full history for an intern — visible to CEO / Automation / Director / HR / the intern themselves.
   * Supervisors are forbidden from this endpoint by RBAC (per spec: marked attendance not visible to supervisor).
   */
  async listForIntern(internId: string) {
    const rows = await prisma.attendanceRecord.findMany({
      where: { internId },
      orderBy: { date: "desc" },
    });
    return rows.map(cellFromRecord);
  },

  /**
   * Compute attendance KPIs for an intern up to today. Used by EvaluationService.
   */
  async computeSummary(internId: string): Promise<{
    workingDays: number;
    markedDays: number;
    presentDays: number;
    absentDays: number;
    leaveDays: number;
    pendingDays: number;
    lockedDays: number;
    attendancePct: number; // present / workingDays * 100
  }> {
    const intern = await prisma.internProfile.findUnique({ where: { id: internId } });
    if (!intern) throw notFound("Intern not found");

    const today = todayUtc();
    const start = toUtcDate(intern.startDate);
    const end = intern.endDate ? toUtcDate(intern.endDate) : today;
    const upper = end < today ? end : today;

    const all = workingDays(start, upper);
    const total = all.length;

    const records = await prisma.attendanceRecord.findMany({
      where: { internId, date: { gte: start, lte: upper } },
      select: { date: true, mark: true },
    });
    const marked = records.length;
    let present = 0, absent = 0, leave = 0;
    for (const r of records) {
      if (r.mark === "PRESENT") present++;
      else if (r.mark === "ABSENT") absent++;
      else if (r.mark === "LEAVE") leave++;
    }

    const markedSet = new Set(records.map((r) => isoDate(r.date)));
    let pending = 0, locked = 0;
    for (const d of all) {
      if (markedSet.has(isoDate(d))) continue;
      const age = diffDays(today, d);
      if (age <= PENDING_WINDOW_DAYS) pending++;
      else locked++;
    }

    const attendancePct = total > 0 ? Math.round((present / total) * 10000) / 100 : 0;
    return {
      workingDays: total,
      markedDays: marked,
      presentDays: present,
      absentDays: absent,
      leaveDays: leave,
      pendingDays: pending,
      lockedDays: locked,
      attendancePct,
    };
  },

  /** Helper used by the dedicated CEO/Automation queue page. */
  async listLocked() {
    const today = todayUtc();
    const cutoff = addDays(today, -PENDING_WINDOW_DAYS - 1);
    const interns = await prisma.internProfile.findMany({
      select: { id: true, rollNumber: true, firstName: true, lastName: true, startDate: true, endDate: true },
    });
    const out: { internId: string; rollNumber: string; firstName: string; lastName: string; dates: string[] }[] = [];
    for (const i of interns) {
      const start = toUtcDate(i.startDate);
      const end = i.endDate ? toUtcDate(i.endDate) : today;
      const upper = end < cutoff ? end : cutoff;
      const candidates = workingDays(start, upper);
      if (candidates.length === 0) continue;
      const rows = await prisma.attendanceRecord.findMany({
        where: { internId: i.id, date: { gte: start, lte: upper } },
        select: { date: true },
      });
      const marked = new Set(rows.map((r) => isoDate(r.date)));
      const locked = candidates.map(isoDate).filter((d) => !marked.has(d));
      if (locked.length > 0) {
        out.push({
          internId: i.id,
          rollNumber: i.rollNumber,
          firstName: i.firstName,
          lastName: i.lastName,
          dates: locked,
        });
      }
    }
    return out;
  },
};
