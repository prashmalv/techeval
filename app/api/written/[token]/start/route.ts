import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { resolveWrittenSession, writtenDeadline } from "@/lib/written/access";
import { candidateView, ensureWrittenQuestions } from "@/lib/written/service";
import type { WrittenAnswer } from "@/types/interview";

export const maxDuration = 120;

/**
 * Starts (or resumes) the written round and returns the candidate's questions.
 * The clock starts on the first call; later calls resume against the same deadline.
 */
export async function POST(_req: NextRequest, { params }: { params: { token: string } }) {
  const result = await resolveWrittenSession(params.token);
  if (!result.ok) {
    return NextResponse.json({ error: result.message, reason: result.reason }, { status: result.status });
  }
  const session = result.session;

  try {
    // Generate before starting the clock, so generation time is never charged to the candidate.
    const questions = await ensureWrittenQuestions(session.id);

    let startedAt = session.startedAt;
    if (session.status === "SCHEDULED") {
      startedAt = new Date();
      const updated = await prisma.interview.updateMany({
        where: { id: session.id, status: "SCHEDULED" },
        data: { status: "IN_PROGRESS", startedAt },
      });
      if (updated.count === 0) {
        // A parallel tab started it first — use its start time.
        const current = await prisma.interview.findUniqueOrThrow({
          where: { id: session.id },
          select: { startedAt: true },
        });
        startedAt = current.startedAt;
      }
    }

    const written = await prisma.writtenSubmission.findUnique({
      where: { interviewId: session.id },
      select: { answers: true },
    });

    const answers = ((written?.answers ?? []) as unknown as WrittenAnswer[]).map((a) => ({
      questionId: a.questionId,
      text: a.text ?? "",
      fileName: a.fileName ?? null,
      fileWordCount: a.fileMeta?.wordCount ?? null,
    }));

    return NextResponse.json({
      questions: candidateView(questions),
      answers,
      deadline: writtenDeadline({ startedAt, round: session.round })?.toISOString(),
    });
  } catch (err) {
    console.error("Failed to start written round:", err);
    return NextResponse.json(
      { error: "We could not prepare your questions. Please refresh in a minute." },
      { status: 500 }
    );
  }
}
