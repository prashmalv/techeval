import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { apiError, notFound } from "@/lib/api";
import { ensureWrittenQuestions, finaliseWritten } from "@/lib/written/service";
import type { WrittenQuestion } from "@/types/interview";

export const maxDuration = 300;

async function loadScoped(id: string, orgId: string) {
  return prisma.interview.findFirst({
    where: { id, orgId },
    include: { round: { select: { type: true } }, evaluation: { select: { id: true } } },
  });
}

const actionSchema = z.object({
  action: z.enum(["generate", "regenerate", "finalise"]),
});

/**
 * HR actions on a written round:
 *  - generate / regenerate: draft this candidate's questions for review (only before they start)
 *  - finalise: submit an abandoned round, or retry a failed evaluation
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const { action } = actionSchema.parse(await req.json());

    const interview = await loadScoped(params.id, ctx.orgId);
    if (!interview) return notFound("Interview");
    if (interview.round.type !== "WRITTEN") {
      return NextResponse.json({ error: "This is not a written round." }, { status: 400 });
    }

    if (action === "finalise") {
      if (interview.status !== "IN_PROGRESS" && !(interview.status === "COMPLETED" && !interview.evaluation)) {
        return NextResponse.json(
          { error: "Only a round in progress, or a completed one without a report, can be finalised." },
          { status: 409 }
        );
      }
      await finaliseWritten(interview.id);
      return NextResponse.json({ ok: true });
    }

    if (interview.status !== "SCHEDULED") {
      return NextResponse.json(
        { error: "Questions can only be changed before the candidate starts the round." },
        { status: 409 }
      );
    }

    const questions = await ensureWrittenQuestions(interview.id, { regenerate: action === "regenerate" });
    return NextResponse.json({ questions });
  } catch (err) {
    return apiError(err, "Failed to update the written round");
  }
}

const editSchema = z.object({
  questions: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        title: z.string().min(3).max(200),
        scenario: z.string().min(20).max(6000),
        tasks: z.array(z.string().min(2).max(600)).min(1).max(6),
        skill: z.string().max(120),
        evaluationFocus: z.string().max(4000),
      })
    )
    .min(1)
    .max(3),
});

/** Saves HR's edits to the questions before the candidate starts. */
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const { questions } = editSchema.parse(await req.json());

    const interview = await loadScoped(params.id, ctx.orgId);
    if (!interview) return notFound("Interview");
    if (interview.round.type !== "WRITTEN" || interview.status !== "SCHEDULED") {
      return NextResponse.json(
        { error: "Questions can only be edited before the candidate starts the round." },
        { status: 409 }
      );
    }

    await prisma.writtenSubmission.upsert({
      where: { interviewId: interview.id },
      create: {
        interviewId: interview.id,
        questions: questions as unknown as Prisma.InputJsonValue,
        questionsGeneratedAt: new Date(),
        questionsEditedAt: new Date(),
      },
      update: {
        questions: questions as WrittenQuestion[] as unknown as Prisma.InputJsonValue,
        questionsEditedAt: new Date(),
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, "Failed to save the questions");
  }
}
