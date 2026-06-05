import { Router } from "express";
import {
  MarkAttendanceSchema,
  BulkMarkAttendanceSchema,
  OverrideAttendanceSchema,
} from "@portals/shared";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validateBody } from "../../middleware/validate.js";
import { AttendanceService } from "../../services/AttendanceService.js";
import { SupervisionService } from "../../services/SupervisionService.js";
import { forbidden, notFound } from "../../utils/errors.js";
import { prisma } from "../../db/prisma.js";

const router = Router();
router.use(authenticate);

// Supervisor board: today + pending only (already-marked rows are NEVER returned here)
router.get("/board", authorize("attendance:mark"), async (req, res, next) => {
  try {
    if (req.user!.role !== "SUPERVISOR") return next(forbidden("Only supervisors have an attendance board"));
    const board = await AttendanceService.getSupervisorBoard(req.user!.sub);
    res.json(board);
  } catch (e) {
    next(e);
  }
});

// Supervisor — mark a single (intern, date) cell
router.post("/mark", authorize("attendance:mark"), validateBody(MarkAttendanceSchema), async (req, res, next) => {
  try {
    if (req.user!.role !== "SUPERVISOR") return next(forbidden("Use /override for CEO/Automation actions"));
    const v = (req as any).validated;
    const cell = await AttendanceService.supervisorMark({
      supervisorUserId: req.user!.sub,
      actorRole: req.user!.role,
      internId: v.internId,
      date: v.date,
      mark: v.mark,
      note: v.note,
      ip: req.ip,
      userAgent: req.headers["user-agent"] as string | undefined,
    });
    res.status(201).json(cell);
  } catch (e) {
    next(e);
  }
});

// Supervisor — bulk mark several pending rows for one date
router.post("/mark/bulk", authorize("attendance:mark"), validateBody(BulkMarkAttendanceSchema), async (req, res, next) => {
  try {
    if (req.user!.role !== "SUPERVISOR") return next(forbidden("Use /override for CEO/Automation actions"));
    const { date, entries } = (req as any).validated;
    const results = [];
    const errors: { internId: string; message: string }[] = [];
    for (const e of entries) {
      try {
        const cell = await AttendanceService.supervisorMark({
          supervisorUserId: req.user!.sub,
          actorRole: req.user!.role,
          internId: e.internId,
          date,
          mark: e.mark,
          ip: req.ip,
          userAgent: req.headers["user-agent"] as string | undefined,
        });
        results.push(cell);
      } catch (err: any) {
        errors.push({ internId: e.internId, message: err?.message ?? "failed" });
      }
    }
    res.json({ marked: results.length, errors, cells: results });
  } catch (e) {
    next(e);
  }
});

// CEO / Automation override — create or modify any row
router.post("/override", authorize("attendance:modify"), validateBody(OverrideAttendanceSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    const cell = await AttendanceService.override({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      internId: v.internId,
      date: v.date,
      mark: v.mark,
      note: v.note,
      ip: req.ip,
      userAgent: req.headers["user-agent"] as string | undefined,
    });
    res.json(cell);
  } catch (e) {
    next(e);
  }
});

// CEO / Automation queue: locked, never-marked working days across all interns
router.get("/locked", authorize("attendance:modify"), async (_req, res, next) => {
  try {
    res.json(await AttendanceService.listLocked());
  } catch (e) {
    next(e);
  }
});

// Per-intern history.
//   - Intern can read own history (matches own internProfile)
//   - Supervisor can read history of interns assigned to them
//   - CEO/Automation/Director/HR can read anyone via attendance:read
router.get("/intern/:internId", async (req, res, next) => {
  try {
    if (req.user!.role === "SUPERVISOR") {
      const ok = await SupervisionService.isSupervisorOf(req.user!.sub, req.params.internId);
      if (!ok) {
        return next(forbidden("You can only view attendance for interns assigned to you."));
      }
    } else if (req.user!.role === "INTERN") {
      const me = await prisma.internProfile.findUnique({ where: { userId: req.user!.sub } });
      if (!me || me.id !== req.params.internId) return next(forbidden("You can only view your own attendance"));
    } else {
      // Other roles must hold attendance:read
      const { hasPermission } = await import("@portals/shared");
      if (!hasPermission(req.user!.role as any, "attendance:read")) return next(forbidden());
    }
    const intern = await prisma.internProfile.findUnique({ where: { id: req.params.internId } });
    if (!intern) return next(notFound("Intern not found"));
    const cells = await AttendanceService.listForIntern(intern.id);
    res.json({
      intern: {
        id: intern.id,
        rollNumber: intern.rollNumber,
        firstName: intern.firstName,
        lastName: intern.lastName,
        startDate: intern.startDate,
        endDate: intern.endDate,
      },
      cells,
    });
  } catch (e) {
    next(e);
  }
});

// Intern — convenience endpoint for the logged-in intern
router.get("/me", async (req, res, next) => {
  try {
    if (req.user!.role !== "INTERN") return next(forbidden());
    const me = await prisma.internProfile.findUnique({ where: { userId: req.user!.sub } });
    if (!me) return next(notFound("Intern profile not found"));
    const [cells, summary] = await Promise.all([
      AttendanceService.listForIntern(me.id),
      AttendanceService.computeSummary(me.id),
    ]);
    res.json({ summary, cells });
  } catch (e) {
    next(e);
  }
});

export { router as attendanceRoutes };
