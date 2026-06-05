import type { Prisma } from "@prisma/client";
import { prisma } from "../db/prisma.js";

export type IdentityKey =
  | "INTERN_ROLL"
  | "EMPLOYEE_ID"
  | "CERTIFICATE_INT"
  | "CERTIFICATE_APP"
  | "CERTIFICATE_EMP"
  | "CERTIFICATE_EXP"
  | "OFFER_LETTER";

/**
 * Allocate the next monotonic identity value for the given key.
 * Atomic, transactional, no recycling. Records allocation for audit/recovery.
 */
export const IdentityService = {
  async allocate(
    key: IdentityKey,
    ownerUserId?: string | null,
    tx?: Prisma.TransactionClient,
  ): Promise<string> {
    const run = async (client: Prisma.TransactionClient) => {
      // Atomic increment using updateMany with current row read.
      // We use $queryRaw with FOR UPDATE for proper locking.
      const rows = await client.$queryRaw<{ nextValue: bigint }[]>`
        SELECT "nextValue" FROM "IdentitySequence"
        WHERE "key" = ${key}::"IdentityKey"
        FOR UPDATE
      `;
      if (rows.length === 0) {
        throw new Error(`IdentitySequence row missing for key=${key}. Did you run the seed?`);
      }
      const current = rows[0]!.nextValue;
      await client.identitySequence.update({
        where: { key: key as any },
        data: { nextValue: current + 1n },
      });
      await client.identityAllocation.create({
        data: { key: key as any, value: current, ownerUserId: ownerUserId ?? null },
      });
      return current.toString();
    };

    if (tx) return run(tx);
    return prisma.$transaction((t) => run(t));
  },
};
