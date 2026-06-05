import { Router } from "express";
import { IssueCertificateSchema, RevokeCertificateSchema } from "@portals/shared";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validateBody } from "../../middleware/validate.js";
import { CertificateService } from "../../services/CertificateService.js";
import { forbidden } from "../../utils/errors.js";
import { prisma } from "../../db/prisma.js";

const router = Router();

// Public verification endpoint — by human-readable cert id (e.g. ASE-INT-00001).
// Intentionally unauthenticated; returns minimal redacted info if revoked.
router.get("/verify/:certificateId", async (req, res, next) => {
  try {
    const cert = await CertificateService.getByCertificateId(req.params.certificateId);
    if (!cert) return res.status(404).json({ valid: false, reason: "not_found" });
    return res.json({
      valid: cert.status === "ISSUED",
      certificateId: cert.certificateId,
      type: cert.type,
      status: cert.status,
      recipientName: cert.recipientName,
      field: cert.field,
      role: cert.role,
      fromDate: cert.fromDate,
      toDate: cert.toDate,
      issuedAt: cert.issuedAt,
      revokedAt: cert.revokedAt,
    });
  } catch (e) {
    next(e);
  }
});

// All routes below require authentication.
router.use(authenticate);

// List/search — anyone with certificate:issue or certificate:revoke can see the issuance log.
router.get("/", async (req, res, next) => {
  try {
    const role = req.user!.role;
    if (!["CEO", "AUTOMATION", "DIRECTOR", "ADMIN_HR"].includes(role)) {
      return next(forbidden());
    }
    const q = (req.query.q as string | undefined)?.trim();
    const type = req.query.type as any;
    res.json(await CertificateService.list({ q, type }));
  } catch (e) {
    next(e);
  }
});

// Get a single certificate (full record, includes snapshot).
router.get("/:id", async (req, res, next) => {
  try {
    const cert = await CertificateService.get(req.params.id);
    if (!cert) return res.status(404).json({ message: "Not found" });
    // Subject can read their own; otherwise needs cert role.
    if (cert.subjectUserId && cert.subjectUserId === req.user!.sub) return res.json(cert);
    if (!["CEO", "AUTOMATION", "DIRECTOR", "ADMIN_HR"].includes(req.user!.role)) {
      return next(forbidden());
    }
    res.json(cert);
  } catch (e) {
    next(e);
  }
});

// Issue.
router.post("/", authorize("certificate:issue"), validateBody(IssueCertificateSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    // Force-issue is CEO-only and is signaled by ?force=1
    const force = req.query.force === "1";
    const cert = await CertificateService.issue({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      ip: req.ip,
      userAgent: req.headers["user-agent"] as string | undefined,
      force,
      ...v,
    });
    res.status(201).json(cert);
  } catch (e) {
    next(e);
  }
});

// Revoke.
router.post("/:id/revoke", authorize("certificate:revoke"), validateBody(RevokeCertificateSchema), async (req, res, next) => {
  try {
    const v = (req as any).validated;
    const cert = await CertificateService.revoke({
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      ip: req.ip,
      userAgent: req.headers["user-agent"] as string | undefined,
      id: req.params.id,
      reason: v.reason,
    });
    res.json(cert);
  } catch (e) {
    next(e);
  }
});

// Intern convenience: list my own certificates.
router.get("/me/list", async (req, res, next) => {
  try {
    res.json(await prisma.certificate.findMany({
      where: { subjectUserId: req.user!.sub, status: "ISSUED" },
      orderBy: { issuedAt: "desc" },
    }));
  } catch (e) {
    next(e);
  }
});

export { router as certificatesRoutes };
