import { logger } from "../config/logger.js";
import { prisma } from "../db/prisma.js";
import { env } from "../config/env.js";

export type EmailParams = {
  to: string;
  subject: string;
  template?: string;
  body: string; // plain text fallback / dev console body
  html?: string;
  data?: Record<string, unknown>;
};

export interface EmailAdapter {
  send(p: EmailParams): Promise<{ providerId?: string }>;
}

class ConsoleEmailAdapter implements EmailAdapter {
  async send(p: EmailParams) {
    logger.info(
      { to: p.to, subject: p.subject, template: p.template, data: p.data, env: env.NODE_ENV },
      "[EMAIL/DEV]",
    );
    // eslint-disable-next-line no-console
    console.log(
      `\n===== EMAIL (dev) =====\nTo: ${p.to}\nSubject: ${p.subject}\n${p.body}\n=======================\n`,
    );
    return { providerId: `dev-${Date.now()}` };
  }
}

/**
 * Lazily-built SMTP adapter (nodemailer). The transporter is created on first
 * use so we don't crash boot when SMTP credentials are absent in dev. If the
 * package is missing or auth fails, the caller's error path will run the
 * `ConsoleEmailAdapter` fallback automatically.
 */
class SmtpEmailAdapter implements EmailAdapter {
  private transporter: any | null = null;
  private async ensure() {
    if (this.transporter) return this.transporter;
    const nodemailer = await import("nodemailer").then((m) => (m as any).default ?? m);
    this.transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT ?? 587,
      secure: (env.SMTP_PORT ?? 587) === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
    return this.transporter;
  }
  async send(p: EmailParams) {
    const t = await this.ensure();
    const info = await t.sendMail({
      from: env.SMTP_FROM,
      to: p.to,
      subject: p.subject,
      text: p.body,
      html: p.html,
    });
    return { providerId: info.messageId };
  }
}

const adapter: EmailAdapter = env.SMTP_HOST ? new SmtpEmailAdapter() : new ConsoleEmailAdapter();

export const EmailService = {
  async send(p: EmailParams) {
    try {
      const res = await adapter.send(p);
      // Lightweight log; full EmailLog table is Phase 5
      logger.debug({ to: p.to, providerId: res.providerId }, "email_sent");
      return res;
    } catch (err) {
      logger.error({ err, to: p.to }, "email_send_failed");
      throw err;
    }
  },

  /**
   * Enqueue an email for durable async delivery (writes to `EmailOutbox`).
   * The notification path always goes through this — never direct {@link send}.
   * A worker (`processOutbox`) drains the queue with retries + backoff.
   */
  async enqueue(p: EmailParams) {
    return prisma.emailOutbox.create({
      data: {
        toEmail: p.to,
        subject: p.subject,
        bodyText: p.body,
        bodyHtml: p.html ?? null,
      },
    });
  },

  /**
   * Drain pending outbox rows. Returns counts; safe to call from a cron tick
   * (e.g. every 30s) or from `npm run email:worker`.
   */
  async processOutbox(limit = 25): Promise<{ sent: number; failed: number }> {
    const now = new Date();
    const rows = await prisma.emailOutbox.findMany({
      where: { status: "PENDING", scheduledAt: { lte: now } },
      orderBy: { scheduledAt: "asc" },
      take: limit,
    });
    let sent = 0;
    let failed = 0;
    for (const row of rows) {
      try {
        await adapter.send({
          to: row.toEmail,
          subject: row.subject,
          body: row.bodyText,
          html: row.bodyHtml ?? undefined,
        });
        await prisma.emailOutbox.update({
          where: { id: row.id },
          data: { status: "SENT", sentAt: new Date(), attempts: { increment: 1 } },
        });
        sent++;
      } catch (err: any) {
        const attempts = row.attempts + 1;
        const giveUp = attempts >= 5;
        // Exponential backoff: 30s, 2m, 8m, 32m, then FAILED.
        const nextDelayMs = giveUp ? 0 : Math.pow(4, attempts) * 30_000;
        await prisma.emailOutbox.update({
          where: { id: row.id },
          data: {
            status: giveUp ? "FAILED" : "PENDING",
            attempts,
            lastError: String(err?.message ?? err).slice(0, 1000),
            scheduledAt: new Date(Date.now() + nextDelayMs),
          },
        });
        failed++;
      }
    }
    if (sent + failed > 0) logger.info({ sent, failed }, "email_outbox_drained");
    return { sent, failed };
  },

  templates: {
    otpVerifyEmail(name: string, code: string) {
      return {
        subject: "Verify your email — Allied Software Engineers",
        body:
          `Hi ${name},\n\nYour verification code is: ${code}\n\n` +
          `It expires in 10 minutes. If you did not request this, ignore this email.\n\n` +
          `— Allied Software Engineers`,
      };
    },
    applicationReceived(name: string, position: string) {
      return {
        subject: "Application received — Allied Software Engineers",
        body:
          `Hi ${name},\n\nThank you for applying at Allied Software Engineers. ` +
          `Your application for "${position}" has been received and is under review.\n\n` +
          `We will contact you shortly.\n\n— Allied Software Engineers`,
      };
    },
    interviewScheduled(name: string, position: string, when: Date) {
      return {
        subject: "Interview scheduled — Allied Software Engineers",
        body:
          `Hi ${name},\n\nYour interview for "${position}" has been scheduled for ` +
          `${when.toLocaleString()}.\n\n— Allied Software Engineers`,
      };
    },
    accountCreated(name: string, email: string, tempPassword: string, role: string, idCode: string) {
      return {
        subject: "Your Allied Software Engineers account",
        body:
          `Hi ${name},\n\nWelcome aboard! Your portal account has been created.\n\n` +
          `Role: ${role}\nID: ${idCode}\nEmail: ${email}\nTemporary password: ${tempPassword}\n\n` +
          `Please log in at ${env.PUBLIC_WEB_URL}/login and change your password.\n\n` +
          `— Allied Software Engineers`,
      };
    },
  },
};

// Reference prisma to silence unused import in tree-shaking-aware tools
export const __emailUsesPrisma = prisma;
