import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { sendInterviewInvite } from "@/lib/email/interview";
import { generateToken, interviewJoinUrl } from "@/lib/tokens";
import { apiError, notFound } from "@/lib/api";

// Sending waits out email throttling, so a batch can take a while.
export const maxDuration = 300;

const schema = z.object({
  /** Push the expiry out and mint a fresh token — used when a link has lapsed. */
  extendHours: z.coerce.number().int().min(1).max(720).optional(),
});

/**
 * Re-sends a candidate's interview invite.
 *
 * When `extendHours` is given, a new token is minted and the old link stops
 * working — an expired link that got forwarded should not come back to life.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const body = await req.json().catch(() => ({}));
    const { extendHours } = schema.parse(body);

    const interview = await prisma.interview.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      include: {
        applicant: true,
        job: { select: { title: true } },
        round: { select: { name: true, durationMinutes: true, type: true, questionCount: true } },
      },
    });
    if (!interview) return notFound("Interview");

    if (interview.status === "COMPLETED" || interview.status === "IN_PROGRESS") {
      return NextResponse.json(
        { error: `Cannot resend an invite for an interview that is ${interview.status.toLowerCase().replace("_", " ")}.` },
        { status: 409 }
      );
    }
    if (interview.status === "CANCELLED") {
      return NextResponse.json(
        { error: "This interview was cancelled. Schedule a new one instead." },
        { status: 409 }
      );
    }

    let accessToken = interview.accessToken;
    let expiresAt = interview.expiresAt;

    if (extendHours) {
      accessToken = generateToken();
      expiresAt = new Date(Date.now() + extendHours * 60 * 60 * 1000);
      await prisma.interview.update({
        where: { id: interview.id },
        data: { accessToken, expiresAt, status: "SCHEDULED" },
      });
    } else if (expiresAt < new Date()) {
      return NextResponse.json(
        {
          error:
            "This invite link has already expired. Resend with an extended validity to issue a fresh link.",
          expired: true,
        },
        { status: 400 }
      );
    }

    const joinUrl = interviewJoinUrl(accessToken, interview.round.type);

    const result = await sendInterviewInvite({
      to: interview.applicant.email,
      candidateName: interview.applicant.name,
      orgName: ctx.orgName,
      jobTitle: interview.job.title,
      roundName: interview.round.name,
      durationMinutes: interview.round.durationMinutes,
      roundType: interview.round.type,
      questionCount: interview.round.questionCount,
      scheduledAt: interview.scheduledAt,
      expiresAt,
      joinUrl,
    });

    await prisma.inviteLog.create({
      data: {
        interviewId: interview.id,
        channel: "EMAIL",
        toAddress: interview.applicant.email,
        subject: result.subject,
        status: result.ok ? "SENT" : "FAILED",
        error: result.error ?? null,
      },
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: `Could not send the invite: ${result.error}` },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true, joinUrl, expiresAt });
  } catch (err) {
    return apiError(err, "Failed to resend invite");
  }
}
