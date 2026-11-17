import prisma from "@/lib/prisma";
import { CreditReason, MINUTES_PER_CREDIT } from "@/types/interview";
import type { Prisma } from "@prisma/client";

/**
 * Applies a credit movement and records it in the ledger.
 *
 * Balance and ledger are written in one transaction so `balanceAfter` can never
 * disagree with `Organization.creditBalance`.
 */
export async function recordCredits(opts: {
  orgId: string;
  delta: number;
  reason: CreditReason;
  interviewId?: string;
  note?: string;
  tx?: Prisma.TransactionClient;
}): Promise<number> {
  const run = async (tx: Prisma.TransactionClient) => {
    const org = await tx.organization.update({
      where: { id: opts.orgId },
      data: { creditBalance: { increment: opts.delta } },
      select: { creditBalance: true },
    });

    await tx.creditLedger.create({
      data: {
        orgId: opts.orgId,
        delta: opts.delta,
        balanceAfter: org.creditBalance,
        reason: opts.reason,
        interviewId: opts.interviewId ?? null,
        note: opts.note ?? null,
      },
    });

    return org.creditBalance;
  };

  return opts.tx ? run(opts.tx) : prisma.$transaction(run);
}

/** Credits an interview of `durationMinutes` will consume if it runs in full. */
export function creditsForRound(durationMinutes: number): number {
  return Math.round((durationMinutes / MINUTES_PER_CREDIT) * 100) / 100;
}

export interface CreditCheck {
  ok: boolean;
  balance: number;
  required: number;
  shortfall: number;
}

/**
 * Checks whether an org can afford one interview of the given length.
 * Scheduling is blocked up-front rather than failing once the candidate joins.
 */
export async function checkCredits(
  orgId: string,
  durationMinutes: number
): Promise<CreditCheck> {
  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: { creditBalance: true },
  });

  const balance = org?.creditBalance ?? 0;
  const required = creditsForRound(durationMinutes);

  return {
    ok: balance >= required,
    balance,
    required,
    shortfall: Math.max(0, Math.round((required - balance) * 100) / 100),
  };
}
