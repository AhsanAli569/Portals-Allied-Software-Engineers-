import { Router } from "express";
import { ApplicationStatusUpdateSchema, ScheduleInterviewSchema, HireApplicantSchema } from "@portals/shared";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validateBody } from "../../middleware/validate.js";
import { ApplicantsService } from "./applicants.service.js";
import { StorageService } from "../../services/StorageService.js";
import { prisma } from "../../db/prisma.js";
import { notFound } from "../../utils/errors.js";

const router = Router();
router.use(authenticate);

router.get("/", authorize("applicant:read"), async (req, res, next) => {
  try {
    const page = Number(req.query.page) || 1;
    const pageSize = Number(req.query.pageSize) || 20;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const type = typeof req.query.type === "string" ? req.query.type : undefined;
    res.json(await ApplicantsService.list({ page, pageSize, status, type }));
  } catch (e) {
    next(e);
  }
});

router.get("/:id", authorize("applicant:read"), async (req, res, next) => {
  try {
    res.json(await ApplicantsService.getApplication(req.params.id));
  } catch (e) {
    next(e);
  }
});

router.get("/:id/documents/:docId", authorize("cv:download"), async (req, res, next) => {
  try {
    const app = await ApplicantsService.getApplication(req.params.id);
    const doc = app.applicant.documents.find((d) => d.id === req.params.docId);
    if (!doc) throw notFound("Document not found");
    const { buffer } = await StorageService.read(doc.fileKey);
    res.setHeader("Content-Type", doc.mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${doc.fileName.replace(/"/g, "")}"`,
    );
    res.send(buffer);
  } catch (e) {
    next(e);
  }
});

router.patch(
  "/:id",
  authorize("applicant:update"),
  validateBody(ApplicationStatusUpdateSchema),
  async (req, res, next) => {
    try {
      const { status, reviewNote } = (req as any).validated;
      res.json(
        await ApplicantsService.updateApplicationStatus(
          req.params.id,
          req.user!.sub,
          req.user!.role,
          status,
          reviewNote,
        ),
      );
    } catch (e) {
      next(e);
    }
  },
);

router.post(
  "/:id/schedule-interview",
  authorize("applicant:schedule_interview"),
  validateBody(ScheduleInterviewSchema),
  async (req, res, next) => {
    try {
      const { interviewAt, reviewNote } = (req as any).validated;
      res.json(
        await ApplicantsService.scheduleInterview(
          req.params.id,
          req.user!.sub,
          req.user!.role,
          interviewAt,
          reviewNote,
        ),
      );
    } catch (e) {
      next(e);
    }
  },
);

router.post(
  "/:id/hire",
  authorize("applicant:hire"),
  validateBody(HireApplicantSchema),
  async (req, res, next) => {
    try {
      const result = await ApplicantsService.hire(
        req.params.id,
        req.user!.sub,
        req.user!.role,
        (req as any).validated,
      );
      res.status(201).json(result);
    } catch (e) {
      next(e);
    }
  },
);

export { router as applicantsRoutes };

// silence unused import in some configs
export const __p = prisma;
