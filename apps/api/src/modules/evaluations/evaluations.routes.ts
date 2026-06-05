import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { EvaluationService } from "../../services/EvaluationService.js";
import { SupervisionService } from "../../services/SupervisionService.js";
import { forbidden, notFound } from "../../utils/errors.js";
import { prisma } from "../../db/prisma.js";

const router = Router();
router.use(authenticate);

router.get("/:internId", authorize("evaluation:read"), async (req, res, next) => {
  try {
    const internId = req.params.internId;
    // Scope: interns can only read self; supervisors only their assigned interns
    if (req.user!.role === "INTERN") {
      const me = await SupervisionService.findInternByUserId(req.user!.sub);
      if (!me || me.id !== internId) return next(forbidden());
    } else if (req.user!.role === "SUPERVISOR") {
      const ok = await SupervisionService.isSupervisorOf(req.user!.sub, internId);
      if (!ok) return next(forbidden());
    }
    const intern = await prisma.internProfile.findUnique({ where: { id: internId } });
    if (!intern) return next(notFound("Intern not found"));
    res.json(await EvaluationService.getSnapshot(internId, {
      viewerRole: req.user!.role === "INTERN" ? "INTERN" : "OTHER",
    }));
  } catch (e) {
    next(e);
  }
});

// Convenience: my evaluation (intern)
router.get("/me/snapshot", async (req, res, next) => {
  try {
    if (req.user!.role !== "INTERN") return next(forbidden());
    const me = await SupervisionService.findInternByUserId(req.user!.sub);
    if (!me) return next(notFound());
    res.json(await EvaluationService.getSnapshot(me.id, { viewerRole: "INTERN" }));
  } catch (e) {
    next(e);
  }
});

export { router as evaluationsRoutes };
