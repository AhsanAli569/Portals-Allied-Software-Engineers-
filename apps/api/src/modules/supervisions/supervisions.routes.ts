import { Router } from "express";
import { AssignSupervisorSchema } from "@portals/shared";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validateBody } from "../../middleware/validate.js";
import { SupervisionService } from "../../services/SupervisionService.js";
import { EvaluationService } from "../../services/EvaluationService.js";
import { prisma } from "../../db/prisma.js";
import { forbidden, notFound } from "../../utils/errors.js";

const router = Router();
router.use(authenticate);

router.post("/", authorize("supervision:assign"), validateBody(AssignSupervisorSchema), async (req, res, next) => {
  try {
    const { supervisorId, internId } = (req as any).validated;
    const result = await SupervisionService.assign({
      supervisorId,
      internId,
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
    });
    res.status(201).json(result);
  } catch (e) {
    next(e);
  }
});

router.delete("/:id", authorize("supervision:revoke"), async (req, res, next) => {
  try {
    res.json(await SupervisionService.revoke(req.params.id, req.user!.sub, req.user!.role));
  } catch (e) {
    next(e);
  }
});

// Director / HR / CEO: list all active supervisions
router.get("/", authorize("intern:read"), async (_req, res, next) => {
  try {
    res.json(await SupervisionService.listAll());
  } catch (e) {
    next(e);
  }
});

// Supervisor: list my interns (also CEO / Director can look up any supervisor)
router.get("/mine", async (req, res, next) => {
  try {
    if (req.user!.role !== "SUPERVISOR") return next(forbidden());
    const sup = await SupervisionService.findSupervisorByUserId(req.user!.sub);
    if (!sup) return next(notFound("Supervisor profile missing"));
    const rows = await SupervisionService.listForSupervisor(sup.id);
    // Attach evaluation snapshot per intern
    const enriched = await Promise.all(
      rows.map(async (r) => {
        const snap = await EvaluationService.getSnapshot(r.intern.id);
        return {
          supervisionId: r.id,
          startedAt: r.startedAt,
          intern: {
            id: r.intern.id,
            rollNumber: r.intern.rollNumber,
            firstName: r.intern.firstName,
            lastName: r.intern.lastName,
            email: r.intern.user.email,
            programTrack: r.intern.programTrack,
          },
          evaluation: snap,
        };
      }),
    );
    res.json(enriched);
  } catch (e) {
    next(e);
  }
});

/**
 * Spreadsheet-style evaluation matrix for the logged-in supervisor.
 *
 * Returns:
 *   - `assignments`: every assignment THIS supervisor created (one column per task)
 *   - `interns`:     every intern currently assigned to this supervisor (one row each)
 *                    with attendance/presentation/total snapshot AND a per-assignment
 *                    cell containing { submissionId?, marks?, status, maxMarks }.
 *
 * Cells are sparse — `marks` is null when not yet graded. The frontend renders
 * an editable grid and posts marks via /assignments/:id/interns/:internId/grade.
 */
