import { Prisma } from "@prisma/client";
import { prisma } from "../../db/prisma.js";
import { StorageService } from "../../services/StorageService.js";
import { AuditService } from "../../services/AuditService.js";
import { EvaluationService } from "../../services/EvaluationService.js";
import { NotificationService } from "../../services/NotificationService.js";
import { SupervisionService } from "../../services/SupervisionService.js";
import { badRequest, forbidden, notFound, unprocessable } from "../../utils/errors.js";

export const SubmissionsService = {
  async submit(opts: {
    assignmentId: string;
    actorUserId: string;
    text?: string;
    file?: { originalName: string; buffer: Buffer; mimeType: string };
  }) {
    const intern = await SupervisionService.findInternByUserId(opts.actorUserId);
    if (!intern) throw forbidden("Intern profile missing");

    const assignment = await prisma.assignment.findUnique({
      where: { id: opts.assignmentId },
      include: { targets: { where: { internId: intern.id } } },
    });
    if (!assignment) throw notFound("Assignment not found");
    if (assignment.status !== "PUBLISHED") throw unprocessable("Assignment not open for submissions");
    if (assignment.targets.length === 0) throw forbidden("Not assigned to you");
    if (!opts.text && !opts.file) throw badRequest("Provide text or a file");

    let fileMeta: { fileKey: string; fileName: string; mimeType: string; size: number } | null = null;
    if (opts.file) {
      const saved = await StorageService.save({
        folder: `submissions/${assignment.id}/${intern.id}`,
        originalName: opts.file.originalName,
        buffer: opts.file.buffer,
        mimeType: opts.file.mimeType,
      });
      fileMeta = saved;
    }

    const isLate = new Date() > assignment.dueAt;
    const existing = await prisma.submission.findUnique({
      where: { assignmentId_internId: { assignmentId: assignment.id, internId: intern.id } },
    });

    const sub = await prisma.$transaction(async (tx) => {
      if (existing) {
        // Snapshot prior state then update
        await tx.submissionHistory.create({
          data: {
            submissionId: existing.id,
            fileKey: existing.fileKey,
            fileName: existing.fileName,
            text: existing.text,
            marks: existing.marks,
            feedback: existing.feedback,
            status: existing.status,
          },
        });
        return tx.submission.update({
          where: { id: existing.id },
          data: {
            text: opts.text ?? existing.text,
            fileKey: fileMeta?.fileKey ?? existing.fileKey,
            fileName: fileMeta?.fileName ?? existing.fileName,
            mimeType: fileMeta?.mimeType ?? existing.mimeType,
            size: fileMeta?.size ?? existing.size,
            submittedAt: new Date(),
            status: isLate ? "LATE" : "SUBMITTED",
            // Clear previous grade since content changed
            marks: null,
            feedback: null,
            gradedAt: null,
            gradedByUserId: null,
          },
        });
      }
      return tx.submission.create({
        data: {
          assignmentId: assignment.id,
          internId: intern.id,
          text: opts.text,
          fileKey: fileMeta?.fileKey,
          fileName: fileMeta?.fileName,
          mimeType: fileMeta?.mimeType,
          size: fileMeta?.size,
          status: isLate ? "LATE" : "SUBMITTED",
        },
      });
    });

    await AuditService.record({
      action: "SUBMISSION_CREATED",
      entity: "Submission",
      entityId: sub.id,
      actorUserId: opts.actorUserId,
      after: { assignmentId: assignment.id, internId: intern.id, status: sub.status },
    });

    // Submission changed → evaluation needs recompute (Phase 2 reads recomputed on demand)
    return sub;
  },

  /**
   * Spreadsheet-style grading used by the supervisor evaluation matrix.
   *
   * Looks up the (assignment, intern) submission row; if missing, creates a
   * synthetic one with no file/text so a supervisor can record marks even
   * when the intern never submitted (e.g. offline-evaluated tasks). Then
   * delegates to {@link grade} for validation, audit, history and recompute.
   */
  async directGrade(opts: {
    assignmentId: string;
    internId: string;
    actor: { userId: string; role: string };
    marks: number;
    feedback?: string;
  }) {
    const assignment = await prisma.assignment.findUnique({
      where: { id: opts.assignmentId },
    });
    if (!assignment) throw notFound("Assignment not found");

    if (opts.actor.role === "SUPERVISOR") {
      // Must own the assignment AND supervise the intern.
      if (assignment.createdByUserId !== opts.actor.userId) {
        throw forbidden("Not your assignment");
      }
      const ok = await SupervisionService.isSupervisorOf(opts.actor.userId, opts.internId);
      if (!ok) throw forbidden("Not your intern");
    }

    let sub = await prisma.submission.findUnique({
      where: { assignmentId_internId: { assignmentId: opts.assignmentId, internId: opts.internId } },
    });
    if (!sub) {
      sub = await prisma.submission.create({
        data: {
          assignmentId: opts.assignmentId,
          internId: opts.internId,
          status: "SUBMITTED",
          submittedAt: new Date(),
        },
      });
    }
    return this.grade({
      submissionId: sub.id,
      actor: opts.actor,
      marks: opts.marks,
      feedback: opts.feedback,
      status: "GRADED",
    });
  },

  async grade(opts: {
    submissionId: string;
    actor: { userId: string; role: string };
    marks: number;
    feedback?: string;
    status: "GRADED" | "RESUBMIT";
  }) {
    const sub = await prisma.submission.findUnique({
      where: { id: opts.submissionId },
      include: { assignment: true },
    });
    if (!sub) throw notFound("Submission not found");

    // Ownership for supervisors
    if (opts.actor.role === "SUPERVISOR") {
      if (sub.assignment.createdByUserId !== opts.actor.userId) {
        throw forbidden("Not your assignment");
      }
    }

    const max = Number(sub.assignment.maxMarks);
    if (opts.marks < 0 || opts.marks > max) {
      throw badRequest(`Marks must be between 0 and ${max}`);
    }

    const before = { marks: sub.marks, status: sub.status, feedback: sub.feedback };

    const updated = await prisma.$transaction(async (tx) => {
      await tx.submissionHistory.create({
        data: {
          submissionId: sub.id,
          fileKey: sub.fileKey,
          fileName: sub.fileName,
          text: sub.text,
          marks: sub.marks,
          feedback: sub.feedback,
          status: sub.status,
        },
      });
      return tx.submission.update({
        where: { id: sub.id },
        data: {
          marks: new Prisma.Decimal(opts.marks),
          feedback: opts.feedback ?? null,
          status: opts.status,
          gradedAt: new Date(),
          gradedByUserId: opts.actor.userId,
        },
      });
    });

    await AuditService.record({
      action: "SUBMISSION_GRADED",
      entity: "Submission",
      entityId: sub.id,
      actorUserId: opts.actor.userId,
      actorRole: opts.actor.role as any,
      before,
      after: { marks: opts.marks, status: opts.status },
    });

    // Trigger SSOT recompute (Phase 2 just refreshes derived view; Phase 3 persists EvaluationComponent)
    await EvaluationService.recomputeAssignmentsComponent(sub.internId);

    // Notify the intern that their submission has been graded.
    const intern = await prisma.internProfile.findUnique({
      where: { id: sub.internId },
      select: { userId: true },
    });
    if (intern) {
      await NotificationService.notify({
        userId: intern.userId,
        kind: "ASSIGNMENT_GRADED",
        title: `Graded: ${sub.assignment.title}`,
        body:
          opts.status === "RESUBMIT"
            ? `Your supervisor requested a resubmission. ${opts.feedback ? `Note: ${opts.feedback}` : ""}`
            : `You scored ${opts.marks}/${max}. ${opts.feedback ? `Feedback: ${opts.feedback}` : ""}`,
        href: `/intern/assignments/${sub.assignment.id}`,
        data: { assignmentId: sub.assignment.id, marks: opts.marks, status: opts.status },
      });
    }

    return updated;
  },

  async listForAssignment(assignmentId: string, actor: { userId: string; role: string }) {
    const a = await prisma.assignment.findUnique({ where: { id: assignmentId } });
    if (!a) throw notFound("Assignment not found");
    if (actor.role === "SUPERVISOR" && a.createdByUserId !== actor.userId) {
      throw forbidden("Not your assignment");
    }
    return prisma.submission.findMany({
      where: { assignmentId },
      include: {
        intern: { include: { user: { select: { email: true } } } },
      },
      orderBy: { submittedAt: "desc" },
    });
  },

  async readFile(submissionId: string, actor: { userId: string; role: string }) {
    const sub = await prisma.submission.findUnique({
      where: { id: submissionId },
      include: { assignment: true },
    });
    if (!sub || !sub.fileKey) throw notFound("File not found");
    if (actor.role === "SUPERVISOR" && sub.assignment.createdByUserId !== actor.userId) {
      throw forbidden();
    }
    if (actor.role === "INTERN") {
      const intern = await SupervisionService.findInternByUserId(actor.userId);
      if (!intern || intern.id !== sub.internId) throw forbidden();
    }
    const { buffer } = await StorageService.read(sub.fileKey);
    return { buffer, fileName: sub.fileName ?? "submission", mimeType: sub.mimeType ?? "application/octet-stream" };
  },
};
