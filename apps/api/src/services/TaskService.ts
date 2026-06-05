import type { Role, TaskPriority, TaskStatus } from "@prisma/client";
import { TASK_STATUS_TRANSITIONS } from "@portals/shared";
import { prisma } from "../db/prisma.js";
import { AuditService } from "./AuditService.js";
import { NotificationService } from "./NotificationService.js";
import { badRequest, forbidden, notFound } from "../utils/errors.js";

/**
 * Cross-team task board (Phase 6).
 *
 * Visibility model:
 *   - The creator can always see + edit their own tasks.
 *   - Assignees + watchers can see and update status / comment.
 *   - CEO + DIRECTOR + ADMIN_HR have read-all access via `task:assign` perm.
 *
 * Status transitions are gated by the {@link TASK_STATUS_TRANSITIONS} map
 * shared with the client so the UI can hide invalid actions.
 */
export const TaskService = {
  async create(opts: {
    actorUserId: string;
    actorRole: Role;
    ip?: string;
    userAgent?: string;
    title: string;
    description?: string;
    status?: TaskStatus;
    priority?: TaskPriority;
    tag?: string;
    dueAt?: Date;
    assigneeUserIds?: string[];
    watcherUserIds?: string[];
  }) {
    const t = await prisma.$transaction(async (tx) => {
      const created = await tx.task.create({
        data: {
          title: opts.title,
          description: opts.description ?? null,
          status: opts.status ?? "TODO",
          priority: opts.priority ?? "MEDIUM",
          tag: opts.tag ?? null,
          dueAt: opts.dueAt ?? null,
          createdByUserId: opts.actorUserId,
        },
      });
      const allAssign = [
        ...(opts.assigneeUserIds ?? []).map((u) => ({ userId: u, isWatcher: false })),
        ...(opts.watcherUserIds ?? []).map((u) => ({ userId: u, isWatcher: true })),
      ];
      // Deduplicate by userId — assignee role wins over watcher.
      const dedup = new Map<string, { userId: string; isWatcher: boolean }>();
      for (const r of allAssign) {
        const ex = dedup.get(r.userId);
        if (!ex || (ex.isWatcher && !r.isWatcher)) dedup.set(r.userId, r);
      }
      if (dedup.size > 0) {
        await tx.taskAssignment.createMany({
          data: [...dedup.values()].map((a) => ({ taskId: created.id, ...a })),
        });
      }
      await tx.taskActivity.create({
        data: { taskId: created.id, actorUserId: opts.actorUserId, kind: "CREATED" },
      });
      return created;
    });

    await AuditService.record({
      actorUserId: opts.actorUserId,
      actorRole: opts.actorRole,
      ip: opts.ip,
      userAgent: opts.userAgent,
      action: "TASK_CREATED",
      entity: "Task",
      entityId: t.id,
      after: { title: t.title, status: t.status, priority: t.priority },
    });

    // Notify newly-assigned users (not watchers — they get a separate quieter
    // path on real activity).
    const assigneeIds = [...(opts.assigneeUserIds ?? [])];
    if (assigneeIds.length > 0) {
      await NotificationService.notifyMany(assigneeIds, {
        kind: "TASK_ASSIGNED",
        title: `Task assigned: ${t.title}`,
        body: t.dueAt ? `Due ${t.dueAt.toLocaleString()}.` : "No due date set.",
        href: `/tasks/${t.id}`,
        data: { taskId: t.id, status: t.status, priority: t.priority },
      });
    }

    return t;
  },

  async update(opts: {
    actorUserId: string;
    actorRole: Role;
    id: string;
    patch: { title?: string; description?: string | null; priority?: TaskPriority; tag?: string | null; dueAt?: Date | null };
  }) {
    const t = await this.getViewable(opts.id, opts.actorUserId, opts.actorRole);
    // Only owners + creator + admins can edit metadata; assignees can only
    // change status (handled by changeStatus).
    if (!(await this.canManage(t.id, opts.actorUserId, opts.actorRole))) {
      throw forbidden("Only the creator or an admin can edit task details");
    }
    const updated = await prisma.task.update({ where: { id: t.id }, data: opts.patch });
    await prisma.taskActivity.create({
      data: { taskId: t.id, actorUserId: opts.actorUserId, kind: "UPDATED", payload: opts.patch as any },
    });
    return updated;
  },

  async changeStatus(opts: { actorUserId: string; actorRole: Role; id: string; next: TaskStatus }) {
    const t = await this.getViewable(opts.id, opts.actorUserId, opts.actorRole);
    const allowed = TASK_STATUS_TRANSITIONS[t.status as keyof typeof TASK_STATUS_TRANSITIONS] ?? [];
    if (!allowed.includes(opts.next)) {
      throw badRequest(`Cannot transition ${t.status} → ${opts.next}`);
    }
    // Assignee or owner or admin
    const isAssignee = await prisma.taskAssignment.findFirst({
      where: { taskId: t.id, userId: opts.actorUserId, isWatcher: false },
    });
    if (!isAssignee && !(await this.canManage(t.id, opts.actorUserId, opts.actorRole))) {
      throw forbidden("Only an assignee or the creator can change status");
    }

    const updated = await prisma.task.update({
      where: { id: t.id },
      data: {
        status: opts.next,
        completedAt: opts.next === "DONE" ? new Date() : opts.next === "CANCELLED" ? null : t.completedAt,
      },
    });
    await prisma.taskActivity.create({
      data: {
        taskId: t.id,
        actorUserId: opts.actorUserId,
        kind: "STATUS_CHANGED",
        payload: { from: t.status, to: opts.next } as any,
      },
    });

    // Notify all watchers + assignees (except the actor) about the change.
    const subs = await prisma.taskAssignment.findMany({
      where: { taskId: t.id, NOT: { userId: opts.actorUserId } },
      select: { userId: true },
    });
    if (subs.length > 0) {
      await NotificationService.notifyMany(
        subs.map((s) => s.userId),
        {
          kind: "TASK_STATUS_CHANGED",
          title: `Task status: ${t.title}`,
          body: `Moved from ${t.status} → ${opts.next}.`,
          href: `/tasks/${t.id}`,
          data: { taskId: t.id, from: t.status, to: opts.next },
        },
      );
    }
    return updated;
  },

  async assign(opts: { actorUserId: string; actorRole: Role; id: string; userId: string; isWatcher: boolean }) {
    const t = await this.getViewable(opts.id, opts.actorUserId, opts.actorRole);
    if (!(await this.canManage(t.id, opts.actorUserId, opts.actorRole))) {
      throw forbidden("Only the creator or an admin can manage assignments");
    }
    const row = await prisma.taskAssignment.upsert({
      where: { taskId_userId: { taskId: t.id, userId: opts.userId } },
      create: { taskId: t.id, userId: opts.userId, isWatcher: opts.isWatcher },
      update: { isWatcher: opts.isWatcher },
    });
    await prisma.taskActivity.create({
      data: {
        taskId: t.id,
        actorUserId: opts.actorUserId,
        kind: "ASSIGNEE_ADDED",
        payload: { userId: opts.userId, isWatcher: opts.isWatcher } as any,
      },
    });
    if (!opts.isWatcher) {
      await NotificationService.notify({
        userId: opts.userId,
        kind: "TASK_ASSIGNED",
        title: `Task assigned: ${t.title}`,
        body: t.dueAt ? `Due ${t.dueAt.toLocaleString()}.` : "No due date set.",
        href: `/tasks/${t.id}`,
        data: { taskId: t.id },
      });
    }
    return row;
  },

  async unassign(opts: { actorUserId: string; actorRole: Role; id: string; userId: string }) {
    const t = await this.getViewable(opts.id, opts.actorUserId, opts.actorRole);
    if (!(await this.canManage(t.id, opts.actorUserId, opts.actorRole))) {
      throw forbidden("Only the creator or an admin can manage assignments");
    }
    await prisma.taskAssignment.deleteMany({ where: { taskId: t.id, userId: opts.userId } });
    await prisma.taskActivity.create({
      data: {
        taskId: t.id,
        actorUserId: opts.actorUserId,
        kind: "ASSIGNEE_REMOVED",
        payload: { userId: opts.userId } as any,
      },
    });
  },

  async comment(opts: { actorUserId: string; actorRole: Role; id: string; body: string }) {
    const t = await this.getViewable(opts.id, opts.actorUserId, opts.actorRole);
    const c = await prisma.taskComment.create({
      data: { taskId: t.id, userId: opts.actorUserId, body: opts.body },
    });
    await prisma.taskActivity.create({
      data: { taskId: t.id, actorUserId: opts.actorUserId, kind: "COMMENTED", payload: { commentId: c.id } as any },
    });

    const subs = await prisma.taskAssignment.findMany({
      where: { taskId: t.id, NOT: { userId: opts.actorUserId } },
      select: { userId: true },
    });
    if (subs.length > 0) {
      await NotificationService.notifyMany(
        subs.map((s) => s.userId),
        {
          kind: "TASK_COMMENTED",
          title: `New comment on: ${t.title}`,
          body: opts.body.length > 200 ? opts.body.slice(0, 197) + "…" : opts.body,
          href: `/tasks/${t.id}`,
          data: { taskId: t.id, commentId: c.id },
        },
      );
    }
    return c;
  },

  async list(opts: {
    userId: string;
    role: Role;
    scope?: "mine" | "all";
    status?: TaskStatus;
    take?: number;
  }) {
    const isAdmin = ["CEO", "DIRECTOR", "ADMIN_HR"].includes(opts.role);
    const wantAll = opts.scope === "all" && isAdmin;

    const where: any = { archivedAt: null };
    if (opts.status) where.status = opts.status;
    if (!wantAll) {
      where.OR = [
        { createdByUserId: opts.userId },
        { assignments: { some: { userId: opts.userId } } },
      ];
    }
    return prisma.task.findMany({
      where,
      orderBy: [{ status: "asc" }, { dueAt: "asc" }, { createdAt: "desc" }],
      take: Math.min(opts.take ?? 200, 1000),
      include: {
        assignments: { include: { /* user not relation here; resolved client-side */ } },
        _count: { select: { comments: true } },
      },
    });
  },

  async getDetail(id: string, userId: string, role: Role) {
    const t = await this.getViewable(id, userId, role);
    const [assignments, comments, activities] = await Promise.all([
      prisma.taskAssignment.findMany({ where: { taskId: t.id } }),
      prisma.taskComment.findMany({ where: { taskId: t.id }, orderBy: { createdAt: "asc" } }),
      prisma.taskActivity.findMany({ where: { taskId: t.id }, orderBy: { createdAt: "asc" } }),
    ]);
    return { ...t, assignments, comments, activities };
  },

  async archive(opts: { actorUserId: string; actorRole: Role; id: string }) {
    const t = await this.getViewable(opts.id, opts.actorUserId, opts.actorRole);
    if (!(await this.canManage(t.id, opts.actorUserId, opts.actorRole))) {
      throw forbidden("Only the creator or an admin can archive a task");
    }
    return prisma.task.update({ where: { id: t.id }, data: { archivedAt: new Date() } });
  },

  /* ------------------------------ helpers ------------------------------ */

  async getViewable(id: string, userId: string, role: Role) {
    const t = await prisma.task.findUnique({ where: { id } });
    if (!t || t.archivedAt) throw notFound("Task not found");
    if (["CEO", "DIRECTOR", "ADMIN_HR"].includes(role)) return t;
    if (t.createdByUserId === userId) return t;
    const sub = await prisma.taskAssignment.findFirst({ where: { taskId: id, userId } });
    if (sub) return t;
    throw forbidden("You don't have access to this task");
  },

  async canManage(taskId: string, userId: string, role: Role): Promise<boolean> {
    if (["CEO", "DIRECTOR", "ADMIN_HR"].includes(role)) return true;
    const t = await prisma.task.findUnique({ where: { id: taskId }, select: { createdByUserId: true } });
    return !!t && t.createdByUserId === userId;
  },
};
