import { Router } from "express";
import { LoginSchema, ChangePasswordSchema } from "@portals/shared";
import { validateBody } from "../../middleware/validate.js";
import { authenticate } from "../../middleware/authenticate.js";
import { AuthService } from "./auth.service.js";
import { prisma } from "../../db/prisma.js";
import { env } from "../../config/env.js";
import { PERMISSIONS_BY_ROLE } from "@portals/shared";

const router = Router();

const REFRESH_COOKIE = "rt";
const cookieOptions = () => ({
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/api/v1/auth",
});

router.post("/login", validateBody(LoginSchema), async (req, res, next) => {
  try {
    const { email, password } = (req as any).validated as { email: string; password: string };
    const result = await AuthService.login(email, password, {
      ip: req.ip,
      userAgent: req.get("user-agent") ?? undefined,
    });
    res.cookie(REFRESH_COOKIE, result.refreshToken, {
      ...cookieOptions(),
      expires: result.refreshExpiresAt,
    });
    res.json({ accessToken: result.accessToken, user: result.user });
  } catch (e) {
    next(e);
  }
});

router.post("/refresh", async (req, res, next) => {
  try {
    const token = (req as any).cookies?.[REFRESH_COOKIE];
    const result = await AuthService.refresh(token, {
      ip: req.ip,
      userAgent: req.get("user-agent") ?? undefined,
    });
    res.cookie(REFRESH_COOKIE, result.refreshToken, {
      ...cookieOptions(),
      expires: result.refreshExpiresAt,
    });
    res.json({ accessToken: result.accessToken });
  } catch (e) {
    next(e);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
    const token = (req as any).cookies?.[REFRESH_COOKIE];
    await AuthService.logout(token);
    res.clearCookie(REFRESH_COOKIE, cookieOptions());
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

router.get("/me", authenticate, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.sub },
      include: { internProfile: true, employeeProfile: true },
    });
    if (!user) return res.status(404).end();
    res.json({
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      internProfile: user.internProfile,
      employeeProfile: user.employeeProfile,
      permissions: Array.from(PERMISSIONS_BY_ROLE[user.role]),
    });
  } catch (e) {
    next(e);
  }
});

router.post(
  "/change-password",
  authenticate,
  validateBody(ChangePasswordSchema),
  async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = (req as any).validated;
      await AuthService.changePassword(req.user!.sub, currentPassword, newPassword);
      res.status(204).end();
    } catch (e) {
      next(e);
    }
  },
);

export { router as authRoutes };
