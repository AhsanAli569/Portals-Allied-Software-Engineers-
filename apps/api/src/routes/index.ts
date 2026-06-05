import { Router } from "express";
import { authRoutes } from "../modules/auth/auth.routes.js";
import { usersRoutes } from "../modules/users/users.routes.js";
import { careerRoutes } from "../modules/career/career.routes.js";
import { applicantsRoutes } from "../modules/applicants/applicants.routes.js";
import { assignmentsRoutes } from "../modules/assignments/assignments.routes.js";
import { supervisionsRoutes } from "../modules/supervisions/supervisions.routes.js";
import { evaluationsRoutes } from "../modules/evaluations/evaluations.routes.js";
import { attendanceRoutes } from "../modules/attendance/attendance.routes.js";
import { presentationsRoutes } from "../modules/presentations/presentations.routes.js";
import { certificatesRoutes } from "../modules/certificates/certificates.routes.js";
import { lettersRoutes } from "../modules/letters/letters.routes.js";
import { resultsRoutes } from "../modules/results/results.routes.js";
import { notificationsRoutes } from "../modules/notifications/notifications.routes.js";
import { announcementsRoutes } from "../modules/announcements/announcements.routes.js";
import { tasksRoutes } from "../modules/tasks/tasks.routes.js";
import { analyticsRoutes } from "../modules/analytics/analytics.routes.js";

const v1 = Router();

// Liveness: the process is up and able to handle requests.
v1.get("/healthz", (_req, res) => res.json({ status: "ok", uptime: process.uptime() }));

// Readiness: every downstream we depend on is reachable. Used by Kubernetes /
// Cloud Run / Render etc. to gate traffic during rolling deploys.
v1.get("/readyz", async (_req, res) => {
  const checks: Record<string, "ok" | string> = {};
  let healthy = true;

  // Database — fast SELECT 1.
  try {
    const { prisma } = await import("../db/prisma.js");
    await prisma.$queryRaw`SELECT 1`;
    checks.db = "ok";
  } catch (err) {
    healthy = false;
    checks.db = err instanceof Error ? err.message : "error";
  }

  // Redis (optional) — only checked if configured.
  try {
    const { getRedisClient } = await import("../realtime/redis.js");
    const client = await getRedisClient();
    if (client) {
      await client.ping();
      checks.redis = "ok";
    } else {
      checks.redis = "disabled";
    }
  } catch (err) {
    // Redis is optional; report but don't fail readiness over it.
    checks.redis = err instanceof Error ? err.message : "error";
  }

  res.status(healthy ? 200 : 503).json({ status: healthy ? "ready" : "not_ready", checks });
});

v1.use("/auth", authRoutes);
v1.use("/admin/users", usersRoutes);
v1.use("/career", careerRoutes);
v1.use("/admin/applicants", applicantsRoutes);
v1.use("/assignments", assignmentsRoutes);
v1.use("/supervisions", supervisionsRoutes);
v1.use("/evaluations", evaluationsRoutes);
v1.use("/attendance", attendanceRoutes);
v1.use("/presentations", presentationsRoutes);
v1.use("/certificates", certificatesRoutes);
v1.use("/letters", lettersRoutes);
v1.use("/results", resultsRoutes);
v1.use("/notifications", notificationsRoutes);
v1.use("/announcements", announcementsRoutes);
v1.use("/tasks", tasksRoutes);
v1.use("/analytics", analyticsRoutes);

export { v1 };
