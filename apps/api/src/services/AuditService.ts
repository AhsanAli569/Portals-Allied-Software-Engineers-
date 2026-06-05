import type { Role } from "@portals/shared";
import { prisma } from "../db/prisma.js";
import { logger } from "../config/logger.js";

export type AuditInput = {
  actorUserId?: string | null;
  actorRole?: Role | null;
  ip?: string | null;
  userAgent?: string | null;
  action: string;
  entity: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  meta?: Record<string, unknown>;
};

export const AuditService = {
  async record(input: AuditInput): Promise<void> {
    try {
      await prisma.auditLog.create({
        data: {
          actorUserId: input.actorUserId ?? null,
          actorRole: (input.actorRole ?? null) as Role | null,
          ip: input.ip ?? null,
          userAgent: input.userAgent ?? null,
          action: input.action,
          entity: input.entity,
          entityId: input.entityId,
          before: (input.before ?? null) as any,
          after: (input.after ?? null) as any,
          meta: (input.meta ?? null) as any,
        },
      });
    } catch (err) {
      logger.error({ err, input }, "audit_record_failed");
    }
  },
};
