import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { apiError, cleanTags, notFound } from "@/lib/api";

const patchSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  durationMinutes: z.coerce.number().int().min(5).max(120).optional(),
  questionCount: z.coerce.number().int().min(1).max(3).optional(),
  mustHaveSkills: z.array(z.string()).optional(),
  goodToHaveSkills: z.array(z.string()).optional(),
  questionGuidance: z.string().max(4000).nullable().optional(),
  aiInterviewerId: z.string().nullable().optional(),
  isArchived: z.boolean().optional(),
});

/** Loads a round only if it belongs to a job in the caller's org. */
async function findScopedRound(roundId: string, orgId: string) {
  return prisma.interviewRound.findFirst({
    where: { id: roundId, job: { orgId } },
    select: { id: true },
  });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const data = patchSchema.parse(await req.json());

    if (!(await findScopedRound(params.id, ctx.orgId))) return notFound("Round");

    if (data.aiInterviewerId) {
      const interviewer = await prisma.aIInterviewer.findFirst({
        where: { id: data.aiInterviewerId, orgId: ctx.orgId },
        select: { id: true },
      });
      if (!interviewer) return notFound("AI interviewer");
    }

    const round = await prisma.interviewRound.update({
      where: { id: params.id },
      data: {
        ...data,
        name: data.name?.trim(),
        mustHaveSkills: data.mustHaveSkills ? cleanTags(data.mustHaveSkills) : undefined,
        goodToHaveSkills: data.goodToHaveSkills ? cleanTags(data.goodToHaveSkills) : undefined,
      },
    });

    return NextResponse.json({ round });
  } catch (err) {
    return apiError(err, "Failed to update round");
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("RECRUITER");

    const round = await prisma.interviewRound.findFirst({
      where: { id: params.id, job: { orgId: ctx.orgId } },
      include: { _count: { select: { interviews: true } } },
    });
    if (!round) return notFound("Round");

    // Rounds with interviews are archived, not deleted, so past reports keep
    // their round name and rubric.
    if (round._count.interviews > 0) {
      const archived = await prisma.interviewRound.update({
        where: { id: params.id },
        data: { isArchived: true },
      });
      return NextResponse.json({
        round: archived,
        archivedInsteadOfDeleted: true,
        message: `This round has ${round._count.interviews} interview(s) on record, so it was archived rather than deleted.`,
      });
    }

    await prisma.interviewRound.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, "Failed to delete round");
  }
}
