import { Router } from "express";
import { IssueLetterSchema, RevokeLetterSchema } from "@portals/shared";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validateBody } from "../../middleware/validate.js";
import { LetterService } from "../../services/LetterService.js";
import { forbidden } from "../../utils/errors.js";

const router = Router();
router.use(authenticate);

router.get("/", async (req, res, next) => {
  try {
    if (!["CEO", "AUTOMATION", "DIRECTOR", "ADMIN_HR"].includes(req.user!.role)) {
      return next(forbidden());
    }
    const q = (req.query.q as string | undefined)?.trim();
    res.json(await LetterService.list({ q }));
  } catch (e) {
    next(e);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const letter = await LetterService.get(req.params.id);
    if (!letter) return res.status(404).json({ message: "Not found" });
    if (letter.subjectUserId && letter.subjectUserId === req.user!.sub) return res.json(letter);
    if (!["CEO", "AUTOMATION", "DIRECTOR", "ADMIN_HR"].includes(req.user!.role)) return next(forbidden());
    res.json(letter);
  } catch (e) {
    next(e);
  }
});

router.post("/", authorize("letter:issue"), validateBody(IssueLetterSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    const letter = await LetterService.issue({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      ip: req.ip,
      userAgent: req.headers["user-agent"] as string | undefined,
      ...v,
    });
    res.status(201).json(letter);
  } catch (e) {
    next(e);
  }
});

router.post("/:id/revoke", authorize("letter:revoke"), validateBody(RevokeLetterSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    const letter = await LetterService.revoke({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      ip: req.ip,
      userAgent: req.headers["user-agent"] as string | undefined,
      id: req.params.id,
      reason: v.reason,
    });
    res.json(letter);
  } catch (e) {
    next(e);
  }
});

export { router as lettersRoutes };
