import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { NotificationService } from "../../services/NotificationService.js";

const router = Router();
router.use(authenticate);

// Bell + inbox list. Supports cursor pagination via ?before=<ISO>.
router.get("/", async (req, res, next) => {
  try {
    const take = Number(req.query.take ?? 30);
    const before = req.query.before ? new Date(String(req.query.before)) : undefined;
    const unreadOnly = req.query.unread === "1";
    res.json(await NotificationService.list(req.user!.sub, { take, before, unreadOnly }));
  } catch (e) {
    next(e);
  }
});

router.get("/unread-count", async (req, res, next) => {
  try {
    res.json({ count: await NotificationService.unreadCount(req.user!.sub) });
  } catch (e) {
    next(e);
  }
});

router.post("/:id/read", async (req, res, next) => {
  try {
    await NotificationService.markRead(req.user!.sub, req.params.id);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

router.post("/read-all", async (_req, res, next) => {
  try {
    await NotificationService.markAllRead(_req.user!.sub);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

router.get("/preferences", async (req, res, next) => {
  try {
    res.json(await NotificationService.getPrefs(req.user!.sub));
  } catch (e) {
    next(e);
  }
});

const PrefSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  mutedKinds: z.array(z.string()).optional(),
});
router.patch("/preferences", validateBody(PrefSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    const saved = await NotificationService.setPrefs(req.user!.sub, v);
    res.json(saved);
  } catch (e) {
    next(e);
  }
});

export { router as notificationsRoutes };
