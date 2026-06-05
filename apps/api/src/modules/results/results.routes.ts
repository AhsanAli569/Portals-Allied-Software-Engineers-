import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { ResultsPublicationService } from "../../services/ResultsPublicationService.js";
import { forbidden } from "../../utils/errors.js";

const PublishSchema = z.object({ message: z.string().min(5).max(2000) });
const UnpublishSchema = z.object({ reason: z.string().min(3).max(500) });

const router = Router();
router.use(authenticate);

// Anyone authenticated can read the publish state.
router.get("/status", async (_req, res, next) => {
  try {
    const active = await ResultsPublicationService.getActive();
    res.json({
      published: !!active,
      publishedAt: active?.publishedAt ?? null,
      message: active?.message ?? null,
    });
  } catch (e) {
    next(e);
  }
});

// Publish — CEO only.
router.post("/publish", validateBody(PublishSchema), async (req, res, next) => {
  try {
    if (req.user!.role !== "CEO") return next(forbidden("Only the CEO can publish results"));
    const v = (req as any).validated;
    const row = await ResultsPublicationService.publish({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      ip: req.ip,
      userAgent: req.headers["user-agent"] as string | undefined,
      message: v.message,
    });
    res.json(row);
  } catch (e) {
    next(e);
  }
});

// Unpublish — CEO only.
router.post("/unpublish", validateBody(UnpublishSchema), async (req, res, next) => {
  try {
    if (req.user!.role !== "CEO") return next(forbidden("Only the CEO can unpublish results"));
    const v = (req as any).validated;
    const row = await ResultsPublicationService.unpublish({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      ip: req.ip,
      userAgent: req.headers["user-agent"] as string | undefined,
      reason: v.reason,
    });
    res.json(row);
  } catch (e) {
    next(e);
  }
});

export { router as resultsRoutes };
