import { prisma } from "../db/prisma.js";
import { AttendanceService } from "./AttendanceService.js";
import { ResultsPublicationService } from "./ResultsPublicationService.js";

/**
 * Canonical evaluation formula (single source of truth).
 *
 *  Attendance        = 20   (present_working_days / total_working_days_to_date) * 20
 *  Assignments       = 70   proportion of marks earned across graded submissions
 *  Presentation      = 10   (Phase 3+ — defaults to 0)
 *  Total             = sum, max 100
 *
 *  Fail if attendance% < 70  OR  totalMarks < 60.
 *  Certificate eligible iff (attendance% ≥ 70 AND totalMarks ≥ 60 AND program ended).
 *
 * IN_PROGRESS until program endDate has passed; UI must treat IN_PROGRESS interns as not-yet-final.
 */

const ATTENDANCE_WEIGHT = 20;
const ASSIGNMENTS_WEIGHT = 70;
const PRESENTATION_WEIGHT = 10;
const ATTENDANCE_THRESHOLD_PCT = 70;
const PASS_TOTAL = 60;

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export const EvaluationService = {
  async recomputeAssignmentsComponent(internId: string): Promise<{
    assignmentsScore: number;
    earned: number;
    total: number;
  }> {
    const graded = await prisma.submission.findMany({
      where: { internId, status: "GRADED", marks: { not: null } },
      include: { assignment: true },
    });
    let earned = 0;
    let total = 0;
    for (const s of graded) {
      earned += Number(s.marks ?? 0);
      total += Number(s.assignment.maxMarks);
    }
    const assignmentsScore = total > 0 ? round2((earned / total) * ASSIGNMENTS_WEIGHT) : 0;
    return { assignmentsScore, earned: round2(earned), total: round2(total) };
  },

  async recomputeAttendanceComponent(internId: string) {
    const s = await AttendanceService.computeSummary(internId);
    // present / workingDays * 20
    const attendanceScore = s.workingDays > 0 ? round2((s.presentDays / s.workingDays) * ATTENDANCE_WEIGHT) : 0;
    return { ...s, attendanceScore };
  },

  async getSnapshot(internId: string, opts: { viewerRole?: "INTERN" | "OTHER" } = {}) {
    const [assignments, attendance, presentation] = await Promise.all([
      this.recomputeAssignmentsComponent(internId),
      this.recomputeAttendanceComponent(internId),
      prisma.presentationEvaluation.findUnique({ where: { internId } }),
    ]);
    // Presentation: 0–10 scaled directly to the 10-mark component.
    const presentationRaw = presentation ? Number(presentation.score) : 0;
    const presentationScore = round2(Math.max(0, Math.min(10, presentationRaw)));

    const totalMarks = round2(attendance.attendanceScore + assignments.assignmentsScore + presentationScore);

    const intern = await prisma.internProfile.findUnique({
      where: { id: internId },
      select: { endDate: true },
    });
    const programEnded = !!(intern?.endDate && intern.endDate < new Date());

    const attendancePass = attendance.attendancePct >= ATTENDANCE_THRESHOLD_PCT;
    const totalPass = totalMarks >= PASS_TOTAL;

    let status: "IN_PROGRESS" | "PASS" | "FAIL";
    if (!programEnded) status = "IN_PROGRESS";
    else status = attendancePass && totalPass ? "PASS" : "FAIL";

    const publication = await ResultsPublicationService.getActive();
    const published = !!publication;

    // Intern view is gated by the CEO's "results day" publication. Until then, hide
    // the headline number, final pass/fail, and certificate eligibility — show only
    // a neutral IN_PROGRESS state and per-component breakdowns.
    const hide = opts.viewerRole === "INTERN" && !published;

    return {
      internId,
      attendanceScore: attendance.attendanceScore,
      assignmentsScore: assignments.assignmentsScore,
      presentationScore: hide ? null : presentationScore,
      totalMarks: hide ? null : totalMarks,
      status: hide ? "IN_PROGRESS" : status,
      certificateEligible: hide ? false : status === "PASS",
      resultsPublished: published,
      announcement: publication
        ? {
            publishedAt: publication.publishedAt,
            message: publication.message,
          }
        : null,
      thresholds: {
        attendancePct: ATTENDANCE_THRESHOLD_PCT,
        passTotal: PASS_TOTAL,
      },
      breakdown: {
        attendance: {
          workingDays: attendance.workingDays,
          presentDays: attendance.presentDays,
          absentDays: attendance.absentDays,
          leaveDays: attendance.leaveDays,
          pendingDays: attendance.pendingDays,
          lockedDays: attendance.lockedDays,
          attendancePct: attendance.attendancePct,
          weight: ATTENDANCE_WEIGHT,
          pass: attendancePass,
        },
        assignments: {
          earned: assignments.earned,
          total: assignments.total,
          weight: ASSIGNMENTS_WEIGHT,
        },
        presentation: {
          score: presentationScore,
          recorded: !!presentation,
          weight: PRESENTATION_WEIGHT,
        },
      },
    };
  },
};
