import type { Role } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { AuditService } from "./AuditService.js";
import { IdentityService } from "./IdentityService.js";
import { NotificationService } from "./NotificationService.js";
import { conflict, notFound } from "../utils/errors.js";

function pad(n: string | number, width = 5) {
  return String(n).padStart(width, "0");
}

/**
 * Offer / employment-confirmation letters — Phase 4.
 *
 *   - Theme/UI is fixed in the React template; this service only stores the labeled fields.
 *   - Reference number is monotonic via IdentitySequence: ASE-LTR-00001.
 *   - Revocation does not delete the letter; it flips the status and is auditable.
 *   - Allowed actors: AUTOMATION + CEO (perm `letter:issue`).
 */
export const LetterService = {
  async issue(opts: {
    actorUserId: string;
    actorRole: Role;
    ip?: string;
    userAgent?: string;
    subject: string;
    subjectUserId?: string;
    applicantId?: string;
    recipientName: string;
    recipientCnic?: string;
    designation?: string;
    salary?: string;
    body: string;
    bullets?: string[];
    dated?: string;
  }) {
    const seq = await IdentityService.allocate("OFFER_LETTER", opts.subjectUserId ?? null);
    const refNo = `ASE-LTR-${pad(seq)}`;
    const dated = opts.dated ? new Date(opts.dated + "T00:00:00Z") : new Date();

    const created = await prisma.offerLetter.create({
      data: {
        refNo,
        subject: opts.subject,
        subjectUserId: opts.subjectUserId ?? null,
        applicantId: opts.applicantId ?? null,
        recipientName: opts.recipientName,
        recipientCnic: opts.recipientCnic ?? null,
        designation: opts.designation ?? null,
        salary: opts.salary ?? null,
        body: opts.body,
        bullets: (opts.bullets ?? null) as any,
        dated,
        issuedByUserId: opts.actorUserId,
      },
    });

    await AuditService.record({
      actorUserId: opts.actorUserId,
      actorRole: opts.actorRole,
      ip: opts.ip,
      userAgent: opts.userAgent,
      action: "LETTER_ISSUED",
      entity: "OfferLetter",
      entityId: created.id,
      before: null,
      after: { refNo, subject: opts.subject, recipientName: opts.recipientName },
      meta: { refNo },
    });

    if (created.subjectUserId) {
      await NotificationService.notify({
        userId: created.subjectUserId,
        kind: "LETTER_ISSUED",
        title: `Letter issued: ${opts.subject}`,
        body: `Ref ${refNo}. Open it from your portal to view or print.`,
        href: `/letter/${created.id}`,
        data: { refNo, subject: opts.subject },
      });
    }

    return created;
  },

  async revoke(opts: {
    actorUserId: string;
    actorRole: Role;
    ip?: string;
    userAgent?: string;
    id: string;
    reason: string;
  }) {
    const letter = await prisma.offerLetter.findUnique({ where: { id: opts.id } });
    if (!letter) throw notFound("Letter not found");
    if (letter.status === "REVOKED") throw conflict("Letter is already revoked");
    const updated = await prisma.offerLetter.update({
      where: { id: letter.id },
      data: {
        status: "REVOKED",
        revokedByUserId: opts.actorUserId,
        revokedAt: new Date(),
        revokeReason: opts.reason,
      },
    });
    await AuditService.record({
      actorUserId: opts.actorUserId,
      actorRole: opts.actorRole,
      ip: opts.ip,
      userAgent: opts.userAgent,
      action: "LETTER_REVOKED",
      entity: "OfferLetter",
      entityId: letter.id,
      before: { status: letter.status },
      after: { status: "REVOKED", reason: opts.reason },
      meta: { refNo: letter.refNo },
    });

    if (letter.subjectUserId) {
      await NotificationService.notify({
        userId: letter.subjectUserId,
        kind: "LETTER_REVOKED",
        title: `Letter revoked: ${letter.refNo}`,
        body: `Reason: ${opts.reason}. Please contact HR for any clarification.`,
        href: `/letter/${letter.id}`,
        data: { refNo: letter.refNo, reason: opts.reason },
      });
    }

    return updated;
  },

  async list(opts: { q?: string; limit?: number } = {}) {
    return prisma.offerLetter.findMany({
      where: opts.q
        ? {
            OR: [
              { refNo: { contains: opts.q, mode: "insensitive" } },
              { recipientName: { contains: opts.q, mode: "insensitive" } },
              { subject: { contains: opts.q, mode: "insensitive" } },
            ],
          }
        : undefined,
      orderBy: { dated: "desc" },
      take: Math.min(opts.limit ?? 200, 1000),
    });
  },

  async get(id: string) {
    return prisma.offerLetter.findUnique({ where: { id } });
  },
  async getByRef(refNo: string) {
    return prisma.offerLetter.findUnique({ where: { refNo } });
  },
};
