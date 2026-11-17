import prisma from "@/lib/prisma";

export interface NextRound {
  path: string;
  roundName: string;
  roundType: "AI_INTERVIEW" | "WRITTEN";
  durationMinutes: number;
}

/**
 * The candidate's next open round on the same job, after the round behind
 * `accessToken`. This is what lets one link carry a candidate through every
 * round: each completion screen hands them straight to the next one.
 */
export async function findNextRound(accessToken: string): Promise<NextRound | null> {
  const current = await prisma.interview.findUnique({
    where: { accessToken },
    select: { applicantId: true, jobId: true, round: { select: { sequence: true } } },
  });
  if (!current) return null;

  const next = await prisma.interview.findFirst({
    where: {
      applicantId: current.applicantId,
      jobId: current.jobId,
      status: { in: ["SCHEDULED", "IN_PROGRESS"] },
      expiresAt: { gt: new Date() },
      round: { sequence: { gt: current.round.sequence }, isArchived: false },
    },
    include: { round: { select: { name: true, type: true, durationMinutes: true } } },
    orderBy: [{ round: { sequence: "asc" } }, { createdAt: "asc" }],
  });
  if (!next) return null;

  return {
    path: `/${next.round.type === "WRITTEN" ? "written" : "live"}/${next.accessToken}`,
    roundName: next.round.name,
    roundType: next.round.type,
    durationMinutes: next.round.durationMinutes,
  };
}
