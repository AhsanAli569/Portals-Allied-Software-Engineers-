import { Router } from "express";
import multer from "multer";
import {
  ApplicantRegisterSchema,
  OtpVerifySchema,
  OtpResendSchema,
  ApplicantLoginSchema,
  ApplicantProfileSchema,
  ApplicationCreateSchema,
} from "@portals/shared";
import { validateBody } from "../../middleware/validate.js";
import { authenticateApplicant } from "../../middleware/authenticateApplicant.js";
import { CareerService } from "./career.service.js";
import { StorageService } from "../../services/StorageService.js";
import { prisma } from "../../db/prisma.js";
import { env } from "../../config/env.js";
import { badRequest } from "../../utils/errors.js";

const router = Router();

const REFRESH_COOKIE = "rt_app";
const cookieOpts = () => ({
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/api/v1/career",
});

router.post("/register", validateBody(ApplicantRegisterSchema), async (req, res, next) => {
  try {
    const result = await CareerService.register((req as any).validated);
    res.status(201).json(result);
  } catch (e) {
    next(e);
  }
});

router.post("/otp/verify", validateBody(OtpVerifySchema), async (req, res, next) => {
  try {
    const { email, code } = (req as any).validated;
    res.json(await CareerService.verifyOtp(email, code));
  } catch (e) {
    next(e);
  }
});

router.post("/otp/resend", validateBody(OtpResendSchema), async (req, res, next) => {
  try {
    const { email } = (req as any).validated;
    await CareerService.resendOtp(email);
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

router.post("/login", validateBody(ApplicantLoginSchema), async (req, res, next) => {
  try {
    const { email, password } = (req as any).validated;
    const r = await CareerService.login(email, password, {
      ip: req.ip,
      userAgent: req.get("user-agent") ?? undefined,
    });
    res.cookie(REFRESH_COOKIE, r.refreshToken, { ...cookieOpts(), expires: r.refreshExpiresAt });
    res.json({ accessToken: r.accessToken, applicant: r.applicant });
  } catch (e) {
    next(e);
  }
});

router.post("/refresh", async (req, res, next) => {
  try {
    const token = (req as any).cookies?.[REFRESH_COOKIE];
    const r = await CareerService.refresh(token);
    res.cookie(REFRESH_COOKIE, r.refreshToken, { ...cookieOpts(), expires: r.refreshExpiresAt });
    res.json({ accessToken: r.accessToken });
  } catch (e) {
    next(e);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
    const token = (req as any).cookies?.[REFRESH_COOKIE];
    await CareerService.logout(token);
    res.clearCookie(REFRESH_COOKIE, cookieOpts());
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

router.get("/me", authenticateApplicant, async (req, res, next) => {
  try {
    res.json(await CareerService.getMe(req.applicant!.sub));
  } catch (e) {
    next(e);
  }
});

router.patch(
  "/profile",
  authenticateApplicant,
  validateBody(ApplicantProfileSchema),
  async (req, res, next) => {
    try {
      res.json(await CareerService.updateProfile(req.applicant!.sub, (req as any).validated));
    } catch (e) {
      next(e);
    }
  },
);

// --- Documents (CV / certificates) ---
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
});

router.post(
  "/documents",
  authenticateApplicant,
  upload.single("file"),
  async (req, res, next) => {
    try {
      const file = req.file;
      const kind = (req.body?.kind as string) || "OTHER";
      if (!file) throw badRequest("No file uploaded");
      if (!["CV", "CERTIFICATE", "OTHER"].includes(kind)) throw badRequest("Invalid kind");

      const allowed = ["application/pdf", "image/png", "image/jpeg"];
      if (!allowed.includes(file.mimetype)) throw badRequest("Only PDF, PNG, JPEG allowed");

      const saved = await StorageService.save({
        folder: `applicants/${req.applicant!.sub}`,
        originalName: file.originalname,
        buffer: file.buffer,
        mimeType: file.mimetype,
      });

      // If a previous CV exists, delete its row (keep file on disk for audit) when uploading new CV
      if (kind === "CV") {
        await prisma.applicantDocument.deleteMany({
          where: { applicantId: req.applicant!.sub, kind: "CV" },
        });
      }

      const doc = await prisma.applicantDocument.create({
        data: {
          applicantId: req.applicant!.sub,
          kind: kind as any,
          fileKey: saved.fileKey,
          fileName: saved.fileName,
          mimeType: saved.mimeType,
          size: saved.size,
        },
      });
      res.status(201).json({
        id: doc.id,
        kind: doc.kind,
        fileName: doc.fileName,
        size: doc.size,
        createdAt: doc.createdAt,
      });
    } catch (e) {
      next(e);
    }
  },
);

router.get("/positions", (_req, res) => {
  // Phase 1: simple curated list. Phase 2+ can be DB-backed.
  res.json([
    { code: "intern-fullstack", title: "Full-Stack Intern", type: "INTERN" },
    { code: "intern-mobile", title: "Mobile App Intern", type: "INTERN" },
    { code: "intern-devops", title: "DevOps Intern", type: "INTERN" },
    { code: "intern-qa", title: "QA Intern", type: "INTERN" },
    { code: "emp-software-engineer", title: "Software Engineer", type: "EMPLOYEE" },
    { code: "emp-senior-engineer", title: "Senior Software Engineer", type: "EMPLOYEE" },
    { code: "emp-team-lead", title: "Team Lead", type: "EMPLOYEE" },
  ]);
});

router.post(
  "/applications",
  authenticateApplicant,
  validateBody(ApplicationCreateSchema),
  async (req, res, next) => {
    try {
      const result = await CareerService.createApplication(
        req.applicant!.sub,
        (req as any).validated,
      );
      res.status(201).json(result);
    } catch (e) {
      next(e);
    }
  },
);

router.get("/applications/mine", authenticateApplicant, async (req, res, next) => {
  try {
    res.json(await CareerService.listMyApplications(req.applicant!.sub));
  } catch (e) {
    next(e);
  }
});

export { router as careerRoutes };
