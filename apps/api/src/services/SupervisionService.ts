import { prisma } from "../db/prisma.js";
import { conflict, notFound, unprocessable } from "../utils/errors.js";
import { AuditService } from "./AuditService.js";
import { NotificationService } from "./NotificationService.js";

const MAX_INTERNS_PER_SUPERVISOR = 50;

export const SupervisionService = {
  async assign(opts: {
    supervisorId: string;
    internId: string;
    actorUserId: string;
    actorRole: string;
  }) {
    const [supervisor, intern, existing, activeCount] = await Promise.all([
      prisma.employeeProfile.findUnique({ where: { id: opts.supervisorId } }),
      prisma.internProfile.findUnique({ where: { id: opts.internId } }),
      prisma.supervision.findFirst({
        where: { supervisorId: opts.supervisorId, internId: opts.internId, endedAt: null },
      }),
      prisma.supervision.count({
        where: { supervisorId: opts.supervisorId, endedAt: null },
      }),
    ]);
    if (!supervisor) throw notFound("Supervisor not found");
    if (!intern) throw notFound("Intern not found");
    if (existing) throw conflict("This intern is already assigned to this supervisor");
    if (activeCount >= MAX_INTERNS_PER_SUPERVISOR) {
      throw unprocessable(`Supervisor has reached the maximum of ${MAX_INTERNS_PER_SUPERVISOR} active interns`);
    }

    // End any existing active supervision for this intern (one active supervisor at a time)
    await prisma.supervision.updateMany({
      where: { internId: opts.internId, endedAt: null },
      data: { endedAt: new Date() },
    });

    const sup = await prisma.supervision.create({
      data: {
        supervisorId: opts.supervisorId,
        internId: opts.internId,
        assignedByUserId: opts.actorUserId,
      },
    });

    await AuditService.record({
      action: "SUPERVISOR_ASSIGNED",
      entity: "Supervision",
      entityId: sup.id,
      actorUserId: opts.actorUserId,
      actorRole: opts.actorRole as any,
      after: { supervisorId: opts.supervisorId, internId: opts.internId },
    });

    // Notify both sides of the new pairing.
    await NotificationService.notify({
      userId: supervisor.userId,
      kind: "SUPERVISION_ASSIGNED",
      title: "New intern assigned to you",
      body: `${intern.firstName} ${intern.lastName} (${intern.rollNumber}) is now under your supervision.`,
      href: "/supervisor/interns",
      data: { internId: opts.internId },
    });
    await NotificationService.notify({
      userId: intern.userId,
      kind: "SUPERVISION_ASSIGNED",
      title: "Supervisor assigned",
      body: `${supervisor.firstName} ${supervisor.lastName} (${supervisor.designation}) is now your supervisor.`,
      href: "/intern",
      data: { supervisorId: opts.supervisorId },
    });

    return sup;
  },

  async revoke(id: string, actorUserId: string, actorRole: string) {
    const sup = await prisma.supervision.findUnique({ where: { id } });
    if (!sup) throw notFound("Supervision not found");
    if (sup.endedAt) return sup;
    const updated = await prisma.supervision.update({
      where: { id },
      data: { endedAt: new Date() },
    });
    await AuditService.record({
      action: "SUPERVISOR_REVOKED",
      entity: "Supervision",
      entityId: id,
      actorUserId,
      actorRole: actorRole as any,
      after: { endedAt: updated.endedAt },
    });
    return updated;
  },

  async listForSupervisor(supervisorId: string) {
    return prisma.supervision.findMany({
      where: { supervisorId, endedAt: null },
      include: {
        intern: {
          include: { user: { select: { id: true, email: true, isActive: true } } },
        },
      },
      orderBy: { startedAt: "desc" },
    });
  },

  async listAll() {
    return prisma.supervision.findMany({
      where: { endedAt: null },
      include: {
        supervisor: { include: { user: { select: { email: true } } } },
        intern: { include: { user: { select: { email: true } } } },
      },
      orderBy: { startedAt: "desc" },
    });
  },

  async findSupervisorByUserId(userId: string) {
    return prisma.employeeProfile.findUnique({ where: { userId } });
  },

  async findInternByUserId(userId: string) {
    return prisma.internProfile.findUnique({ where: { userId } });
  },

  async isSupervisorOf(supervisorUserId: string, internId: string): Promise<boolean> {
    const sup = await prisma.employeeProfile.findUnique({ where: { userId: supervisorUserId } });
    if (!sup) return false;
    const row = await prisma.supervision.findFirst({
      where: { supervisorId: sup.id, internId, endedAt: null },
    });
    return !!row;
  },
};
