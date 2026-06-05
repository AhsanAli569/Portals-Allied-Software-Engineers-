import { prisma } from "../db/prisma.js";

/**
 * Analytics aggregations (Phase 6).
 *
 * Reads only — pure SQL/Prisma rollups over canonical tables. No caching layer
 * yet; the dashboard pages tolerate 1–2s latency on a few-thousand-row dataset.
 *
 * Permissioning is enforced at the route layer:
 *   - `analytics:read_all`    → CEO / Director / HR (org-wide)
 *   - `analytics:read_scoped` → Supervisor / Intern / Automation (filtered)
 */
export const AnalyticsService = {
  /* ----------------------- Org overview KPIs ------------------------ */

  /**
   * High-level KPI strip for the dashboard. Counts users by role + open
   * applications + active interns + certificates issued + tasks open.
   */
  async overview() {
    const [users, openApps, activeInterns, certsIssued, tasksOpen, supsActive] = await Promise.all([
      prisma.user.groupBy({
        by: ["role"],
        where: { isActive: true, deletedAt: null },
        _count: { _all: true },
      }),
      prisma.application.count({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW", "SHORTLISTED", "INTERVIEW_SCHEDULED"] } } }),
      prisma.internProfile.count({ where: { user: { isActive: true } } }),
      prisma.certificate.count({ where: { status: "ISSUED" } }),
      prisma.task.count({ where: { archivedAt: null, status: { notIn: ["DONE", "CANCELLED"] } } }),
      prisma.supervision.count({ where: { endedAt: null } }),
    ]);

    const usersByRole = users.reduce<Record<string, number>>((acc, row) => {
      acc[row.role] = row._count._all;
      return acc;
    }, {});

    return {
      usersByRole,
      openApplicants: openApps,
      activeInterns,
      certificatesIssued: certsIssued,
      tasksOpen: tasksOpen,
      activeSupervisions: supsActive,
    };
  },

  /* --------------------- Cohort throughput (last 12 months) ----------- */

  /**
   * Monthly buckets for the last 12 months: applicants received vs. interns
   * onboarded vs. certificates issued. Used to draw a small bar chart.
   */
  async cohortThroughput() {
    const months = monthSeries(12);
    const since = months[0].start;

    const [apps, interns, certs] = await Promise.all([
      prisma.applicant.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true },
      }),
      prisma.internProfile.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true },
      }),
      prisma.certificate.findMany({
        where: { issuedAt: { gte: since }, status: "ISSUED" },
        select: { issuedAt: true },
      }),
    ]);

    return months.map(({ start, end, label }) => ({
      label,
      applicants: countInRange(apps, "createdAt", start, end),
      internsOnboarded: countInRange(interns, "createdAt", start, end),
      certificatesIssued: countInRange(certs, "issuedAt", start, end),
    }));
  },

  /* ------------------------ Attendance heatmap ------------------------ */

  /**
   * Per-weekday × mark counts across all interns over the given window.
   * Renders as a small 5x3 heatmap (Mon–Fri × PRESENT/ABSENT/LATE).
   */
  async attendanceHeatmap(opts: { sinceDays?: number } = {}) {
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - (opts.sinceDays ?? 30));

    const rows = await prisma.attendanceRecord.findMany({
      where: { date: { gte: since } },
      select: { date: true, mark: true },
    });

    const grid: Record<string, Record<string, number>> = {};
    for (const day of ["Mon", "Tue", "Wed", "Thu", "Fri"]) {
      grid[day] = { PRESENT: 0, ABSENT: 0, LATE: 0, LEAVE: 0 };
    }
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    for (const r of rows) {
      const d = dayNames[r.date.getUTCDay()];
      if (grid[d]) grid[d][r.mark] = (grid[d][r.mark] ?? 0) + 1;
    }
    return grid;
  },

  /* ------------------- Evaluation distribution (buckets) -------------- */

  /**
   * Histogram of intern total marks. Buckets: 0-39 / 40-59 / 60-69 / 70-79 / 80-89 / 90-100.
   * Computed live by re-running EvaluationService for every active intern —
   * acceptable at the current scale (a few hundred interns at most).
   */
  async evaluationDistribution() {
    const { EvaluationService } = await import("./EvaluationService.js");
    const interns = await prisma.internProfile.findMany({
      where: { user: { isActive: true } },
      select: { id: true },
    });
    const buckets = [0, 0, 0, 0, 0, 0]; // <40, 40-59, 60-69, 70-79, 80-89, 90-100
    for (const i of interns) {
      const snap = await EvaluationService.getSnapshot(i.id);
      const total = Number(snap.totalMarks ?? 0);
      let idx: number;
      if (total < 40) idx = 0;
      else if (total < 60) idx = 1;
      else if (total < 70) idx = 2;
      else if (total < 80) idx = 3;
      else if (total < 90) idx = 4;
      else idx = 5;
      buckets[idx]++;
    }
    return {
      labels: ["0–39", "40–59", "60–69", "70–79", "80–89", "90–100"],
      counts: buckets,
      sample: interns.length,
    };
  },

  /* ------------------------- Certificate volume ----------------------- */

  /** Counts of issued certificates by type. */
  async certificateVolume() {
    const groups = await prisma.certificate.groupBy({
      by: ["type", "status"],
      _count: { _all: true },
    });
    const result: Record<string, { ISSUED: number; REVOKED: number }> = {
      INTERNSHIP: { ISSUED: 0, REVOKED: 0 },
      APPRECIATION: { ISSUED: 0, REVOKED: 0 },
      EMPLOYMENT: { ISSUED: 0, REVOKED: 0 },
      EXPERIENCE: { ISSUED: 0, REVOKED: 0 },
    };
    for (const g of groups) {
      if (!result[g.type]) result[g.type] = { ISSUED: 0, REVOKED: 0 };
      (result[g.type] as any)[g.status] = g._count._all;
    }
    return result;
  },

  /* ------------------------ Task throughput --------------------------- */

  async taskThroughput() {
    const groups = await prisma.task.groupBy({
      by: ["status"],
      where: { archivedAt: null },
      _count: { _all: true },
    });
    const out: Record<string, number> = {};
    for (const g of groups) out[g.status] = g._count._all;
    return out;
  },
};

/* =========================== helpers =========================== */

type DateLike = { [K: string]: any };
function countInRange<T extends DateLike>(rows: T[], field: keyof T, start: Date, end: Date) {
  let n = 0;
  for (const r of rows) {
    const d: Date = r[field];
    if (d >= start && d < end) n++;
  }
  return n;
}

function monthSeries(months: number) {
  const out: { start: Date; end: Date; label: string }[] = [];
  const now = new Date();
  // Start of current month (UTC)
  const cur = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  for (let i = months - 1; i >= 0; i--) {
    const start = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() - i, 1));
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    const label = start.toLocaleString("en-GB", { month: "short", year: "2-digit" });
    out.push({ start, end, label });
  }
  return out;
}
