import type { Role } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { AuditService } from "./AuditService.js";
import { NotificationService } from "./NotificationService.js";
import { notFound } from "../utils/errors.js";

/**
 * Presentation evaluation — Phase 4.
 * One canonical row per intern (upsert). Score is on the 0–10 scale; EvaluationService
 * scales it to the 10-point component of the overall mark.
 *
 * Allowed actors: SUPERVISOR (presentation:evaluate) for their own interns,
 * AUTOMATION and CEO unrestricted.
 */
export const PresentationService = {
  async upsert(opts: {
    actorUserId: string;
    actorRole: Role;
    ip?: string;
    userAgent?: string;
    internId: string;
    score: number;
    contentScore?: number;
    deliveryScore?: number;
    qaScore?: number;
    notes?: string;
  }) {
    const intern = await prisma.internProfile.findUnique({ where: { id: opts.internId } });
    if (!intern) throw notFound("Intern not found");

    const before = await prisma.presentationEvaluation.findUnique({ where: { internId: opts.internId } });

    const saved = await prisma.presentationEvaluation.upsert({
      where: { internId: opts.internId },
      create: {
        internId: opts.internId,
        score: opts.score,
        contentScore: opts.contentScore ?? null,
        deliveryScore: opts.deliveryScore ?? null,
        qaScore: opts.qaScore ?? null,
        notes: opts.notes ?? null,
        evaluatedByUserId: opts.actorUserId,
      },
      update: {
        score: opts.score,
        contentScore: opts.contentScore ?? null,
        deliveryScore: opts.deliveryScore ?? null,
        qaScore: opts.qaScore ?? null,
        notes: opts.notes ?? null,
        evaluatedByUserId: opts.actorUserId,
      },
    });

    await AuditService.record({
      actorUserId: opts.actorUserId,
      actorRole: opts.actorRole,
      ip: opts.ip,
      userAgent: opts.userAgent,
      action: before ? "PRESENTATION_UPDATED" : "PRESENTATION_RECORDED",
      entity: "PresentationEvaluation",
      entityId: saved.id,
      before: before
        ? { score: Number(before.score), notes: before.notes }
        : null,
      after: { score: Number(saved.score), notes: saved.notes },
      meta: { internId: opts.internId },
    });

    // Inform the intern that their presentation has been evaluated. The final
    // total / pass-fail is still gated by the CEO's results publication, so we
    // only mention the presentation score here (already visible in the breakdown).
    await NotificationService.notify({
      userId: intern.userId,
      kind: "PRESENTATION_RECORDED",
      title: "Presentation evaluated",
      body: `Your presentation has been scored ${Number(saved.score).toFixed(1)}/10. Final result will be revealed when the CEO publishes results.`,
      href: "/intern",
      data: { score: Number(saved.score) },
    });

    return saved;
  },

  async get(internId: string) {
    return prisma.presentationEvaluation.findUnique({ where: { internId } });
  },
};
