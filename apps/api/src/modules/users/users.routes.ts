import { Router } from "express";
import { CreateUserSchema } from "@portals/shared";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validateBody } from "../../middleware/validate.js";
import { UsersService } from "./users.service.js";

const router = Router();

router.use(authenticate);

router.post(
  "/",
  authorize("user:create"),
  validateBody(CreateUserSchema),
  async (req, res, next) => {
    try {
      const input = (req as any).validated;
      const result = await UsersService.createUser(input, {
        actorUserId: req.user!.sub,
        actorRole: req.user!.role,
        ip: req.ip,
        userAgent: req.get("user-agent") ?? undefined,
      });
      res.status(201).json(result);
    } catch (e) {
      next(e);
    }
  },
);

router.get("/", authorize("user:read"), async (req, res, next) => {
  try {
    const page = Number(req.query.page) || 1;
    const pageSize = Number(req.query.pageSize) || 20;
    const role = typeof req.query.role === "string" ? req.query.role : undefined;
    res.json(await UsersService.listUsers({ page, pageSize, role }));
  } catch (e) {
    next(e);
  }
});

// CEO-only: reset a target user's password. Returns a new temp password
// that must be communicated out-of-band; never stored in plain text.
router.post("/:id/reset-password", async (req, res, next) => {
  try {
    res.json(
      await UsersService.resetPassword(req.params.id, {
        actorUserId: req.user!.sub,
        actorRole: req.user!.role,
        ip: req.ip,
        userAgent: req.get("user-agent") ?? undefined,
      }),
    );
  } catch (e) {
    next(e);
  }
});

// CEO-only: deactivate a user (soft-delete + revoke sessions).
router.post("/:id/deactivate", async (req, res, next) => {
  try {
    res.json(
      await UsersService.deactivateUser(req.params.id, {
        actorUserId: req.user!.sub,
        actorRole: req.user!.role,
        ip: req.ip,
        userAgent: req.get("user-agent") ?? undefined,
      }),
    );
  } catch (e) {
    next(e);
  }
});

// CEO-only: re-activate a previously deactivated user.
router.post("/:id/reactivate", async (req, res, next) => {
  try {
    res.json(
      await UsersService.reactivateUser(req.params.id, {
        actorUserId: req.user!.sub,
        actorRole: req.user!.role,
        ip: req.ip,
        userAgent: req.get("user-agent") ?? undefined,
      }),
    );
  } catch (e) {
    next(e);
  }
});

export { router as usersRoutes };
