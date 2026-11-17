import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { interviewJoinUrl } from "@/lib/tokens";
import { apiError, notFound } from "@/lib/api";

const patchSchema = z.object({
  status: z.enum(["CANCELLED", "SCHEDULED", "NO_SHOW"]).optional(),
  scheduledAt: z.coerce.date().optional(),
  expiresAt: z.coerce.date().optional(),
});

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("VIEWER");

    const interview = await prisma.interview.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      include: {
        applicant: true,
        job: { select: { id: true, title: true, requiredSkills: true } },
        round: true,
        aiInterviewer: { select: { id: true, name: true, headline: true, style: true } },
        evaluation: true,
        messages: { orderBy: { sequence: "asc" } },
        proctorEvents: { orderBy: { occurredAt: "asc" } },
        inviteLogs: { orderBy: { sentAt: "desc" } },
      },
    });

    if (!interview) return notFound("Interview");

    return NextResponse.json({
      interview,
      joinUrl: interviewJoinUrl(interview.accessToken, interview.round.type),
    });
  } catch (err) {
    return apiError(err, "Failed to load interview");
  }
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const data = patchSchema.parse(await req.json());

    const existing = await prisma.interview.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      select: { id: true, status: true },
    });
    if (!existing) return notFound("Interview");

    // A finished interview owns a report and a recording — reopening it would
    // orphan both.
    if (existing.status === "COMPLETED") {
      return NextResponse.json(
        { error: "This interview is already completed and can no longer be changed." },
        { status: 409 }
      );
    }
    if (existing.status === "IN_PROGRESS") {
      return NextResponse.json(
        { error: "This interview is in progress. Wait for it to finish before changing it." },
        { status: 409 }
      );
    }

    const interview = await prisma.interview.update({
      where: { id: params.id },
      data,
    });

    return NextResponse.json({ interview });
  } catch (err) {
    return apiError(err, "Failed to update interview");
  }
}
