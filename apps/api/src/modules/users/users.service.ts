import type { CreateUserInput } from "@portals/shared";
import { prisma } from "../../db/prisma.js";
import { hashPassword, generateTempPassword } from "../../utils/password.js";
import { IdentityService } from "../../services/IdentityService.js";
import { AuditService } from "../../services/AuditService.js";
import { conflict, forbidden } from "../../utils/errors.js";

export type CreateUserContext = {
  actorUserId: string;
  actorRole: "CEO" | "ADMIN_HR" | string;
  ip?: string;
  userAgent?: string;
};

export const UsersService = {
  async createUser(input: CreateUserInput, ctx: CreateUserContext) {
    // Only a CEO actor may create additional CEO or DIRECTOR accounts.
    // Everyone else (HR, etc.) is restricted to ADMIN_HR / AUTOMATION /
    // SUPERVISOR / INTERN.
    if (
      (input.role === "CEO" || input.role === "DIRECTOR") &&
      ctx.actorRole !== "CEO"
    ) {
      throw forbidden(
        "Only the CEO can create CEO or DIRECTOR accounts.",
      );
    }

    const existing = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (existing) throw conflict("Email already registered");

    const tempPassword = generateTempPassword();
    const passwordHash = await hashPassword(tempPassword);

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: input.email.toLowerCase(),
          passwordHash,
          role: input.role,
          mustChangePassword: true,
          createdByUserId: ctx.actorUserId,
        },
      });

      let internProfile = null;
      let employeeProfile = null;

      if (input.role === "INTERN") {
        const rollNumber = await IdentityService.allocate("INTERN_ROLL", user.id, tx);
        internProfile = await tx.internProfile.create({
          data: {
            userId: user.id,
            rollNumber,
            firstName: input.firstName,
            lastName: input.lastName,
            fatherName: input.fatherName,
            cnic: input.cnic,
            dob: input.dob,
            mobile: input.mobile,
            programTrack: input.programTrack,
            startDate: input.startDate,
            endDate: input.endDate,
          },
        });
      } else {
        const employeeId = await IdentityService.allocate("EMPLOYEE_ID", user.id, tx);
        employeeProfile = await tx.employeeProfile.create({
          data: {
            userId: user.id,
            employeeId,
            firstName: input.firstName,
            lastName: input.lastName,
            fatherName: input.fatherName,
            cnic: input.cnic,
            dob: input.dob,
            mobile: input.mobile,
            designation: input.designation,
            department: input.department,
            joinedAt: input.joinedAt,
          },
        });
      }

      return { user, internProfile, employeeProfile };
    });

    await AuditService.record({
      action: "USER_CREATED",
      entity: "User",
      entityId: result.user.id,
      actorUserId: ctx.actorUserId,
      actorRole: ctx.actorRole as any,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      after: {
        email: result.user.email,
        role: result.user.role,
        rollNumber: result.internProfile?.rollNumber,
        employeeId: result.employeeProfile?.employeeId,
      },
    });

    return {
      user: {
        id: result.user.id,
        email: result.user.email,
        role: result.user.role,
        mustChangePassword: true,
      },
      internProfile: result.internProfile,
      employeeProfile: result.employeeProfile,
      tempPassword, // returned ONCE to the creator; never stored plain
    };
  },

  async listUsers(params: { page?: number; pageSize?: number; role?: string }) {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
    // Show every account (including deactivated) so the CEO can re-activate
    // or audit them. The UI marks active/inactive status per row.
    const where = { ...(params.role ? { role: params.role as any } : {}) };
    const [total, data] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { internProfile: true, employeeProfile: true },
      }),
    ]);
    return {
      data: data.map((u: any) => ({
        id: u.id,
        email: u.email,
        fullName:
          u.fullName ??
          (u.employeeProfile
            ? `${u.employeeProfile.firstName} ${u.employeeProfile.lastName}`
            : u.internProfile
              ? `${u.internProfile.firstName} ${u.internProfile.lastName}`
              : null),
        role: u.role,
        isActive: u.isActive,
        mustChangePassword: u.mustChangePassword,
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt,
        rollNumber: u.internProfile?.rollNumber,
        employeeId: u.employeeProfile?.employeeId,
      })),
      meta: { page, pageSize, total },
    };
  },

  /**
   * CEO-only: reset a target user's password to a fresh temporary one and
   * force them to change it on next login. Returns the temp password so the
   * CEO can hand it to the user; it is never stored in plain text.
   */
  async resetPassword(
    targetUserId: string,
    ctx: CreateUserContext,
  ): Promise<{ tempPassword: string; user: { id: string; email: string; role: string } }> {
    if (ctx.actorRole !== "CEO") {
      throw forbidden("Only the CEO can reset another user's password.");
    }
    const target = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) throw conflict("User not found");

    const tempPassword = generateTempPassword();
    const passwordHash = await hashPassword(tempPassword);
    const updated = await prisma.user.update({
      where: { id: targetUserId },
      data: { passwordHash, mustChangePassword: true },
    });

    // Invalidate all existing refresh tokens so the user is forced to
    // re-authenticate with the new temp password.
    await prisma.refreshToken.updateMany({
      where: { userId: targetUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await AuditService.record({
      action: "USER_PASSWORD_RESET",
      entity: "User",
      entityId: targetUserId,
      actorUserId: ctx.actorUserId,
      actorRole: ctx.actorRole as any,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });

    return {
      tempPassword,
      user: { id: updated.id, email: updated.email, role: updated.role },
    };
  },

  /**
   * CEO-only: soft-delete (deactivate) a user. Sets `isActive=false` and
   * marks `deletedAt`, revokes refresh tokens, but keeps the row for audit
   * trail and FK integrity (assignments, attendance, etc.).
   */
  async deactivateUser(targetUserId: string, ctx: CreateUserContext) {
    if (ctx.actorRole !== "CEO") {
      throw forbidden("Only the CEO can deactivate a user.");
    }
    if (targetUserId === ctx.actorUserId) {
      throw forbidden("You cannot deactivate your own account.");
    }
    const target = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) throw conflict("User not found");

    await prisma.user.update({
      where: { id: targetUserId },
      data: { isActive: false, deletedAt: new Date() },
    });
    await prisma.refreshToken.updateMany({
      where: { userId: targetUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await AuditService.record({
      action: "USER_DEACTIVATED",
      entity: "User",
      entityId: targetUserId,
      actorUserId: ctx.actorUserId,
      actorRole: ctx.actorRole as any,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });
    return { ok: true };
  },

  /** CEO-only: re-activate a previously deactivated user. */
  async reactivateUser(targetUserId: string, ctx: CreateUserContext) {
    if (ctx.actorRole !== "CEO") {
      throw forbidden("Only the CEO can reactivate a user.");
    }
    await prisma.user.update({
      where: { id: targetUserId },
      data: { isActive: true, deletedAt: null },
    });
    await AuditService.record({
      action: "USER_REACTIVATED",
      entity: "User",
      entityId: targetUserId,
      actorUserId: ctx.actorUserId,
      actorRole: ctx.actorRole as any,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });
    return { ok: true };
  },
};
