import crypto from "node:crypto";
import { prisma } from "../../db/prisma.js";
import { hashPassword, verifyPassword } from "../../utils/password.js";
import {
  signApplicantAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  refreshTokenExpiry,
} from "../../utils/jwt.js";
import { badRequest, conflict, notFound, unauthorized, unprocessable } from "../../utils/errors.js";
import { EmailService } from "../../services/EmailService.js";
import { AuditService } from "../../services/AuditService.js";

const OTP_TTL_MIN = 10;
const OTP_MAX_ATTEMPTS = 5;

function generateOtp(): string {
  // 6-digit zero-padded
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

function hashOtp(code: string): string {
  return crypto.createHash("sha256").update(code).digest("hex");
}

export const CareerService = {
  async register(input: {
    name: string;
    fatherName: string;
    cnic: string;
    dob: Date;
    mobile: string;
    email: string;
    password: string;
  }) {
    const email = input.email.toLowerCase();
    const existing = await prisma.applicant.findUnique({ where: { email } });
    if (existing) throw conflict("Email already registered");
    const cnicExists = await prisma.applicant.findUnique({ where: { cnic: input.cnic } });
    if (cnicExists) throw conflict("CNIC already registered");

    const passwordHash = await hashPassword(input.password);
    const applicant = await prisma.applicant.create({
      data: {
        email,
        passwordHash,
        name: input.name,
        fatherName: input.fatherName,
        cnic: input.cnic,
        dob: input.dob,
        mobile: input.mobile,
      },
    });

    await this.issueOtp(applicant.id, "EMAIL_VERIFY", { name: applicant.name, email });

    await AuditService.record({
      action: "APPLICANT_REGISTERED",
      entity: "Applicant",
      entityId: applicant.id,
      after: { email },
    });

    return { applicantId: applicant.id, email };
  },

  async issueOtp(
    applicantId: string,
    purpose: "EMAIL_VERIFY" | "PASSWORD_RESET",
    contact: { name: string; email: string },
  ) {
    const code = generateOtp();
    await prisma.otpToken.create({
      data: {
        applicantId,
        purpose,
        codeHash: hashOtp(code),
        expiresAt: new Date(Date.now() + OTP_TTL_MIN * 60_000),
      },
    });
    const tpl = EmailService.templates.otpVerifyEmail(contact.name, code);
    await EmailService.send({ to: contact.email, subject: tpl.subject, body: tpl.body, template: "otp-email-verify" });
  },

  async resendOtp(email: string) {
    const applicant = await prisma.applicant.findUnique({ where: { email: email.toLowerCase() } });
    if (!applicant) throw notFound("Applicant not found");
    if (applicant.emailVerifiedAt) throw badRequest("Email already verified");
    // Invalidate previous unconsumed
    await prisma.otpToken.updateMany({
      where: { applicantId: applicant.id, purpose: "EMAIL_VERIFY", consumedAt: null },
      data: { consumedAt: new Date() },
    });
    await this.issueOtp(applicant.id, "EMAIL_VERIFY", { name: applicant.name, email: applicant.email });
  },

  async verifyOtp(email: string, code: string) {
    const applicant = await prisma.applicant.findUnique({ where: { email: email.toLowerCase() } });
    if (!applicant) throw notFound("Applicant not found");
    if (applicant.emailVerifiedAt) return { applicantId: applicant.id, alreadyVerified: true };

    const token = await prisma.otpToken.findFirst({
      where: { applicantId: applicant.id, purpose: "EMAIL_VERIFY", consumedAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (!token) throw badRequest("No active code. Please resend.");
    if (token.expiresAt < new Date()) throw badRequest("Code expired. Please resend.");
    if (token.attempts >= OTP_MAX_ATTEMPTS) throw badRequest("Too many attempts. Please resend.");

    if (token.codeHash !== hashOtp(code)) {
      await prisma.otpToken.update({
        where: { id: token.id },
        data: { attempts: { increment: 1 } },
      });
      throw badRequest("Invalid code");
    }

    await prisma.$transaction([
      prisma.otpToken.update({ where: { id: token.id }, data: { consumedAt: new Date() } }),
      prisma.applicant.update({
        where: { id: applicant.id },
        data: { emailVerifiedAt: new Date() },
      }),
    ]);

    await AuditService.record({
      action: "APPLICANT_EMAIL_VERIFIED",
      entity: "Applicant",
      entityId: applicant.id,
    });

    return { applicantId: applicant.id, alreadyVerified: false };
  },

  async login(email: string, password: string, ctx: { ip?: string; userAgent?: string }) {
    const applicant = await prisma.applicant.findUnique({ where: { email: email.toLowerCase() } });
    if (!applicant || applicant.deletedAt) throw unauthorized("Invalid credentials");
    const ok = await verifyPassword(password, applicant.passwordHash);
    if (!ok) throw unauthorized("Invalid credentials");
    if (!applicant.emailVerifiedAt) throw unprocessable("Email not verified");

    const accessToken = signApplicantAccessToken({ sub: applicant.id, email: applicant.email });
    const { token: refreshToken, hash } = generateRefreshToken();
    const expiresAt = refreshTokenExpiry();
    await prisma.applicantRefreshToken.create({
      data: {
        applicantId: applicant.id,
        tokenHash: hash,
        userAgent: ctx.userAgent ?? null,
        ip: ctx.ip ?? null,
        expiresAt,
      },
    });
    return {
      accessToken,
      refreshToken,
      refreshExpiresAt: expiresAt,
      applicant: {
        id: applicant.id,
        email: applicant.email,
        name: applicant.name,
        profileCompleted: applicant.profileCompleted,
        emailVerifiedAt: applicant.emailVerifiedAt,
      },
    };
  },

  async refresh(refreshToken: string) {
    const hash = hashRefreshToken(refreshToken);
    const existing = await prisma.applicantRefreshToken.findUnique({
      where: { tokenHash: hash },
      include: { applicant: true },
    });
    if (!existing || existing.revokedAt || existing.expiresAt < new Date()) {
      throw unauthorized("Invalid refresh token");
    }
    const a = existing.applicant;
    if (a.deletedAt) throw unauthorized("Account inactive");
    const { token: newToken, hash: newHash } = generateRefreshToken();
    const expiresAt = refreshTokenExpiry();
    await prisma.$transaction([
      prisma.applicantRefreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      }),
      prisma.applicantRefreshToken.create({
        data: { applicantId: a.id, tokenHash: newHash, expiresAt },
      }),
    ]);
    const accessToken = signApplicantAccessToken({ sub: a.id, email: a.email });
    return { accessToken, refreshToken: newToken, refreshExpiresAt: expiresAt };
  },

  async logout(refreshToken: string | undefined) {
    if (!refreshToken) return;
    const hash = hashRefreshToken(refreshToken);
    await prisma.applicantRefreshToken.updateMany({
      where: { tokenHash: hash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  async getMe(applicantId: string) {
    const a = await prisma.applicant.findUnique({
      where: { id: applicantId },
      include: { documents: true, applications: true },
    });
    if (!a) throw notFound("Applicant not found");
    return {
      id: a.id,
      email: a.email,
      name: a.name,
      fatherName: a.fatherName,
      cnic: a.cnic,
      dob: a.dob,
      mobile: a.mobile,
      emailVerifiedAt: a.emailVerifiedAt,
      profileCompleted: a.profileCompleted,
      address: a.address,
      city: a.city,
      country: a.country,
      education: a.education,
      skills: a.skills,
      bio: a.bio,
      documents: a.documents.map((d) => ({
        id: d.id,
        kind: d.kind,
        fileName: d.fileName,
        size: d.size,
        createdAt: d.createdAt,
      })),
      applications: a.applications,
    };
  },

  async updateProfile(
    applicantId: string,
    data: {
      address?: string;
      city?: string;
      country?: string;
      education?: string;
      skills?: string;
      bio?: string;
    },
  ) {
    const a = await prisma.applicant.update({
      where: { id: applicantId },
      data: {
        ...data,
        profileCompleted: Boolean(data.education && data.skills),
      },
    });
    return { profileCompleted: a.profileCompleted };
  },

  async createApplication(
    applicantId: string,
    input: { type: "INTERN" | "EMPLOYEE"; position: string; coverLetter?: string },
  ) {
    const a = await prisma.applicant.findUnique({
      where: { id: applicantId },
      include: { documents: true },
    });
    if (!a) throw notFound("Applicant not found");
    if (!a.emailVerifiedAt) throw unprocessable("Email not verified");
    const hasCv = a.documents.some((d) => d.kind === "CV");
    if (!hasCv) throw unprocessable("Please upload your CV before applying");

    const app = await prisma.application.create({
      data: {
        applicantId,
        type: input.type,
        position: input.position,
        coverLetter: input.coverLetter ?? null,
      },
    });

    // Auto-ack email
    const tpl = EmailService.templates.applicationReceived(a.name, input.position);
    await EmailService.send({
      to: a.email,
      subject: tpl.subject,
      body: tpl.body,
      template: "application-received",
    });

    await AuditService.record({
      action: "APPLICATION_SUBMITTED",
      entity: "Application",
      entityId: app.id,
      after: { type: app.type, position: app.position, applicantId },
    });

    return app;
  },

  async listMyApplications(applicantId: string) {
    return prisma.application.findMany({
      where: { applicantId },
      orderBy: { createdAt: "desc" },
    });
  },
};
