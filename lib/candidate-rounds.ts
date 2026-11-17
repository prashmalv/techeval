import prisma from "@/lib/prisma";
import type { InterviewStatus, RoundType } from "@/types/interview";

export interface CandidateRound {
  id: string;
  orgName: string;
  jobTitle: string;
  roundName: string;
  roundType: RoundType;
  sequence: number;
  durationMinutes: number;
  questionCount: number;
  status: InterviewStatus;
  scheduledAt: Date;
  expiresAt: Date;
  /** Path the candidate opens; null when the round cannot be taken (done, expired, locked). */
  href: string | null;
  /** Why the round cannot be opened yet, if it is locked behind an earlier one. */
  lockedReason: string | null;
}

const OPEN_STATUSES: InterviewStatus[] = ["SCHEDULED", "IN_PROGRESS"];
const VISIBLE_STATUSES: InterviewStatus[] = ["SCHEDULED", "IN_PROGRESS", "COMPLETED", "EXPIRED", "NO_SHOW"];

/**
 * Every round scheduled for this email address, across all hiring orgs.
 *
 * Only call this for a user whose email is verified — the access tokens in
 * `href` are the candidate's credentials for each round.
 */
export async function listCandidateRounds(email: string): Promise<CandidateRound[]> {
  const interviews = await prisma.interview.findMany({
    where: {
      applicant: { email: { equals: email.trim(), mode: "insensitive" } },
      status: { in: VISIBLE_STATUSES },
    },
    include: {
      org: { select: { name: true } },
      job: { select: { id: true, title: true } },
      round: {
        select: { name: true, type: true, sequence: true, durationMinutes: true, questionCount: true },
      },
    },
    orderBy: [{ jobId: "asc" }, { scheduledAt: "asc" }],
  });

  const now = new Date();

  return interviews
    .map((i) => {
      const lapsed = i.status === "SCHEDULED" && i.expiresAt < now;
      const status: InterviewStatus = lapsed ? "EXPIRED" : i.status;

      // A later round on the same job waits until earlier ones are finished, so the
      // written round can build on (and be checked against) the AI interview.
      const blocker = interviews.find(
        (o) =>
          o.id !== i.id &&
          o.jobId === i.jobId &&
          o.round.sequence < i.round.sequence &&
          OPEN_STATUSES.includes(o.status) &&
          o.expiresAt >= now
      );

      const open = OPEN_STATUSES.includes(status);
      const base = i.round.type === "WRITTEN" ? "/written" : "/live";

      return {
        id: i.id,
        orgName: i.org.name,
        jobTitle: i.job.title,
        roundName: i.round.name,
        roundType: i.round.type,
        sequence: i.round.sequence,
        durationMinutes: i.round.durationMinutes,
        questionCount: i.round.questionCount,
        status,
        scheduledAt: i.scheduledAt,
        expiresAt: i.expiresAt,
        href: open && !blocker ? `${base}/${i.accessToken}` : null,
        lockedReason: open && blocker ? `Complete "${blocker.round.name}" first` : null,
      };
    })
    .sort((a, b) => a.jobTitle.localeCompare(b.jobTitle) || a.sequence - b.sequence);
}

/** Whether anything is scheduled for this email — safe to call before verification. */
export async function hasCandidateRounds(email: string): Promise<boolean> {
  const count = await prisma.interview.count({
    where: { applicant: { email: { equals: email.trim(), mode: "insensitive" } } },
  });
  return count > 0;
}
