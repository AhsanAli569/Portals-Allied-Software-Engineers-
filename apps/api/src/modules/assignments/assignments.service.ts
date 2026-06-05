import { Prisma } from "@prisma/client";
import { prisma } from "../../db/prisma.js";
import { badRequest, forbidden, notFound, unprocessable } from "../../utils/errors.js";
import { AuditService } from "../../services/AuditService.js";
import { NotificationService } from "../../services/NotificationService.js";
import { SupervisionService } from "../../services/SupervisionService.js";
import type { AssignmentCreateInput } from "@portals/shared";

async function targetsForActor(
  actorUserId: string,
  actorRole: string,
  audience: AssignmentCreateInput["audience"],
  internIds?: string[],
): Promise<string[]> {
  if (audience === "ALL_INTERNS") {
    if (actorRole === "SUPERVISOR") {
      // Supervisor's "all interns" = their assigned interns only.
      const sup = await prisma.employeeProfile.findUnique({ where: { userId: actorUserId } });
      if (!sup) return [];
      const rows = await prisma.supervision.findMany({
        where: { supervisorId: sup.id, endedAt: null },
        select: { internId: true },
      });
      return rows.map((r) => r.internId);
    }
    const interns = await prisma.internProfile.findMany({ select: { id: true } });
    return interns.map((i) => i.id);
  }

  if (!internIds || internIds.length === 0) {
    throw badRequest("internIds required for non-ALL_INTERNS audience");
  }

  if (actorRole === "SUPERVISOR") {
    // Restrict to their own interns
    const sup = await prisma.employeeProfile.findUnique({ where: { userId: actorUserId } });
    if (!sup) throw forbidden("Supervisor profile missing");
    const allowed = await prisma.supervision.findMany({
      where: { supervisorId: sup.id, endedAt: null, internId: { in: internIds } },
      select: { internId: true },
    });
    if (allowed.length !== internIds.length) {
      throw forbidden("Some interns are not assigned to you");
    }
  }
  return internIds;
}

export const AssignmentsService = {
  async create(input: AssignmentCreateInput, actor: { userId: string; role: string }) {
    const targets = await targetsForActor(actor.userId, actor.role, input.audience, input.internIds);
    if (targets.length === 0) throw unprocessable("No target interns resolved");

    const a = await prisma.$transaction(async (tx) => {
      const created = await tx.assignment.create({
        data: {
          title: input.title,
          description: input.description,
          audience: input.audience,
          maxMarks: new Prisma.Decimal(input.maxMarks),
          dueAt: input.dueAt,
          createdByUserId: actor.userId,
          status: input.publishNow ? "PUBLISHED" : "DRAFT",
          publishedAt: input.publishNow ? new Date() : null,
        },
      });
      await tx.assignmentTarget.createMany({
        data: targets.map((internId) => ({ assignmentId: created.id, internId })),
      });
      return created;
    });

    await AuditService.record({
      action: input.publishNow ? "ASSIGNMENT_PUBLISHED" : "ASSIGNMENT_CREATED",
      entity: "Assignment",
      entityId: a.id,
      actorUserId: actor.userId,
      actorRole: actor.role as any,
      after: { title: a.title, audience: a.audience, targets: targets.length },
    });

    if (input.publishNow) {
      // Notify every target intern's user account that a new assignment is live.
      const internUsers = await prisma.internProfile.findMany({
        where: { id: { in: targets } },
        select: { userId: true },
      });
      await NotificationService.notifyMany(
        internUsers.map((i) => i.userId),
        {
          kind: "ASSIGNMENT_PUBLISHED",
          title: `New assignment: ${a.title}`,
          body: `Due ${a.dueAt.toLocaleString()}. Open your portal to submit before the deadline.`,
          href: `/intern/assignments/${a.id}`,
          data: { assignmentId: a.id, dueAt: a.dueAt },
        },
      );
    }

    return { id: a.id, status: a.status, targetCount: targets.length };
  },

  async publish(id: string, actor: { userId: string; role: string }) {
    const a = await this.getOwned(id, actor);
    if (a.status === "PUBLISHED") return a;
    const updated = await prisma.assignment.update({
      where: { id },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
    await AuditService.record({
      action: "ASSIGNMENT_PUBLISHED",
      entity: "Assignment",
      entityId: id,
      actorUserId: actor.userId,
      actorRole: actor.role as any,
    });
    return updated;
  },

  async close(id: string, actor: { userId: string; role: string }) {
    const a = await this.getOwned(id, actor);
    if (a.status === "CLOSED") return a;
    const updated = await prisma.assignment.update({
      where: { id },
      data: { status: "CLOSED", closedAt: new Date() },
    });
    await AuditService.record({
      action: "ASSIGNMENT_CLOSED",
      entity: "Assignment",
      entityId: id,
      actorUserId: actor.userId,
      actorRole: actor.role as any,
    });
    return updated;
  },

  async getOwned(id: string, actor: { userId: string; role: string }) {
    const a = await prisma.assignment.findUnique({ where: { id } });
    if (!a) throw notFound("Assignment not found");
    if (
      actor.role === "SUPERVISOR" &&
      a.createdByUserId !== actor.userId
    ) throw forbidden("Not your assignment");
    return a;
  },

  async getDetail(id: string, actor: { userId: string; role: string }) {
    const a = await prisma.assignment.findUnique({
      where: { id },
      include: {
        targets: { include: { intern: { include: { user: { select: { email: true } } } } } },
        submissions: { include: { intern: { include: { user: { select: { email: true } } } } } },
      },
    });
    if (!a) throw notFound("Assignment not found");
    if (actor.role === "SUPERVISOR" && a.createdByUserId !== actor.userId) {
      throw forbidden("Not your assignment");
    }
    if (actor.role === "INTERN") {
      const intern = await SupervisionService.findInternByUserId(actor.userId);
      if (!intern) throw forbidden();
      const isTarget = a.targets.some((t) => t.internId === intern.id);
      if (!isTarget) throw forbidden();
      const mine = a.submissions.find((s) => s.internId === intern.id) ?? null;
      // Strip other interns' data
      return {
        id: a.id,
        title: a.title,
        description: a.description,
        dueAt: a.dueAt,
        maxMarks: a.maxMarks,
        status: a.status,
        mySubmission: mine,
      };
    }
    return a;
  },

  async listForActor(actor: { userId: string; role: string }) {
    if (actor.role === "INTERN") {
      const intern = await SupervisionService.findInternByUserId(actor.userId);
      if (!intern) return [];
      const targets = await prisma.assignmentTarget.findMany({
        where: { internId: intern.id, assignment: { status: { in: ["PUBLISHED", "CLOSED"] } } },
        include: {
          assignment: {
            include: {
              submissions: { where: { internId: intern.id } },
            },
          },
        },
        orderBy: { assignment: { dueAt: "asc" } },
      });
      return targets.map((t) => ({
        id: t.assignment.id,
        title: t.assignment.title,
        dueAt: t.assignment.dueAt,
        maxMarks: t.assignment.maxMarks,
        status: t.assignment.status,
        mySubmission: t.assignment.submissions[0] ?? null,
      }));
    }

    if (actor.role === "SUPERVISOR") {
      return prisma.assignment.findMany({
        where: { createdByUserId: actor.userId },
        orderBy: { createdAt: "desc" },
        include: {
          _count: { select: { targets: true, submissions: true } },
        },
      });
    }

    // CEO / DIRECTOR / AUTOMATION read-all
    return prisma.assignment.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { targets: true, submissions: true } } },
    });
  },
};
