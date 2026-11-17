import prisma from "@/lib/prisma";
import { CreditReason, MINUTES_PER_CREDIT, WRITTEN_ROUND_CREDITS } from "@/types/interview";
import type { Prisma, RoundType } from "@prisma/client";

/**
 * Applies a credit movement and records it in the ledger.
 *
 * Balance and ledger are written in one transaction so `balanceAfter` can never
 * disagree with `Organization.creditBalance`.
 *
 * Orgs on unlimited credits (the platform owner) are never debited for usage —
 * the ledger still records what the usage would have cost, with delta 0, so
 * internal consumption stays visible.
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
    const current = await tx.organization.findUniqueOrThrow({
      where: { id: opts.orgId },
      select: { unlimitedCredits: true },
    });

    const waived = current.unlimitedCredits && opts.reason === "INTERVIEW_USAGE";
    const delta = waived ? 0 : opts.delta;

    const org = await tx.organization.update({
      where: { id: opts.orgId },
      data: { creditBalance: { increment: delta } },
      select: { creditBalance: true },
    });

    await tx.creditLedger.create({
      data: {
        orgId: opts.orgId,
        delta,
        balanceAfter: org.creditBalance,
        reason: opts.reason,
        interviewId: opts.interviewId ?? null,
        note: waived
          ? `${opts.note ?? "Usage"} · ${Math.abs(opts.delta)} credits (unlimited plan, not charged)`
          : (opts.note ?? null),
      },
    });

    return org.creditBalance;
  };

  return opts.tx ? run(opts.tx) : prisma.$transaction(run);
}

/** Credits an interview of `durationMinutes` will consume if it runs in full. */
export function creditsForRound(durationMinutes: number, type: RoundType = "AI_INTERVIEW"): number {
  if (type === "WRITTEN") return WRITTEN_ROUND_CREDITS;
  return Math.round((durationMinutes / MINUTES_PER_CREDIT) * 100) / 100;
}

export interface CreditCheck {
  ok: boolean;
  balance: number;
  required: number;
  shortfall: number;
  unlimited: boolean;
}

/**
 * Checks whether an org can afford `count` interviews on a round.
 * Scheduling is blocked up-front rather than failing once the candidate joins.
 */
export async function checkCredits(
  orgId: string,
  durationMinutes: number,
  type: RoundType = "AI_INTERVIEW",
  count = 1
): Promise<CreditCheck> {
  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: { creditBalance: true, unlimitedCredits: true },
  });

  const balance = org?.creditBalance ?? 0;
  const unlimited = org?.unlimitedCredits ?? false;
  const required = Math.round(creditsForRound(durationMinutes, type) * count * 100) / 100;

  return {
    ok: unlimited || balance >= required,
    balance,
    required,
    shortfall: unlimited ? 0 : Math.max(0, Math.round((required - balance) * 100) / 100),
    unlimited,
  };
}
