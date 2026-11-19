import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { apiError, notFound } from "@/lib/api";
import { finaliseInterview } from "@/lib/live/finalise";
import { finaliseWritten } from "@/lib/written/service";

export const maxDuration = 300;

/**
 * Re-runs report generation for a completed round that has no report, e.g.
 * after a model error. Billing already happened, and both finalisers skip it
 * once the round is COMPLETED, so this never charges twice.
 */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const interview = await prisma.interview.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      include: { round: { select: { type: true } }, evaluation: { select: { id: true } } },
    });
    if (!interview) return notFound("Interview");

    if (interview.status !== "COMPLETED" || interview.evaluation) {
      return NextResponse.json(
        { error: "Only a completed round without a report can be re-evaluated." },
        { status: 409 }
      );
    }

    if (interview.round.type === "WRITTEN") {
      await finaliseWritten(interview.id);
    } else {
      await finaliseInterview({
        interviewId: interview.id,
        durationSeconds: interview.durationSeconds ?? 0,
        reason: "COMPLETED",
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, "Report generation failed");
  }
}
