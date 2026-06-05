import type { NotificationKind } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { logger } from "../config/logger.js";
import { emitBroadcast, emitToUser, emitToUsers } from "../realtime/io.js";
import { EmailService } from "./EmailService.js";
import { incBusiness } from "../config/metrics.js";

/**
 * Single entrypoint for every domain notification.
 *
 *  1. Resolves the user's preferences (inbox on, email on, muted kinds).
 *  2. Writes an in-app `Notification` row (so it shows up in /inbox + bell).
 *  3. Emits `notification:new` over Socket.IO to the user's private room
 *     (so the bell badge increments live + a toast can render immediately).
 *  4. Enqueues an `EmailOutbox` row when email channel is enabled.
 *
 * All steps are best-effort: a failure in one channel never blocks the others
 * (e.g. Socket.IO not yet attached on a script run shouldn't lose the DB row).
 */

type Channel = "INAPP" | "EMAIL";

export type NotifyInput = {
  userId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  href?: string | null;
  data?: Record<string, unknown> | null;
  /** Override the per-user channel list. If omitted, both INAPP+EMAIL run. */
  channels?: Channel[];
  /** If true the email is sent immediately too (skip the durable outbox). */
  emailNow?: boolean;
};

export const NotificationService = {
  /** Fan-out a single notification to one user across all enabled channels. */
  async notify(input: NotifyInput): Promise<void> {
    incBusiness("notifications_sent_total", { kind: input.kind });
    const prefs = await this.getPrefs(input.userId);
    const muted = (prefs.mutedKinds as NotificationKind[]).includes(input.kind);
    const wantInApp = (input.channels ?? ["INAPP", "EMAIL"]).includes("INAPP") && prefs.inAppEnabled && !muted;
    const wantEmail = (input.channels ?? ["INAPP", "EMAIL"]).includes("EMAIL") && prefs.emailEnabled && !muted;

    // 1. In-app row (always persisted unless the user fully disabled inbox).
    let saved: { id: string; createdAt: Date } | null = null;
    if (wantInApp) {
      saved = await prisma.notification.create({
        data: {
          userId: input.userId,
          kind: input.kind,
          title: input.title,
          body: input.body,
          href: input.href ?? null,
          data: (input.data ?? undefined) as any,
        },
        select: { id: true, createdAt: true },
      });
    }

    // 2. Live push.
    if (saved) {
      try {
        emitToUser(input.userId, "notification:new", {
          id: saved.id,
          kind: input.kind,
          title: input.title,
          body: input.body,
          href: input.href ?? null,
          data: input.data ?? null,
          createdAt: saved.createdAt,
        });
      } catch (err) {
        logger.warn({ err, userId: input.userId }, "notify_socket_emit_failed");
      }
    }

    // 3. Email channel.
    if (wantEmail) {
      try {
        const user = await prisma.user.findUnique({
          where: { id: input.userId },
          select: { email: true },
        });
        if (user?.email) {
          const params = {
            to: user.email,
            subject: input.title,
            body: input.body + (input.href ? `\n\nOpen: ${input.href}` : ""),
          };
          if (input.emailNow) await EmailService.send(params);
          else await EmailService.enqueue(params);
        }
      } catch (err) {
        logger.warn({ err, userId: input.userId }, "notify_email_enqueue_failed");
      }
    }
  },

  /** Fan-out the same notification to many users in one call. */
  async notifyMany(userIds: string[], base: Omit<NotifyInput, "userId">): Promise<void> {
    if (userIds.length === 0) return;
    incBusiness("notifications_sent_total", { kind: base.kind });
    // Persist one row per user in a single transaction batch.
    await prisma.notification.createMany({
      data: userIds.map((userId) => ({
        userId,
        kind: base.kind,
        title: base.title,
        body: base.body,
        href: base.href ?? null,
        data: (base.data ?? undefined) as any,
      })),
    });
    // Single fan-out emit — much cheaper than N individual emits.
    try {
      emitToUsers(userIds, "notification:new", {
        kind: base.kind,
        title: base.title,
        body: base.body,
        href: base.href ?? null,
        data: base.data ?? null,
        createdAt: new Date(),
      });
    } catch (err) {
      logger.warn({ err, count: userIds.length }, "notify_many_socket_emit_failed");
    }
    // Enqueue emails for users who haven't opted out.
    try {
      const users = await prisma.user.findMany({
        where: {
          id: { in: userIds },
          notifPrefs: { is: { emailEnabled: true, mutedKinds: { hasSome: [] } } },
        },
        select: { id: true, email: true, notifPrefs: { select: { mutedKinds: true } } },
      });
      const targets = users.filter((u) => !(u.notifPrefs?.mutedKinds ?? []).includes(base.kind));
      await prisma.emailOutbox.createMany({
        data: targets.map((u) => ({
          toEmail: u.email,
          subject: base.title,
          bodyText: base.body + (base.href ? `\n\nOpen: ${base.href}` : ""),
        })),
      });
    } catch (err) {
      logger.warn({ err, count: userIds.length }, "notify_many_email_enqueue_failed");
    }
  },

  /**
   * Broadcast a system-wide event (e.g. results published) AND persist an
   * inbox row for every active user. Use sparingly.
   */
  async broadcast(base: Omit<NotifyInput, "userId">): Promise<void> {
    const users = await prisma.user.findMany({
      where: { isActive: true, deletedAt: null },
      select: { id: true },
    });
    await this.notifyMany(users.map((u) => u.id), base);
    try {
      emitBroadcast(`notification:${base.kind.toLowerCase()}`, {
        title: base.title,
        body: base.body,
        href: base.href ?? null,
        data: base.data ?? null,
        at: new Date(),
      });
    } catch (err) {
      logger.warn({ err }, "notify_broadcast_emit_failed");
    }
  },

  /** Materialise prefs with sensible defaults if no row exists. */
  async getPrefs(userId: string) {
    const row = await prisma.notificationPreference.findUnique({ where: { userId } });
    return (
      row ?? {
        userId,
        inAppEnabled: true,
        emailEnabled: true,
        mutedKinds: [] as NotificationKind[],
      }
    );
  },

  async setPrefs(
    userId: string,
    patch: { inAppEnabled?: boolean; emailEnabled?: boolean; mutedKinds?: NotificationKind[] },
  ) {
    return prisma.notificationPreference.upsert({
      where: { userId },
      create: {
        userId,
        inAppEnabled: patch.inAppEnabled ?? true,
        emailEnabled: patch.emailEnabled ?? true,
        mutedKinds: patch.mutedKinds ?? [],
      },
      update: patch,
    });
  },

  /** List a user's inbox, newest first. */
  async list(userId: string, opts: { take?: number; before?: Date; unreadOnly?: boolean } = {}) {
    return prisma.notification.findMany({
      where: {
        userId,
        ...(opts.before ? { createdAt: { lt: opts.before } } : {}),
        ...(opts.unreadOnly ? { readAt: null } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: Math.min(opts.take ?? 50, 200),
    });
  },

  async unreadCount(userId: string) {
    return prisma.notification.count({ where: { userId, readAt: null } });
  },

  async markRead(userId: string, id: string) {
    return prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
  },

  async markAllRead(userId: string) {
    return prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  },
};
