import { prisma } from "../../db/prisma.js";
import { verifyPassword, hashPassword } from "../../utils/password.js";
import {
  signAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  refreshTokenExpiry,
} from "../../utils/jwt.js";
import { unauthorized, badRequest } from "../../utils/errors.js";
import { AuditService } from "../../services/AuditService.js";
import { incBusiness } from "../../config/metrics.js";

export type LoginCtx = { ip?: string; userAgent?: string };

export const AuthService = {
  async login(email: string, password: string, ctx: LoginCtx) {
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user || !user.isActive || user.deletedAt) {
      await AuditService.record({
        action: "LOGIN_FAILURE",
        entity: "User",
        entityId: email,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
        meta: { reason: "user_not_found_or_inactive" },
      });
      incBusiness("auth_login_failures_total", { reason: "unknown_user" });
      throw unauthorized("Invalid credentials");
    }
    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      await AuditService.record({
        action: "LOGIN_FAILURE",
        entity: "User",
        entityId: user.id,
        actorUserId: user.id,
        actorRole: user.role,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
        meta: { reason: "bad_password" },
      });
      incBusiness("auth_login_failures_total", { reason: "bad_password" });
      throw unauthorized("Invalid credentials");
    }

    const accessToken = signAccessToken({ sub: user.id, role: user.role, email: user.email });
    const { token: refreshToken, hash } = generateRefreshToken();
    const expiresAt = refreshTokenExpiry();
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hash,
        userAgent: ctx.userAgent ?? null,
        ip: ctx.ip ?? null,
        expiresAt,
      },
    });
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    incBusiness("auth_login_successes_total", { role: user.role });
    await AuditService.record({
      action: "LOGIN_SUCCESS",
      entity: "User",
      entityId: user.id,
      actorUserId: user.id,
      actorRole: user.role,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });

    return {
      accessToken,
      refreshToken,
      refreshExpiresAt: expiresAt,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
      },
    };
  },

  async refresh(refreshToken: string, ctx: LoginCtx) {
    const hash = hashRefreshToken(refreshToken);
    const existing = await prisma.refreshToken.findUnique({
      where: { tokenHash: hash },
      include: { user: true },
    });
    if (!existing || existing.revokedAt || existing.expiresAt < new Date()) {
      throw unauthorized("Invalid refresh token");
    }
    const user = existing.user;
    if (!user.isActive || user.deletedAt) throw unauthorized("Account inactive");

    // Rotate
    const { token: newToken, hash: newHash } = generateRefreshToken();
    const expiresAt = refreshTokenExpiry();
    await prisma.$transaction([
      prisma.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      }),
      prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: newHash,
          userAgent: ctx.userAgent ?? null,
          ip: ctx.ip ?? null,
          expiresAt,
        },
      }),
    ]);
    const accessToken = signAccessToken({ sub: user.id, role: user.role, email: user.email });
    return { accessToken, refreshToken: newToken, refreshExpiresAt: expiresAt };
  },

  async logout(refreshToken: string | undefined) {
    if (!refreshToken) return;
    const hash = hashRefreshToken(refreshToken);
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  async changePassword(userId: string, current: string, next: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw unauthorized();
    const ok = await verifyPassword(current, user.passwordHash);
    if (!ok) throw badRequest("Current password is incorrect");
    const passwordHash = await hashPassword(next);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: false },
    });
    await prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await AuditService.record({
      action: "PASSWORD_CHANGE",
      entity: "User",
      entityId: userId,
      actorUserId: userId,
      actorRole: user.role,
    });
  },
};
