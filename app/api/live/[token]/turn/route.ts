import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { resolveLiveSession, nextSequence, elapsedSeconds } from "@/lib/live/session";
import { buildInterviewerContext } from "@/lib/live/context";
import { nextInterviewerTurn } from "@/lib/ai/interviewer";

export const maxDuration = 120;

const schema = z.object({
  /** What the candidate just said, as recognised by speech-to-text. */
  utterance: z.string().max(8000),
});

/**
 * Records the candidate's turn and returns the interviewer's reply.
 *
 * The interview ends when the model decides it is done or the round's clock runs
 * out — whichever comes first. A hard grace period past the scheduled length
 * stops a stalled session from billing forever.
 */
export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  const result = await resolveLiveSession(params.token, ["IN_PROGRESS"]);
  if (!result.ok) {
    return NextResponse.json({ error: result.message, reason: result.reason }, { status: result.status });
  }

  const session = result.session;

  let body: z.infer<typeof schema>;
  try {
    body = schema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const utterance = body.utterance.trim();
  const elapsed = elapsedSeconds(session.startedAt);
  const totalSeconds = session.round.durationMinutes * 60;
  const secondsRemaining = Math.max(0, totalSeconds - elapsed);

  // Allow a little overrun so a final answer isn't guillotined mid-sentence,
  // but never let a forgotten tab run up credits indefinitely.
  const forceWrapUp = elapsed > totalSeconds + 60;

  const ctx = buildInterviewerContext(session);

  const history = session.messages
    .filter((m) => m.role !== "SYSTEM")
    .map((m) => ({
      role: m.role as "INTERVIEWER" | "CANDIDATE",
      content: m.content,
    }));

  // An empty utterance means the candidate stayed silent; the model still needs
  // a turn so it can prompt them or move on.
  if (utterance) {
    const seq = await nextSequence(session.id);
    await prisma.interviewMessage.create({
      data: {
        interviewId: session.id,
        role: "CANDIDATE",
        content: utterance,
        sequence: seq,
      },
    });
    history.push({ role: "CANDIDATE", content: utterance });
  }

  let decision;
  try {
    decision = await nextInterviewerTurn({
      ctx,
      history,
      secondsRemaining,
      forceWrapUp,
    });
  } catch (err) {
    console.error("Interviewer turn failed:", err);
    return NextResponse.json(
      {
        error:
          "The interviewer could not respond just now. Please wait a moment and repeat your answer.",
        retryable: true,
      },
      { status: 503 }
    );
  }

  const message = await prisma.interviewMessage.create({
    data: {
      interviewId: session.id,
      role: "INTERVIEWER",
      content: decision.reply,
      sequence: await nextSequence(session.id),
      skillKey: decision.skillKey,
    },
  });

  return NextResponse.json({
    message: {
      id: message.id,
      role: message.role,
      content: message.content,
      spokenAt: message.spokenAt,
    },
    isComplete: decision.isComplete,
    secondsRemaining,
    coveredSkills: decision.coveredSkills,
  });
}
