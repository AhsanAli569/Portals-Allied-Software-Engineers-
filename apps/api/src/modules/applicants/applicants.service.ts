import { prisma } from "../../db/prisma.js";
import { notFound, unprocessable, conflict } from "../../utils/errors.js";
import { IdentityService } from "../../services/IdentityService.js";
import { AuditService } from "../../services/AuditService.js";
import { EmailService } from "../../services/EmailService.js";
import { hashPassword, generateTempPassword } from "../../utils/password.js";

export const ApplicantsService = {
  async list(params: { page?: number; pageSize?: number; status?: string; type?: string }) {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
    const where: any = {};
    if (params.status) where.status = params.status;
    if (params.type) where.type = params.type;

    const [total, data] = await Promise.all([
      prisma.application.count({ where }),
      prisma.application.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          applicant: {
            select: {
              id: true,
              name: true,
              email: true,
              mobile: true,
              cnic: true,
              profileCompleted: true,
              emailVerifiedAt: true,
            },
          },
        },
      }),
    ]);
    return { data, meta: { page, pageSize, total } };
  },

  async getApplication(id: string) {
    const app = await prisma.application.findUnique({
      where: { id },
      include: {
        applicant: { include: { documents: true } },
      },
    });
    if (!app) throw notFound("Application not found");
    return app;
  },

  async updateApplicationStatus(
    id: string,
    actorUserId: string,
    actorRole: string,
    status: "UNDER_REVIEW" | "SHORTLISTED" | "REJECTED",
    reviewNote?: string,
  ) {
    const before = await prisma.application.findUnique({ where: { id } });
    if (!before) throw notFound("Application not found");
    const updated = await prisma.application.update({
      where: { id },
      data: { status, reviewNote: reviewNote ?? null, reviewedByUserId: actorUserId },
    });
    await AuditService.record({
      action: "APPLICATION_STATUS_CHANGED",
      entity: "Application",
      entityId: id,
      actorUserId,
      actorRole: actorRole as any,
      before: { status: before.status },
      after: { status: updated.status },
      meta: { reviewNote },
    });
    return updated;
  },

  async scheduleInterview(
    id: string,
    actorUserId: string,
    actorRole: string,
    when: Date,
    reviewNote?: string,
  ) {
    const app = await prisma.application.findUnique({
      where: { id },
      include: { applicant: true },
    });
    if (!app) throw notFound("Application not found");
    const updated = await prisma.application.update({
      where: { id },
      data: {
        status: "INTERVIEW_SCHEDULED",
        interviewAt: when,
        reviewedByUserId: actorUserId,
        reviewNote: reviewNote ?? app.reviewNote,
      },
    });
    const tpl = EmailService.templates.interviewScheduled(app.applicant.name, app.position, when);
    await EmailService.send({
      to: app.applicant.email,
      subject: tpl.subject,
      body: tpl.body,
      template: "interview-scheduled",
    });
    await AuditService.record({
      action: "INTERVIEW_SCHEDULED",
      entity: "Application",
      entityId: id,
      actorUserId,
      actorRole: actorRole as any,
      after: { interviewAt: when },
    });
    return updated;
  },

  async hire(
    applicationId: string,
    actorUserId: string,
    actorRole: string,
    input: {
      programTrack?: string;
      startDate?: Date;
      endDate?: Date;
      designation?: string;
      department?: string;
      joinedAt?: Date;
    },
  ) {
    const app = await prisma.application.findUnique({
      where: { id: applicationId },
      include: { applicant: true },
    });
    if (!app) throw notFound("Application not found");
    if (app.status === "HIRED") throw conflict("Already hired");
    const a = app.applicant;

    const existingUser = await prisma.user.findUnique({ where: { email: a.email } });
    if (existingUser) throw conflict("A portal account with this email already exists");

    if (app.type === "INTERN" && (!input.programTrack || !input.startDate || !input.endDate)) {
      throw unprocessable(
        "programTrack, startDate and endDate are required to hire as INTERN (8-week session)",
      );
    }
    if (app.type === "EMPLOYEE" && (!input.designation || !input.department || !input.joinedAt)) {
      throw unprocessable("designation, department and joinedAt are required to hire as EMPLOYEE");
    }

    const tempPassword = generateTempPassword();
    const passwordHash = await hashPassword(tempPassword);
    const role = app.type === "INTERN" ? "INTERN" : "SUPERVISOR";
    // Note: Phase 1 defaults applicant-employee to SUPERVISOR; admin can switch later.
    // For non-supervisor roles use the Admin create-user flow.

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: a.email,
          passwordHash,
          role: role as any,
          mustChangePassword: true,
          createdByUserId: actorUserId,
        },
      });

      let internProfile = null;
      let employeeProfile = null;
      let idCode = "";

      if (app.type === "INTERN") {
        const rollNumber = await IdentityService.allocate("INTERN_ROLL", user.id, tx);
        idCode = rollNumber;
        internProfile = await tx.internProfile.create({
          data: {
            userId: user.id,
            rollNumber,
            firstName: a.name.split(" ")[0] ?? a.name,
            lastName: a.name.split(" ").slice(1).join(" ") || a.name,
            fatherName: a.fatherName,
            cnic: a.cnic,
            dob: a.dob,
            mobile: a.mobile,
            programTrack: input.programTrack!,
            startDate: input.startDate!,
            endDate: input.endDate!,
          },
        });
      } else {
        const employeeId = await IdentityService.allocate("EMPLOYEE_ID", user.id, tx);
        idCode = employeeId;
        employeeProfile = await tx.employeeProfile.create({
          data: {
            userId: user.id,
            employeeId,
            firstName: a.name.split(" ")[0] ?? a.name,
            lastName: a.name.split(" ").slice(1).join(" ") || a.name,
            fatherName: a.fatherName,
            cnic: a.cnic,
            dob: a.dob,
            mobile: a.mobile,
            designation: input.designation!,
            department: input.department!,
            joinedAt: input.joinedAt!,
          },
        });
      }

      await tx.application.update({
        where: { id: applicationId },
        data: { status: "HIRED", hiredAt: new Date(), reviewedByUserId: actorUserId },
      });

      return { user, internProfile, employeeProfile, idCode };
    });

    const tpl = EmailService.templates.accountCreated(
      a.name,
      a.email,
      tempPassword,
      role,
      result.idCode,
    );
    await EmailService.send({
      to: a.email,
      subject: tpl.subject,
      body: tpl.body,
      template: "account-created",
    });

    await AuditService.record({
      action: "APPLICANT_HIRED",
      entity: "Application",
      entityId: applicationId,
      actorUserId,
      actorRole: actorRole as any,
      after: { userId: result.user.id, role, idCode: result.idCode },
    });

    return {
      user: { id: result.user.id, email: result.user.email, role: result.user.role },
      internProfile: result.internProfile,
      employeeProfile: result.employeeProfile,
      tempPassword,
    };
  },
};
