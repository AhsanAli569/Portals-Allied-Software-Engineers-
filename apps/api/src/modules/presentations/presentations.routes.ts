import { Router } from "express";
import { PresentationScoreSchema } from "@portals/shared";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validateBody } from "../../middleware/validate.js";
import { PresentationService } from "../../services/PresentationService.js";
import { SupervisionService } from "../../services/SupervisionService.js";
import { forbidden, notFound } from "../../utils/errors.js";
import { prisma } from "../../db/prisma.js";

const router = Router();
router.use(authenticate);

// Record / update an intern's presentation score (0–10).
router.post("/", authorize("presentation:evaluate"), validateBody(PresentationScoreSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    if (req.user!.role === "SUPERVISOR") {
      const ok = await SupervisionService.isSupervisorOf(req.user!.sub, v.internId);
      if (!ok) return next(forbidden("You are not the supervisor for this intern"));
    }
    const saved = await PresentationService.upsert({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      ip: req.ip,
      userAgent: req.headers["user-agent"] as string | undefined,
      ...v,
    });
    res.json(saved);
  } catch (e) {
    next(e);
  }
});

// Read a single intern's presentation evaluation.
router.get("/:internId", authorize("evaluation:read"), async (req, res, next) => {
  try {
    const intern = await prisma.internProfile.findUnique({ where: { id: req.params.internId } });
    if (!intern) return next(notFound("Intern not found"));
    if (req.user!.role === "INTERN") {
      const me = await SupervisionService.findInternByUserId(req.user!.sub);
      if (!me || me.id !== intern.id) return next(forbidden());
    } else if (req.user!.role === "SUPERVISOR") {
      const ok = await SupervisionService.isSupervisorOf(req.user!.sub, intern.id);
      if (!ok) return next(forbidden());
    }
    res.json(await PresentationService.get(intern.id));
  } catch (e) {
    next(e);
  }
});

export { router as presentationsRoutes };
