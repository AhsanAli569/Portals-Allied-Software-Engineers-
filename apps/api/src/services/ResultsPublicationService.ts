import type { Role } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { AuditService } from "./AuditService.js";
import { NotificationService } from "./NotificationService.js";
import { conflict, notFound } from "../utils/errors.js";

/**
 * "Results day" gate — Phase 4.
 *
 * Only the CEO can publish or unpublish. While there is no active (unrevoked) row,
 * interns must not see totalMarks / PASS/FAIL / certificate link in their portal.
 * After publication every intern dashboard reveals the final result + the CEO's
 * announcement message.
 */
export const ResultsPublicationService = {
  async getActive() {
    return prisma.resultsPublication.findFirst({
      where: { revokedAt: null },
      orderBy: { publishedAt: "desc" },
    });
  },

  async publish(opts: { actorUserId: string; actorRole: Role; ip?: string; userAgent?: string; message: string }) {
    const existing = await this.getActive();
    if (existing) throw conflict("Results are already published. Unpublish first to re-announce.");
    const row = await prisma.resultsPublication.create({
      data: {
        publishedByUserId: opts.actorUserId,
        message: opts.message,
      },
    });
    await AuditService.record({
      actorUserId: opts.actorUserId,
      actorRole: opts.actorRole,
      ip: opts.ip,
      userAgent: opts.userAgent,
      action: "RESULTS_PUBLISHED",
      entity: "ResultsPublication",
      entityId: row.id,
      before: null,
      after: { publishedAt: row.publishedAt, message: row.message },
    });

    // Every active intern is notified simultaneously. The intern dashboard
    // already gates the headline numbers on this row, so the bell + inbox + a
    // socket broadcast is all the UX needs.
    const interns = await prisma.internProfile.findMany({
      where: { user: { isActive: true, deletedAt: null } },
      select: { userId: true },
    });
    await NotificationService.notifyMany(
      interns.map((i) => i.userId),
      {
        kind: "RESULTS_PUBLISHED",
        title: "Final results are now live",
        body: opts.message,
        href: "/intern",
        data: { publishedAt: row.publishedAt },
      },
    );

    return row;
  },

  async unpublish(opts: { actorUserId: string; actorRole: Role; ip?: string; userAgent?: string; reason: string }) {
    const active = await this.getActive();
    if (!active) throw notFound("No active results publication");
    const updated = await prisma.resultsPublication.update({
      where: { id: active.id },
      data: {
        revokedAt: new Date(),
        revokedByUserId: opts.actorUserId,
        revokeReason: opts.reason,
      },
    });
    await AuditService.record({
      actorUserId: opts.actorUserId,
      actorRole: opts.actorRole,
      ip: opts.ip,
      userAgent: opts.userAgent,
      action: "RESULTS_UNPUBLISHED",
      entity: "ResultsPublication",
      entityId: active.id,
      before: { publishedAt: active.publishedAt },
      after: { revokedAt: updated.revokedAt, reason: opts.reason },
    });
    return updated;
  },

  async isPublished() {
    return !!(await this.getActive());
  },
};
