import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { resolveLiveSession, elapsedSeconds } from "@/lib/live/session";
import { finaliseInterview } from "@/lib/live/finalise";

export const maxDuration = 300;

const schema = z.object({
  /** Why the session stopped, for the recruiter's benefit. */
  reason: z.enum(["COMPLETED", "CANDIDATE_LEFT", "TIMED_OUT"]).default("COMPLETED"),
});

/**
 * Ends the interview: stops the clock, debits credits, and produces the report.
 *
 * Idempotent — a double-submit from an unloading page must not double-charge or
 * re-run the evaluation.
 */
export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  const result = await resolveLiveSession(params.token, ["IN_PROGRESS"]);

  if (!result.ok) {
    // Already completed is a success from the client's point of view.
    if (result.reason === "ALREADY_COMPLETED") {
      return NextResponse.json({ ok: true, alreadyCompleted: true });
    }
    return NextResponse.json({ error: result.message, reason: result.reason }, { status: result.status });
  }

  const session = result.session;

  let reason: z.infer<typeof schema>["reason"] = "COMPLETED";
  try {
    reason = schema.parse(await req.json().catch(() => ({}))).reason;
  } catch {
    // Body is optional; default reason stands.
  }

  const durationSeconds = elapsedSeconds(session.startedAt);

  try {
    await finaliseInterview({ interviewId: session.id, durationSeconds, reason });
  } catch (err) {
    console.error("Failed to finalise interview:", err);
    // The session is over for the candidate either way — never leave them stuck
    // on a spinner because report generation had a bad day.
    return NextResponse.json({
      ok: true,
      evaluationPending: true,
      message: "Your interview has been submitted. The report is still being prepared.",
    });
  }

  return NextResponse.json({ ok: true, durationSeconds });
}
