import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { AnalyticsService } from "../../services/AnalyticsService.js";

const router = Router();
router.use(authenticate);

// All analytics endpoints require at least the scoped permission. The
// individual rollups are computed org-wide; UI gates per-role what to show.
router.use(authorize("analytics:read_scoped"));

router.get("/overview", async (_req, res, next) => {
  try {
    res.json(await AnalyticsService.overview());
  } catch (e) {
    next(e);
  }
});

router.get("/cohort-throughput", async (_req, res, next) => {
  try {
    res.json(await AnalyticsService.cohortThroughput());
  } catch (e) {
    next(e);
  }
});

router.get("/attendance-heatmap", async (req, res, next) => {
  try {
    const sinceDays = Number(req.query.sinceDays ?? 30);
    res.json(await AnalyticsService.attendanceHeatmap({ sinceDays }));
  } catch (e) {
    next(e);
  }
});

router.get("/evaluation-distribution", async (_req, res, next) => {
  try {
    res.json(await AnalyticsService.evaluationDistribution());
  } catch (e) {
    next(e);
  }
});

router.get("/certificate-volume", async (_req, res, next) => {
  try {
    res.json(await AnalyticsService.certificateVolume());
  } catch (e) {
    next(e);
  }
});

router.get("/task-throughput", async (_req, res, next) => {
  try {
    res.json(await AnalyticsService.taskThroughput());
  } catch (e) {
    next(e);
  }
});

export { router as analyticsRoutes };
