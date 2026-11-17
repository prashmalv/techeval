import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { apiError, cleanTags, notFound } from "@/lib/api";

const roundSchema = z.object({
  name: z.string().min(2, "Round name is required").max(80),
  type: z.enum(["AI_INTERVIEW", "WRITTEN"]).default("AI_INTERVIEW"),
  questionCount: z.coerce.number().int().min(1).max(3).default(3),
  durationMinutes: z.coerce.number().int().min(5).max(120),
  mustHaveSkills: z.array(z.string()).min(1, "Add at least one must-have skill"),
  goodToHaveSkills: z.array(z.string()).default([]),
  questionGuidance: z.string().max(4000).optional().or(z.literal("")),
  aiInterviewerId: z.string().optional().or(z.literal("")),
});

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("VIEWER");

    const job = await prisma.job.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      select: { id: true },
    });
    if (!job) return notFound("Job");

    const rounds = await prisma.interviewRound.findMany({
      where: { jobId: params.id },
      include: {
        aiInterviewer: { select: { id: true, name: true, headline: true } },
        _count: { select: { interviews: true } },
      },
      orderBy: [{ isArchived: "asc" }, { sequence: "asc" }],
    });

    return NextResponse.json({ rounds });
  } catch (err) {
    return apiError(err, "Failed to load rounds");
  }
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const data = roundSchema.parse(await req.json());

    const job = await prisma.job.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      select: { id: true },
    });
    if (!job) return notFound("Job");

    // An interviewer from another org must never be attachable to this round.
    if (data.aiInterviewerId) {
      const interviewer = await prisma.aIInterviewer.findFirst({
        where: { id: data.aiInterviewerId, orgId: ctx.orgId },
        select: { id: true },
      });
      if (!interviewer) return notFound("AI interviewer");
    }

    const last = await prisma.interviewRound.findFirst({
      where: { jobId: params.id },
      orderBy: { sequence: "desc" },
      select: { sequence: true },
    });

    const round = await prisma.interviewRound.create({
      data: {
        jobId: params.id,
        name: data.name.trim(),
        type: data.type,
        questionCount: data.questionCount,
        sequence: (last?.sequence ?? 0) + 1,
        durationMinutes: data.durationMinutes,
        mustHaveSkills: cleanTags(data.mustHaveSkills),
        goodToHaveSkills: cleanTags(data.goodToHaveSkills),
        questionGuidance: data.questionGuidance || null,
        // Written rounds have no interviewer; a stray id from the form is dropped.
        aiInterviewerId: data.type === "WRITTEN" ? null : data.aiInterviewerId || null,
      },
    });

    return NextResponse.json({ round }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to create round");
  }
}
