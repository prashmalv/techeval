import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { resolveLiveSession, nextSequence } from "@/lib/live/session";
import { buildInterviewerContext } from "@/lib/live/context";
import { openingLine } from "@/lib/ai/interviewer";

export const maxDuration = 60;

/**
 * Opens the interview.
 *
 * Idempotent: a refresh mid-interview returns the existing transcript rather
 * than restarting the clock or re-greeting the candidate.
 */
export async function POST(_req: NextRequest, { params }: { params: { token: string } }) {
  const result = await resolveLiveSession(params.token);
  if (!result.ok) {
    return NextResponse.json({ error: result.message, reason: result.reason }, { status: result.status });
  }

  const session = result.session;

  if (session.round.type === "WRITTEN") {
    return NextResponse.json(
      { error: "This link is for a written round.", reason: "WRONG_ROUND_TYPE" },
      { status: 400 }
    );
  }

  // Already running — hand back current state so the client can resume.
  if (session.status === "IN_PROGRESS") {
    return NextResponse.json({
      resumed: true,
      startedAt: session.startedAt,
      durationMinutes: session.round.durationMinutes,
      messages: session.messages
        .filter((m) => m.role !== "SYSTEM")
        .map((m) => ({ id: m.id, role: m.role, content: m.content, spokenAt: m.spokenAt })),
    });
  }

  const ctx = buildInterviewerContext(session);
  const greeting = openingLine(ctx);
  const startedAt = new Date();

  const message = await prisma.$transaction(async (tx) => {
    await tx.interview.update({
      where: { id: session.id },
      data: { status: "IN_PROGRESS", startedAt },
    });

    return tx.interviewMessage.create({
      data: {
        interviewId: session.id,
        role: "INTERVIEWER",
        content: greeting,
        sequence: await nextSequence(session.id),
        spokenAt: startedAt,
      },
    });
  });

  return NextResponse.json({
    resumed: false,
    startedAt,
    durationMinutes: session.round.durationMinutes,
    messages: [
      { id: message.id, role: message.role, content: message.content, spokenAt: message.spokenAt },
    ],
  });
}
