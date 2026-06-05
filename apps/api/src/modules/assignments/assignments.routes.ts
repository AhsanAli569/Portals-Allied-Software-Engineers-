import { Router } from "express";
import multer from "multer";
import { AssignmentCreateSchema, SubmissionTextSchema, GradeSubmissionSchema } from "@portals/shared";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validateBody } from "../../middleware/validate.js";
import { AssignmentsService } from "./assignments.service.js";
import { SubmissionsService } from "../submissions/submissions.service.js";
import { badRequest } from "../../utils/errors.js";

const router = Router();
router.use(authenticate);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

router.post(
  "/",
  authorize("assignment:create"),
  validateBody(AssignmentCreateSchema),
  async (req, res, next) => {
    try {
      const result = await AssignmentsService.create((req as any).validated, {
        userId: req.user!.sub,
        role: req.user!.role,
      });
      res.status(201).json(result);
    } catch (e) {
      next(e);
    }
  },
);

router.get("/", authorize("assignment:read"), async (req, res, next) => {
  try {
    res.json(await AssignmentsService.listForActor({ userId: req.user!.sub, role: req.user!.role }));
  } catch (e) {
    next(e);
  }
});

router.get("/:id", authorize("assignment:read"), async (req, res, next) => {
  try {
    res.json(await AssignmentsService.getDetail(req.params.id, { userId: req.user!.sub, role: req.user!.role }));
  } catch (e) {
    next(e);
  }
});

router.post("/:id/publish", authorize("assignment:update"), async (req, res, next) => {
  try {
    res.json(await AssignmentsService.publish(req.params.id, { userId: req.user!.sub, role: req.user!.role }));
  } catch (e) {
    next(e);
  }
});

router.post("/:id/close", authorize("assignment:close"), async (req, res, next) => {
  try {
    res.json(await AssignmentsService.close(req.params.id, { userId: req.user!.sub, role: req.user!.role }));
  } catch (e) {
    next(e);
  }
});

// Submissions nested under assignments

router.get("/:id/submissions", authorize("submission:read"), async (req, res, next) => {
  try {
    res.json(await SubmissionsService.listForAssignment(req.params.id, { userId: req.user!.sub, role: req.user!.role }));
  } catch (e) {
    next(e);
  }
});

router.post(
  "/:id/submissions",
  upload.single("file"),
  async (req, res, next) => {
    try {
      if (req.user!.role !== "INTERN") throw badRequest("Only interns may submit");
      const text = typeof req.body?.text === "string" ? req.body.text : undefined;
      SubmissionTextSchema.parse({ text });
      const file = req.file
        ? {
            originalName: req.file.originalname,
            buffer: req.file.buffer,
            mimeType: req.file.mimetype,
          }
        : undefined;
      const sub = await SubmissionsService.submit({
        assignmentId: req.params.id,
        actorUserId: req.user!.sub,
        text,
        file,
      });
      res.status(201).json(sub);
    } catch (e) {
      next(e);
    }
  },
);

router.post(
  "/submissions/:submissionId/grade",
  authorize("submission:grade"),
  validateBody(GradeSubmissionSchema),
  async (req, res, next) => {
    try {
      const { marks, feedback, status } = (req as any).validated;
      const result = await SubmissionsService.grade({
        submissionId: req.params.submissionId,
        actor: { userId: req.user!.sub, role: req.user!.role },
        marks,
        feedback,
        status,
      });
      res.json(result);
    } catch (e) {
      next(e);
    }
  },
);

/**
 * Spreadsheet-style direct grade. Used by the supervisor evaluation matrix
 * where the supervisor enters marks for an intern even if no submission row
 * exists yet (offline-evaluated tasks). Creates a synthetic submission if
 * needed and grades it.
 */
router.post(
  "/:assignmentId/interns/:internId/grade",
  authorize("submission:grade"),
  async (req, res, next) => {
    try {
      const marksRaw = (req.body as any)?.marks;
      const feedbackRaw = (req.body as any)?.feedback;
      const marks = Number(marksRaw);
      if (!Number.isFinite(marks) || marks < 0) {
        return next(badRequest("marks must be a non-negative number"));
      }
      const feedback =
        typeof feedbackRaw === "string" && feedbackRaw.trim().length > 0
          ? String(feedbackRaw).slice(0, 4000)
          : undefined;
      const result = await SubmissionsService.directGrade({
        assignmentId: req.params.assignmentId,
        internId: req.params.internId,
        actor: { userId: req.user!.sub, role: req.user!.role },
        marks,
        feedback,
      });
      res.json({
        submissionId: result.id,
        marks: result.marks != null ? Number(result.marks) : null,
        status: result.status,
        feedback: result.feedback,
        gradedAt: result.gradedAt,
      });
    } catch (e) {
      next(e);
    }
  },
);

router.get(
  "/submissions/:submissionId/file",
  authorize("submission:read"),
  async (req, res, next) => {
    try {
      const f = await SubmissionsService.readFile(req.params.submissionId, {
        userId: req.user!.sub,
        role: req.user!.role,
      });
      res.setHeader("Content-Type", f.mimeType);
      res.setHeader("Content-Disposition", `inline; filename="${f.fileName.replace(/"/g, "")}"`);
      res.send(f.buffer);
    } catch (e) {
      next(e);
    }
  },
);

export { router as assignmentsRoutes };
