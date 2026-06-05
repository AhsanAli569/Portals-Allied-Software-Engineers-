import type { CertificateType, Role } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { AuditService } from "./AuditService.js";
import { IdentityService, type IdentityKey } from "./IdentityService.js";
import { EvaluationService } from "./EvaluationService.js";
import { NotificationService } from "./NotificationService.js";
import { badRequest, conflict, forbidden, notFound, unprocessable } from "../utils/errors.js";

const TYPE_PREFIX: Record<CertificateType, { code: string; key: IdentityKey }> = {
  INTERNSHIP: { code: "INT", key: "CERTIFICATE_INT" },
  APPRECIATION: { code: "APP", key: "CERTIFICATE_APP" },
  EMPLOYMENT: { code: "EMP", key: "CERTIFICATE_EMP" },
  EXPERIENCE: { code: "EXP", key: "CERTIFICATE_EXP" },
};

function pad(n: string | number, width = 5) {
  return String(n).padStart(width, "0");
}

/**
 * Certificates — Phase 4.
 *
 * Issuance rules (server-side single source of truth):
 *   - Only roles with `certificate:issue` may issue. Theme/template is fixed in the UI;
 *     this service does not store template/style data, only the labeled fields.
 *   - For INTERNSHIP type, a `subjectUserId` is required AND the intern's evaluation
 *     must be `PASS` (handled by EvaluationService thresholds: attendance≥70% AND total≥60).
 *     CEO can override with `force=true`.
 *   - Certificate ID is monotonically allocated per type via IdentitySequence
 *     (e.g. ASE-INT-00001, ASE-EMP-00001) — never reused, even if revoked.
 *   - A snapshot of the rendered values is persisted for tamper-evidence and used
 *     by the public `/verify/:certificateId` endpoint.
 *   - Revocation does not delete the certificate; it flips the status and is auditable.
 */
export const CertificateService = {
  async issue(opts: {
    actorUserId: string;
    actorRole: Role;
    ip?: string;
    userAgent?: string;
    type: CertificateType;
    subjectUserId?: string;
    recipientName: string;
    recipientCnic?: string;
    field?: string;
    role?: string;
    fromDate?: string;
    toDate?: string;
    bodyOverride?: string;
    /** CEO-only escape hatch to bypass evaluation threshold for INTERNSHIP. */
    force?: boolean;
  }) {
    if (opts.type === "INTERNSHIP") {
      if (!opts.subjectUserId) throw badRequest("Internship certificates require subjectUserId");
      const intern = await prisma.internProfile.findUnique({ where: { userId: opts.subjectUserId } });
      if (!intern) throw notFound("Intern profile not found for subject user");
      const snapshot = await EvaluationService.getSnapshot(intern.id);
      if (snapshot.status !== "PASS" && !opts.force) {
        throw unprocessable(
          `Intern is not eligible (status=${snapshot.status}, total=${snapshot.totalMarks}, attendance%=${snapshot.breakdown.attendance.attendancePct}). Pass thresholds: attendance≥70%, total≥60.`,
          { snapshot },
        );
      }
      if (opts.force && opts.actorRole !== "CEO") {
        throw forbidden("Only CEO may force-issue an internship certificate");
      }
    }

    const prefix = TYPE_PREFIX[opts.type];
    const { code, key } = prefix;
    const seq = await IdentityService.allocate(key, opts.subjectUserId ?? null);
    const certificateId = `ASE-${code}-${pad(seq)}`;

    const fromDate = opts.fromDate ? new Date(opts.fromDate + "T00:00:00Z") : null;
    const toDate = opts.toDate ? new Date(opts.toDate + "T00:00:00Z") : null;

    const snapshot = {
      certificateId,
      type: opts.type,
      recipientName: opts.recipientName,
      recipientCnic: opts.recipientCnic ?? null,
      field: opts.field ?? null,
      role: opts.role ?? null,
      fromDate: fromDate?.toISOString() ?? null,
      toDate: toDate?.toISOString() ?? null,
      bodyOverride: opts.bodyOverride ?? null,
      issuedAt: new Date().toISOString(),
      issuedByUserId: opts.actorUserId,
    };

    const created = await prisma.certificate.create({
      data: {
        certificateId,
        type: opts.type,
        subjectUserId: opts.subjectUserId ?? null,
        recipientName: opts.recipientName,
        recipientCnic: opts.recipientCnic ?? null,
        field: opts.field ?? null,
        role: opts.role ?? null,
        fromDate,
        toDate,
        bodyOverride: opts.bodyOverride ?? null,
        issuedByUserId: opts.actorUserId,
        snapshot: snapshot as any,
      },
    });

    await AuditService.record({
      actorUserId: opts.actorUserId,
      actorRole: opts.actorRole,
      ip: opts.ip,
      userAgent: opts.userAgent,
      action: "CERTIFICATE_ISSUED",
      entity: "Certificate",
      entityId: created.id,
      before: null,
      after: snapshot,
      meta: { type: opts.type, certificateId, forced: !!opts.force },
    });

    // Notify the certificate subject (if linked to a user) so it appears in
    // their portal inbox + bell instantly.
    if (created.subjectUserId) {
      await NotificationService.notify({
        userId: created.subjectUserId,
        kind: "CERTIFICATE_ISSUED",
        title: `Certificate issued: ${opts.type}`,
        body: `Your ${opts.type.toLowerCase()} certificate (${certificateId}) is ready. Open it from your portal to view or print.`,
        href: `/cert/${created.id}`,
        data: { certificateId, type: opts.type },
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
    const cert = await prisma.certificate.findUnique({ where: { id: opts.id } });
    if (!cert) throw notFound("Certificate not found");
    if (cert.status === "REVOKED") throw conflict("Certificate is already revoked");
    const updated = await prisma.certificate.update({
      where: { id: cert.id },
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
      action: "CERTIFICATE_REVOKED",
      entity: "Certificate",
      entityId: cert.id,
      before: { status: cert.status },
      after: { status: "REVOKED", reason: opts.reason },
      meta: { certificateId: cert.certificateId },
    });

    if (cert.subjectUserId) {
      await NotificationService.notify({
        userId: cert.subjectUserId,
        kind: "CERTIFICATE_REVOKED",
        title: `Certificate revoked: ${cert.certificateId}`,
        body: `Reason: ${opts.reason}. Please contact HR for any clarification.`,
        href: `/cert/${cert.id}`,
        data: { certificateId: cert.certificateId, reason: opts.reason },
      });
    }

    return updated;
  },

  async list(opts: { type?: CertificateType; subjectUserId?: string; q?: string; limit?: number } = {}) {
    return prisma.certificate.findMany({
      where: {
        type: opts.type,
        subjectUserId: opts.subjectUserId,
        OR: opts.q
          ? [
              { certificateId: { contains: opts.q, mode: "insensitive" } },
              { recipientName: { contains: opts.q, mode: "insensitive" } },
            ]
          : undefined,
      },
      orderBy: { issuedAt: "desc" },
      take: Math.min(opts.limit ?? 200, 1000),
    });
  },

  async get(id: string) {
    return prisma.certificate.findUnique({ where: { id } });
  },

  /** Public verification by human certificate id (used by /verify page). */
  async getByCertificateId(certificateId: string) {
    return prisma.certificate.findUnique({ where: { certificateId } });
  },
};