router.get("/mine/matrix", async (req, res, next) => {
  try {
    if (req.user!.role !== "SUPERVISOR") return next(forbidden("Only supervisors have a matrix"));
    const sup = await SupervisionService.findSupervisorByUserId(req.user!.sub);
    if (!sup) return next(notFound("Supervisor profile missing"));

    const supervisions = await SupervisionService.listForSupervisor(sup.id);

    // ── Standardised internship structure ───────────────────────────────────
    // Every internship has exactly **7 tasks worth 10 marks each** (70 total).
    // We auto-seed any missing "Task N" rows (1..7) the first time a supervisor
    // opens the matrix, and target them at every currently-assigned intern.
    // This keeps the matrix grid identical for every supervisor and removes
    // the need to hand-create 7 assignments before evaluating.
    const TASK_NAMES = ["Task 1", "Task 2", "Task 3", "Task 4", "Task 5", "Task 6", "Task 7"];

    const owned = await prisma.assignment.findMany({
      where: { createdByUserId: req.user!.sub, title: { in: TASK_NAMES } },
      select: { id: true, title: true },
    });
    const haveByTitle = new Map(owned.map((a) => [a.title, a.id]));
    const missing = TASK_NAMES.filter((t) => !haveByTitle.has(t));

    if (missing.length > 0) {
      // Pick the latest intern endDate as the default due date (so it doesn't
      // immediately appear "overdue"). Falls back to +56 days from now.
      const dueDefault =
        supervisions
          .map((s) => s.intern.endDate)
          .reduce<Date | null>((acc, d) => (acc && acc > d ? acc : d), null) ??
        new Date(Date.now() + 56 * 24 * 60 * 60 * 1000);

      for (const title of missing) {
        const created = await prisma.assignment.create({
          data: {
            title,
            description: `Internship ${title} — graded directly by your supervisor.`,
            audience: "ALL_INTERNS",
            maxMarks: 10,
            dueAt: dueDefault,
            createdByUserId: req.user!.sub,
            status: "PUBLISHED",
            publishedAt: new Date(),
          },
        });
        haveByTitle.set(title, created.id);
      }
    }

    // Ensure every current intern has a target row for every Task N.
    if (supervisions.length > 0) {
      const internIds = supervisions.map((s) => s.intern.id);
      const assignmentIds = Array.from(haveByTitle.values());
      const existingTargets = await prisma.assignmentTarget.findMany({
        where: { assignmentId: { in: assignmentIds }, internId: { in: internIds } },
        select: { assignmentId: true, internId: true },
      });
      const have = new Set(existingTargets.map((t) => `${t.assignmentId}|${t.internId}`));
      const toCreate: { assignmentId: string; internId: string }[] = [];
      for (const aid of assignmentIds) {
        for (const iid of internIds) {
          if (!have.has(`${aid}|${iid}`)) toCreate.push({ assignmentId: aid, internId: iid });
        }
      }
      if (toCreate.length > 0) {
        await prisma.assignmentTarget.createMany({ data: toCreate, skipDuplicates: true });
      }
    }

    // Re-fetch the 7 task rows in the canonical order (Task 1..7).
    const rawAssignments = await prisma.assignment.findMany({
      where: { createdByUserId: req.user!.sub, title: { in: TASK_NAMES } },
      select: {
        id: true,
        title: true,
        maxMarks: true,
        status: true,
        publishedAt: true,
        dueAt: true,
      },
    });
    const assignments = TASK_NAMES.map((t) => rawAssignments.find((a) => a.title === t)!).filter(
      Boolean,
    );

    const allInternIds = supervisions.map((r) => r.intern.id);
    const submissions =
      allInternIds.length === 0 || assignments.length === 0
        ? []
        : await prisma.submission.findMany({
            where: {
              internId: { in: allInternIds },
              assignmentId: { in: assignments.map((a) => a.id) },
            },
            select: {
              id: true,
              assignmentId: true,
              internId: true,
              status: true,
              marks: true,
              feedback: true,
              gradedAt: true,
            },
          });

    const subKey = (assignmentId: string, internId: string) => `${assignmentId}|${internId}`;
    const subsByKey = new Map(submissions.map((s) => [subKey(s.assignmentId, s.internId), s]));

    const rows = await Promise.all(
      supervisions.map(async (r) => {
        const snap = await EvaluationService.getSnapshot(r.intern.id);
        const cells = assignments.map((a) => {
          const s = subsByKey.get(subKey(a.id, r.intern.id));
          return {
            assignmentId: a.id,
            submissionId: s?.id ?? null,
            marks: s?.marks != null ? Number(s.marks) : null,
            status: s?.status ?? "NOT_SUBMITTED",
            maxMarks: Number(a.maxMarks),
            feedback: s?.feedback ?? null,
            gradedAt: s?.gradedAt ?? null,
          };
        });
        return {
          supervisionId: r.id,
          intern: {
            id: r.intern.id,
            rollNumber: r.intern.rollNumber,
            firstName: r.intern.firstName,
            lastName: r.intern.lastName,
            email: r.intern.user.email,
            programTrack: r.intern.programTrack,
          },
          attendanceScore: snap.attendanceScore,
          assignmentsScore: snap.assignmentsScore,
          presentationScore: snap.presentationScore,
          totalMarks: snap.totalMarks,
          status: snap.status,
          attendanceBreakdown: snap.breakdown.attendance,
          cells,
        };
      }),
    );

    res.json({
      assignments: assignments.map((a) => ({
        id: a.id,
        title: a.title,
        maxMarks: Number(a.maxMarks),
        status: a.status,
        publishedAt: a.publishedAt,
        dueAt: a.dueAt,
      })),
      interns: rows,
    });
  } catch (e) {
    next(e);
  }
});

// Director / HR: list all interns (for selection)
router.get("/_interns/all", authorize("intern:read"), async (_req, res, next) => {
  try {
    const interns = await prisma.internProfile.findMany({
      include: { user: { select: { email: true } } },
      orderBy: { rollNumber: "asc" },
    });
    res.json(interns.map((i) => ({
      id: i.id,
      rollNumber: i.rollNumber,
      firstName: i.firstName,
      lastName: i.lastName,
      email: i.user.email,
      programTrack: i.programTrack,
    })));
  } catch (e) {
    next(e);
  }
});

router.get("/_supervisors/all", authorize("intern:assign_supervisor"), async (_req, res, next) => {
  try {
    const sups = await prisma.employeeProfile.findMany({
      where: { user: { role: { in: ["SUPERVISOR", "DIRECTOR", "AUTOMATION", "ADMIN_HR", "CEO"] } } },
      include: { user: { select: { email: true, role: true } } },
      orderBy: { employeeId: "asc" },
    });
    const counts = await prisma.supervision.groupBy({
      by: ["supervisorId"],
      where: { endedAt: null },
      _count: { _all: true },
    });
    const countMap = new Map(counts.map((c) => [c.supervisorId, c._count._all]));
    res.json(
      sups.map((s) => ({
        id: s.id,
        employeeId: s.employeeId,
        firstName: s.firstName,
        lastName: s.lastName,
        email: s.user.email,
        role: s.user.role,
        activeInterns: countMap.get(s.id) ?? 0,
      })),
    );
  } catch (e) {
    next(e);
  }
});

export { router as supervisionsRoutes };
