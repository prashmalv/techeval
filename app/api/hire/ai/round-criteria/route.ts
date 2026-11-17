import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { suggestRoundCriteria } from "@/lib/ai/job-description";
import { apiError, notFound } from "@/lib/api";

const schema = z.object({
  jobId: z.string().min(1),
  roundName: z.string().min(2).max(80),
  durationMinutes: z.coerce.number().int().min(5).max(120),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const data = schema.parse(await req.json());

    const job = await prisma.job.findFirst({
      where: { id: data.jobId, orgId: ctx.orgId },
      select: {
        title: true,
        level: true,
        requiredSkills: true,
        description: true,
      },
    });
    if (!job) return notFound("Job");

    const result = await suggestRoundCriteria({
      jobTitle: job.title,
      level: job.level,
      roundName: data.roundName,
      durationMinutes: data.durationMinutes,
      requiredSkills: job.requiredSkills,
      description: job.description,
    });

    return NextResponse.json(result);
  } catch (err) {
    return apiError(err, "Failed to suggest round criteria");
  }
}
