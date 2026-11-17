import { resolveLiveSession, type LiveDenial, type LiveSession } from "@/lib/live/session";
import type { InterviewStatus } from "@/types/interview";

/** Grace after the deadline for a last autosave or submit still in flight. */
export const SUBMIT_GRACE_SECONDS = 120;

export function writtenDeadline(session: Pick<LiveSession, "startedAt" | "round">): Date | null {
  if (!session.startedAt) return null;
  return new Date(session.startedAt.getTime() + session.round.durationMinutes * 60 * 1000);
}

export function pastDeadline(session: Pick<LiveSession, "startedAt" | "round">, graceSeconds = 0): boolean {
  const deadline = writtenDeadline(session);
  return !!deadline && Date.now() > deadline.getTime() + graceSeconds * 1000;
}

/**
 * Resolves a candidate's written-round link. Same token rules as the voice
 * interview, plus a check that the round really is a written one.
 */
export async function resolveWrittenSession(
  token: string,
  statuses: InterviewStatus[] = ["SCHEDULED", "IN_PROGRESS"]
): Promise<{ ok: true; session: LiveSession } | LiveDenial> {
  const result = await resolveLiveSession(token, statuses);
  if (!result.ok) return result;
  if (result.session.round.type !== "WRITTEN") {
    return {
      ok: false,
      reason: "NOT_FOUND",
      message: "This link is for an AI interview, not a written round.",
      status: 404,
    };
  }
  return result;
}
