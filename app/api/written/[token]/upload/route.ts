import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { pastDeadline, resolveWrittenSession, SUBMIT_GRACE_SECONDS } from "@/lib/written/access";
import { DocumentError, extractDocument } from "@/lib/documents";
import { uploadInterviewArtifact } from "@/lib/azure-storage";
import type { WrittenAnswer, WrittenQuestion } from "@/types/interview";

export const maxDuration = 60;

async function load(token: string) {
  const result = await resolveWrittenSession(token, ["IN_PROGRESS"]);
  if (!result.ok) {
    return { error: NextResponse.json({ error: result.message }, { status: result.status }) };
  }
  if (pastDeadline(result.session, SUBMIT_GRACE_SECONDS)) {
    return { error: NextResponse.json({ error: "Time is up for this round." }, { status: 409 }) };
  }
  return { session: result.session };
}

/** Attaches a PDF/DOCX/TXT answer document to one question, replacing any earlier file. */
export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  const { session, error } = await load(params.token);
  if (error) return error;

  try {
    const form = await req.formData();
    const file = form.get("file");
    const questionId = String(form.get("questionId") ?? "");

    const questions = (session.written?.questions ?? []) as unknown as WrittenQuestion[];
    if (!questions.some((q) => q.id === questionId)) {
      return NextResponse.json({ error: "Unknown question." }, { status: 400 });
    }
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file was uploaded." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const { text, meta } = await extractDocument(buffer, file.name, file.type);

    const fileUrl = await uploadInterviewArtifact(
      buffer,
      `answer-${questionId}-${file.name}`,
      session.orgId,
      session.id,
      file.type || "application/octet-stream"
    );

    const answers = (session.written?.answers ?? []) as unknown as WrittenAnswer[];
    const others = answers.filter((a) => a.questionId !== questionId);
    const current = answers.find((a) => a.questionId === questionId) ?? { questionId, text: "" };

    await prisma.writtenSubmission.update({
      where: { interviewId: session.id },
      data: {
        answers: [
          ...others,
          {
            ...current,
            fileName: file.name,
            fileUrl,
            fileText: text,
            fileMeta: meta,
            fileUploadedAt: new Date().toISOString(),
          },
        ] as unknown as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json({ ok: true, fileName: file.name, wordCount: meta.wordCount });
  } catch (err) {
    if (err instanceof DocumentError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("Written upload failed:", err);
    return NextResponse.json({ error: "Upload failed. Please try again." }, { status: 500 });
  }
}

/** Removes the uploaded document from one question. */
export async function DELETE(req: NextRequest, { params }: { params: { token: string } }) {
  const { session, error } = await load(params.token);
  if (error) return error;

  const questionId = new URL(req.url).searchParams.get("questionId") ?? "";
  const answers = (session.written?.answers ?? []) as unknown as WrittenAnswer[];

  await prisma.writtenSubmission.update({
    where: { interviewId: session.id },
    data: {
      answers: answers.map((a) =>
        a.questionId === questionId
          ? { ...a, fileName: null, fileUrl: null, fileText: null, fileMeta: null, fileUploadedAt: null }
          : a
      ) as unknown as Prisma.InputJsonValue,
    },
  });

  return NextResponse.json({ ok: true });
}
