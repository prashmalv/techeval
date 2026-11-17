import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { pastDeadline, resolveWrittenSession, SUBMIT_GRACE_SECONDS } from "@/lib/written/access";
import type { WrittenAnswer, WrittenQuestion, WrittenTelemetry } from "@/types/interview";

const MAX_ANSWER_CHARS = 30_000;

const num = z.number().finite().min(0).max(10_000_000);

const schema = z.object({
  answers: z
    .array(z.object({ questionId: z.string().min(1).max(40), text: z.string().max(MAX_ANSWER_CHARS) }))
    .max(3),
  telemetry: z
    .record(
      z.object({
        typedChars: num,
        pastedChars: num,
        pasteCount: num,
        largestPaste: num,
        keystrokes: num,
        activeSeconds: num,
        secondsToFirstInput: num.nullable(),
      })
    )
    .optional(),
});

/** Autosave: typed answers plus writing telemetry. Uploaded files are left untouched. */
export async function PUT(req: NextRequest, { params }: { params: { token: string } }) {
  const result = await resolveWrittenSession(params.token, ["IN_PROGRESS"]);
  if (!result.ok) {
    return NextResponse.json({ error: result.message, reason: result.reason }, { status: result.status });
  }
  const session = result.session;

  if (pastDeadline(session, SUBMIT_GRACE_SECONDS)) {
    return NextResponse.json({ error: "Time is up for this round.", reason: "TIME_UP" }, { status: 409 });
  }

  try {
    const data = schema.parse(await req.json());
    const questions = (session.written?.questions ?? []) as unknown as WrittenQuestion[];
    const valid = new Set(questions.map((q) => q.id));

    const existing = (session.written?.answers ?? []) as unknown as WrittenAnswer[];
    const byId = new Map(existing.map((a) => [a.questionId, a]));
    for (const a of data.answers) {
      if (!valid.has(a.questionId)) continue;
      byId.set(a.questionId, { ...(byId.get(a.questionId) ?? { questionId: a.questionId }), text: a.text });
    }

    const telemetry: Record<string, WrittenTelemetry> = {
      ...((session.written?.telemetry ?? {}) as unknown as Record<string, WrittenTelemetry>),
    };
    for (const [qid, t] of Object.entries(data.telemetry ?? {})) {
      if (valid.has(qid)) telemetry[qid] = t;
    }

    await prisma.writtenSubmission.update({
      where: { interviewId: session.id },
      data: {
        answers: Array.from(byId.values()) as unknown as Prisma.InputJsonValue,
        telemetry: telemetry as unknown as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Answer is too long or malformed." }, { status: 400 });
    }
    console.error("Written autosave failed:", err);
    return NextResponse.json({ error: "Could not save. Retrying…" }, { status: 500 });
  }
}
