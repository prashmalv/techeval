import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { apiError, notFound } from "@/lib/api";

const schema = z.object({
  hrDecision: z.enum(["PENDING", "ADVANCE", "HOLD", "REJECT"]),
  hrNotes: z.string().max(4000).optional().or(z.literal("")),
});

/** HR's decision on a candidate for a job, after reviewing every round. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const data = schema.parse(await req.json());

    const link = await prisma.jobApplicant.findFirst({
      where: { id: params.id, job: { orgId: ctx.orgId } },
      select: { id: true },
    });
    if (!link) return notFound("Candidate");

    const updated = await prisma.jobApplicant.update({
      where: { id: link.id },
      data: {
        hrDecision: data.hrDecision,
        hrNotes: data.hrNotes || null,
        decidedAt: data.hrDecision === "PENDING" ? null : new Date(),
        decidedByName: data.hrDecision === "PENDING" ? null : ctx.userName,
      },
    });

    return NextResponse.json({ candidate: updated });
  } catch (err) {
    return apiError(err, "Failed to save the decision");
  }
}
