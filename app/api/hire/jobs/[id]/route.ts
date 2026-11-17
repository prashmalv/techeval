import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { apiError, cleanTags, notFound } from "@/lib/api";
import { sanitizeRichText } from "@/lib/sanitize";

const patchSchema = z.object({
  title: z.string().min(2).max(100).optional(),
  industry: z.string().max(80).nullable().optional(),
  level: z.enum(["INTERN", "JUNIOR", "MID", "SENIOR", "LEAD", "PRINCIPAL", "EXECUTIVE"]).optional(),
  type: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP"]).optional(),
  minExperience: z.coerce.number().min(0).max(50).optional(),
  maxExperience: z.coerce.number().min(0).max(50).optional(),
  requiredSkills: z.array(z.string()).optional(),
  description: z.string().min(20).max(10000).optional(),
  openings: z.coerce.number().int().min(1).max(999).optional(),
  status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "CLOSED"]).optional(),
});

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("VIEWER");

    const job = await prisma.job.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      include: {
        createdBy: { select: { name: true } },
        rounds: {
          where: { isArchived: false },
          orderBy: { sequence: "asc" },
          include: {
            aiInterviewer: { select: { id: true, name: true, headline: true } },
            _count: { select: { interviews: true } },
          },
        },
        _count: { select: { applicants: true, interviews: true } },
      },
    });

    if (!job) return notFound("Job");
    return NextResponse.json({ job });
  } catch (err) {
    return apiError(err, "Failed to load job");
  }
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const data = patchSchema.parse(await req.json());

    const existing = await prisma.job.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      select: { id: true, minExperience: true, maxExperience: true },
    });
    if (!existing) return notFound("Job");

    const min = data.minExperience ?? existing.minExperience;
    const max = data.maxExperience ?? existing.maxExperience;
    if (max < min) {
      return NextResponse.json(
        { error: "Max experience cannot be less than min experience." },
        { status: 400 }
      );
    }

    const job = await prisma.job.update({
      where: { id: params.id },
      data: {
        ...data,
        title: data.title?.trim(),
        requiredSkills: data.requiredSkills ? cleanTags(data.requiredSkills) : undefined,
        description: data.description ? sanitizeRichText(data.description) : undefined,
      },
    });

    return NextResponse.json({ job });
  } catch (err) {
    return apiError(err, "Failed to update job");
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("ADMIN");

    const job = await prisma.job.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      include: { _count: { select: { interviews: true } } },
    });
    if (!job) return notFound("Job");

    // Interviews carry evaluation reports and recordings — close the job instead
    // of destroying hiring history.
    if (job._count.interviews > 0) {
      const closed = await prisma.job.update({
        where: { id: params.id },
        data: { status: "CLOSED" },
      });
      return NextResponse.json({
        job: closed,
        closedInsteadOfDeleted: true,
        message: `This job has ${job._count.interviews} interview(s) on record, so it was closed rather than deleted.`,
      });
    }

    await prisma.job.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, "Failed to delete job");
  }
}
