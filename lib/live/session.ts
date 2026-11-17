import prisma from "@/lib/prisma";
import type { InterviewStatus } from "@/types/interview";

/**
 * The candidate is never signed in — their interview link IS their credential.
 * Every `/api/live/*` route resolves the session through here so the token,
 * expiry, and status checks can never be skipped in one route by accident.
 */

export type LiveDenialReason =
  | "NOT_FOUND"
  | "EXPIRED"
  | "CANCELLED"
  | "ALREADY_COMPLETED"
  | "NOT_STARTED"
  | "TOO_EARLY";

export interface LiveDenial {
  ok: false;
  reason: LiveDenialReason;
  message: string;
  status: number;
}

export type LiveSession = NonNullable<Awaited<ReturnType<typeof loadInterview>>>;

async function loadInterview(accessToken: string) {
  return prisma.interview.findUnique({
    where: { accessToken },
    include: {
      org: { select: { id: true, name: true, creditBalance: true } },
      applicant: {
        select: { id: true, name: true, email: true, parsedResume: true },
      },
      job: {
        select: {
          id: true,
          title: true,
          level: true,
          minExperience: true,
          maxExperience: true,
          requiredSkills: true,
          description: true,
        },
      },
      round: true,
      aiInterviewer: true,
      messages: { orderBy: { sequence: "asc" } },
      written: true,
    },
  });
}

/**
 * A candidate may join this far ahead of their slot. Wide on purpose — being
 * strict here just generates support tickets when someone's clock is off.
 */
const EARLY_JOIN_GRACE_MINUTES = 60;

export interface LiveSuccess {
  ok: true;
  session: LiveSession;
}

/**
 * @param requireStatuses statuses that are valid for this operation. Defaults to
 *   the join-time set; turn/proctor routes pass `["IN_PROGRESS"]`.
 */
export async function resolveLiveSession(
  accessToken: string,
  requireStatuses: InterviewStatus[] = ["SCHEDULED", "IN_PROGRESS"]
): Promise<LiveSuccess | LiveDenial> {
  if (!accessToken || accessToken.length < 20) {
    return {
      ok: false,
      reason: "NOT_FOUND",
      message: "This interview link is not valid.",
      status: 404,
    };
  }

  const session = await loadInterview(accessToken);

  if (!session) {
    return {
      ok: false,
      reason: "NOT_FOUND",
      message: "This interview link is not valid. Please check the link in your invitation email.",
      status: 404,
    };
  }

  if (session.status === "CANCELLED") {
    return {
      ok: false,
      reason: "CANCELLED",
      message:
        "This interview was cancelled by the hiring team. Please contact them if you think this is a mistake.",
      status: 410,
    };
  }

  if (session.status === "COMPLETED") {
    return {
      ok: false,
      reason: "ALREADY_COMPLETED",
      message: "You have already completed this interview. Thank you!",
      status: 409,
    };
  }

  // Expiry is checked before the status set so a lapsed link always reads as
  // expired rather than "wrong state".
  // A session already under way is never cut off by its link expiring — the
  // round's own time limit governs it from here.
  if (session.expiresAt < new Date() && session.status !== "IN_PROGRESS") {
    // Record the lapse once so the recruiter's list stops showing it as pending.
    if (session.status === "SCHEDULED") {
      await prisma.interview.update({
        where: { id: session.id },
        data: { status: "EXPIRED" },
      });
    }
    return {
      ok: false,
      reason: "EXPIRED",
      message:
        "This interview link has expired. Ask the hiring team to send you a fresh invitation.",
      status: 410,
    };
  }

  if (!requireStatuses.includes(session.status)) {
    return {
      ok: false,
      reason: "NOT_STARTED",
      message: "This interview is not currently open.",
      status: 409,
    };
  }

  const earliest = new Date(
    session.scheduledAt.getTime() - EARLY_JOIN_GRACE_MINUTES * 60 * 1000
  );
  if (session.status === "SCHEDULED" && new Date() < earliest) {
    return {
      ok: false,
      reason: "TOO_EARLY",
      message: `This interview opens closer to your scheduled time. Please come back within an hour of your slot.`,
      status: 425,
    };
  }

  return { ok: true, session };
}

/** Next sequence number for an interview's transcript. */
export async function nextSequence(interviewId: string): Promise<number> {
  const last = await prisma.interviewMessage.findFirst({
    where: { interviewId },
    orderBy: { sequence: "desc" },
    select: { sequence: true },
  });
  return (last?.sequence ?? 0) + 1;
}

/** Seconds elapsed since the interview started, or 0 if it hasn't. */
export function elapsedSeconds(startedAt: Date | null): number {
  if (!startedAt) return 0;
  return Math.max(0, Math.floor((Date.now() - startedAt.getTime()) / 1000));
}
