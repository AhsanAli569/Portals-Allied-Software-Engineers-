import { Router } from "express";
import {
  CreateTaskSchema,
  UpdateTaskSchema,
  ChangeTaskStatusSchema,
  TaskCommentSchema,
  TaskAssignSchema,
} from "@portals/shared";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validateBody } from "../../middleware/validate.js";
import { TaskService } from "../../services/TaskService.js";

const router = Router();
router.use(authenticate);

// List tasks (mine by default; ?scope=all for admins).
router.get("/", async (req, res, next) => {
  try {
    const scope = (req.query.scope as string) === "all" ? "all" : "mine";
    const status = req.query.status as any;
    const list = await TaskService.list({
      userId: req.user!.sub,
      role: req.user!.role,
      scope,
      status,
    });
    res.json(list);
  } catch (e) {
    next(e);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    res.json(await TaskService.getDetail(req.params.id, req.user!.sub, req.user!.role));
  } catch (e) {
    next(e);
  }
});

router.post("/", authorize("task:create"), validateBody(CreateTaskSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    const t = await TaskService.create({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      ip: req.ip,
      userAgent: req.headers["user-agent"] as string | undefined,
      title: v.title,
      description: v.description,
      status: v.status,
      priority: v.priority,
      tag: v.tag,
      dueAt: v.dueAt,
      assigneeUserIds: v.assigneeUserIds,
      watcherUserIds: v.watcherUserIds,
    });
    res.status(201).json(t);
  } catch (e) {
    next(e);
  }
});

router.patch("/:id", authorize("task:update"), validateBody(UpdateTaskSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    const t = await TaskService.update({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      id: req.params.id,
      patch: v,
    });
    res.json(t);
  } catch (e) {
    next(e);
  }
});

router.post("/:id/status", validateBody(ChangeTaskStatusSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    const t = await TaskService.changeStatus({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      id: req.params.id,
      next: v.status,
    });
    res.json(t);
  } catch (e) {
    next(e);
  }
});

router.post("/:id/assign", authorize("task:assign"), validateBody(TaskAssignSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    const a = await TaskService.assign({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      id: req.params.id,
      userId: v.userId,
      isWatcher: v.isWatcher,
    });
    res.json(a);
  } catch (e) {
    next(e);
  }
});

router.delete("/:id/assign/:userId", authorize("task:assign"), async (req, res, next) => {
  try {
    await TaskService.unassign({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      id: req.params.id,
      userId: req.params.userId,
    });
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

router.post("/:id/comments", validateBody(TaskCommentSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    const c = await TaskService.comment({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      id: req.params.id,
      body: v.body,
    });
    res.status(201).json(c);
  } catch (e) {
    next(e);
  }
});

router.post("/:id/archive", authorize("task:delete"), async (req, res, next) => {
  try {
    res.json(await TaskService.archive({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      id: req.params.id,
    }));
  } catch (e) {
    next(e);
  }
});

export { router as tasksRoutes };
