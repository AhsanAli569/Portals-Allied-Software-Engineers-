import type { AnnouncementAudience, Role } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { AuditService } from "./AuditService.js";
import { NotificationService } from "./NotificationService.js";
import { forbidden, notFound } from "../utils/errors.js";

/**
 * Announcement broadcasts (Phase 6).
 *
 * Authoring permissions:
 *   - `announcement:create_public`  → audience=EVERYONE
 *   - `announcement:create_role`    → audience=ROLES (subset of company-wide)
 *   - `announcement:create_private` → audience=USERS (specific recipients)
 *
 * Audience resolution materialises a list of user IDs so the read state and
 * the notification fan-out are both bounded and observable.
 */
export const AnnouncementService = {
  async create(opts: {
    actorUserId: string;
    actorRole: Role;
    actorPerms: string[];
    ip?: string;
    userAgent?: string;
    title: string;
    body: string;
    audience: AnnouncementAudience;
    audienceRoles?: Role[];
    audienceUserIds?: string[];
    pinned?: boolean;
    expiresAt?: Date | null;
  }) {
    // RBAC — must hold the perm for the chosen audience.
    const need =
      opts.audience === "EVERYONE"
        ? "announcement:create_public"
        : opts.audience === "ROLES"
          ? "announcement:create_role"
          : "announcement:create_private";
    if (!opts.actorPerms.includes(need)) {
      throw forbidden(`Missing permission ${need} for audience ${opts.audience}`);
    }

    const created = await prisma.announcement.create({
      data: {
        title: opts.title,
        body: opts.body,
        audience: opts.audience,
        audienceRoles: opts.audienceRoles ?? [],
        audienceUserIds: opts.audienceUserIds ?? [],
        pinned: opts.pinned ?? false,
        expiresAt: opts.expiresAt ?? null,
        authorUserId: opts.actorUserId,
      },
    });

    await AuditService.record({
      actorUserId: opts.actorUserId,
      actorRole: opts.actorRole,
      ip: opts.ip,
      userAgent: opts.userAgent,
      action: "ANNOUNCEMENT_CREATED",
      entity: "Announcement",
      entityId: created.id,
      after: { audience: opts.audience, pinned: created.pinned, title: opts.title },
    });

    // Fan out to every targeted user via NotificationService (live + email).
    const targetIds = await this.resolveAudienceUserIds(created);
    if (targetIds.length > 0) {
      await NotificationService.notifyMany(targetIds, {
        kind: "ANNOUNCEMENT",
        title: created.title,
        body: created.body.length > 280 ? created.body.slice(0, 277) + "…" : created.body,
        href: `/announcements/${created.id}`,
        data: { announcementId: created.id, pinned: created.pinned },
      });
    }

    return created;
  },

  async update(opts: {
    actorUserId: string;
    actorRole: Role;
    id: string;
    patch: { title?: string; body?: string; pinned?: boolean; expiresAt?: Date | null };
  }) {
    const a = await prisma.announcement.findUnique({ where: { id: opts.id } });
    if (!a) throw notFound("Announcement not found");
    // Only the author or CEO/Director can edit.
    if (a.authorUserId !== opts.actorUserId && opts.actorRole !== "CEO" && opts.actorRole !== "DIRECTOR") {
      throw forbidden("Only the author can edit this announcement");
    }
    return prisma.announcement.update({ where: { id: opts.id }, data: opts.patch });
  },

  async archive(opts: { actorUserId: string; actorRole: Role; id: string }) {
    const a = await prisma.announcement.findUnique({ where: { id: opts.id } });
    if (!a) throw notFound("Announcement not found");
    if (a.authorUserId !== opts.actorUserId && opts.actorRole !== "CEO" && opts.actorRole !== "DIRECTOR") {
      throw forbidden("Only the author can archive this announcement");
    }
    return prisma.announcement.update({
      where: { id: opts.id },
      data: { archivedAt: new Date(), pinned: false },
    });
  },

  /** Compute the concrete list of user IDs that should see this announcement. */
  async resolveAudienceUserIds(a: {
    audience: AnnouncementAudience;
    audienceRoles: Role[];
    audienceUserIds: string[];
  }): Promise<string[]> {
    if (a.audience === "USERS") return a.audienceUserIds;
    const where: any = { isActive: true, deletedAt: null };
    if (a.audience === "ROLES") where.role = { in: a.audienceRoles };
    const users = await prisma.user.findMany({ where, select: { id: true } });
    return users.map((u: { id: string }) => u.id);
  },

  /** List visible-to-user announcements with read-state + dismissed flag. */
  async listForUser(userId: string, role: Role, opts: { take?: number; activeOnly?: boolean } = {}) {
    const now = new Date();
    const baseFilter: any = {
      archivedAt: null,
      OR: [
        { audience: "EVERYONE" },
        { audience: "ROLES", audienceRoles: { has: role } },
        { audience: "USERS", audienceUserIds: { has: userId } },
      ],
    };
    if (opts.activeOnly) {
      baseFilter.AND = [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }];
    }
    const rows = await prisma.announcement.findMany({
      where: baseFilter,
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
      take: Math.min(opts.take ?? 50, 200),
      include: { reads: { where: { userId }, select: { readAt: true, dismissedAt: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      body: r.body,
      audience: r.audience,
      pinned: r.pinned,
      expiresAt: r.expiresAt,
      createdAt: r.createdAt,
      authorUserId: r.authorUserId,
      readAt: r.reads[0]?.readAt ?? null,
      dismissedAt: r.reads[0]?.dismissedAt ?? null,
    }));
  },

  /** Active pinned banner(s) for the given user — capped to 3 to avoid clutter. */
  async pinnedFor(userId: string, role: Role) {
    const all = await this.listForUser(userId, role, { activeOnly: true, take: 20 });
    return all.filter((a) => a.pinned && !a.dismissedAt).slice(0, 3);
  },

  async getOne(id: string, userId: string, role: Role) {
    const a = await prisma.announcement.findUnique({
      where: { id },
      include: { reads: { where: { userId } } },
    });
    if (!a || a.archivedAt) throw notFound("Announcement not found");
    // Audience check
    if (a.audience === "ROLES" && !a.audienceRoles.includes(role)) throw forbidden();
    if (a.audience === "USERS" && !a.audienceUserIds.includes(userId)) throw forbidden();
    return a;
  },

  async markRead(userId: string, id: string) {
    return prisma.announcementRead.upsert({
      where: { announcementId_userId: { announcementId: id, userId } },
      create: { announcementId: id, userId },
      update: {}, // existing readAt stays
    });
  },

  async dismiss(userId: string, id: string) {
    return prisma.announcementRead.upsert({
      where: { announcementId_userId: { announcementId: id, userId } },
      create: { announcementId: id, userId, dismissedAt: new Date() },
      update: { dismissedAt: new Date() },
    });
  },
};
