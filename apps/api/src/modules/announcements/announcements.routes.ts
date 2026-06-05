import { Router } from "express";
import { CreateAnnouncementSchema, UpdateAnnouncementSchema, PERMISSIONS_BY_ROLE } from "@portals/shared";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validateBody } from "../../middleware/validate.js";
import { AnnouncementService } from "../../services/AnnouncementService.js";

const permsOf = (role: any): string[] => Array.from(PERMISSIONS_BY_ROLE[role as keyof typeof PERMISSIONS_BY_ROLE] ?? []);

const router = Router();
router.use(authenticate);

// List visible announcements for current user.
router.get("/", async (req, res, next) => {
  try {
    const activeOnly = req.query.activeOnly === "1";
    res.json(await AnnouncementService.listForUser(req.user!.sub, req.user!.role, { activeOnly }));
  } catch (e) {
    next(e);
  }
});

// Pinned banner endpoint (cheap — capped to 3).
router.get("/pinned", async (req, res, next) => {
  try {
    res.json(await AnnouncementService.pinnedFor(req.user!.sub, req.user!.role));
  } catch (e) {
    next(e);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    res.json(await AnnouncementService.getOne(req.params.id, req.user!.sub, req.user!.role));
  } catch (e) {
    next(e);
  }
});

// Create — actual permission per audience is enforced inside the service.
router.post("/", validateBody(CreateAnnouncementSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    const a = await AnnouncementService.create({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      actorPerms: permsOf(req.user!.role),
      ip: req.ip,
      userAgent: req.headers["user-agent"] as string | undefined,
      title: v.title,
      body: v.body,
      audience: v.audience,
      audienceRoles: v.audienceRoles,
      audienceUserIds: v.audienceUserIds,
      pinned: v.pinned,
      expiresAt: v.expiresAt ?? null,
    });
    res.status(201).json(a);
  } catch (e) {
    next(e);
  }
});

router.patch("/:id", validateBody(UpdateAnnouncementSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    const a = await AnnouncementService.update({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      id: req.params.id,
      patch: v,
    });
    res.json(a);
  } catch (e) {
    next(e);
  }
});

router.post("/:id/archive", authorize("announcement:archive"), async (req, res, next) => {
  try {
    const a = await AnnouncementService.archive({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      id: req.params.id,
    });
    res.json(a);
  } catch (e) {
    next(e);
  }
});

router.post("/:id/read", async (req, res, next) => {
  try {
    await AnnouncementService.markRead(req.user!.sub, req.params.id);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

router.post("/:id/dismiss", async (req, res, next) => {
  try {
    await AnnouncementService.dismiss(req.user!.sub, req.params.id);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

export { router as announcementsRoutes };
