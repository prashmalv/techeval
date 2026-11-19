import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { checkCredits, creditsForRound } from "@/lib/credits";
import { sendInterviewInvite } from "@/lib/email/interview";
import {
  generateToken,
  interviewJoinUrl,
  DEFAULT_INTERVIEW_VALIDITY_HOURS,
} from "@/lib/tokens";
import { apiError, notFound, paginationSchema } from "@/lib/api";

// Sending waits out email throttling, so a batch can take a while.
export const maxDuration = 300;

const scheduleSchema = z.object({
  roundId: z.string().min(1, "Pick a round"),
  applicantIds: z.array(z.string().min(1)).min(1, "Pick at least one applicant").max(50),
  scheduledAt: z.coerce.date(),
  /** Hours the join link stays valid after the scheduled slot. */
  validityHours: z.coerce.number().int().min(1).max(720).default(DEFAULT_INTERVIEW_VALIDITY_HOURS),
  /** Overrides the interviewer configured on the round. */
  aiInterviewerId: z.string().optional().or(z.literal("")),
  sendInvite: z.boolean().default(true),
  /**
   * Also assign every later round of this job to the same candidates. They get
   * one email and one link, and move to the next round as each one finishes.
   */
  includeLaterRounds: z.boolean().default(false),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireOrg("VIEWER");
    const { searchParams } = new URL(req.url);
    const { page, limit } = paginationSchema.parse({
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });

    const q = searchParams.get("q")?.trim();
    const status = searchParams.get("status");
    const jobId = searchParams.get("jobId");

    const where = {
      orgId: ctx.orgId,
      ...(status ? { status: status as never } : {}),
      ...(jobId ? { jobId } : {}),
      ...(q
        ? {
            applicant: {
              OR: [
                { name: { contains: q, mode: "insensitive" as const } },
                { email: { contains: q, mode: "insensitive" as const } },
              ],
            },
          }
        : {}),
    };

    const [interviews, total] = await Promise.all([
      prisma.interview.findMany({
        where,
        include: {
          applicant: { select: { id: true, name: true, email: true } },
          job: { select: { id: true, title: true } },
          round: { select: { id: true, name: true, durationMinutes: true } },
          evaluation: {
            select: { overallScore: true, recommendation: true, cheatingDetected: true },
          },
          inviteLogs: {
            orderBy: { sentAt: "desc" },
            take: 5,
            select: {
              id: true,
              channel: true,
              toAddress: true,
              status: true,
              error: true,
              sentAt: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.interview.count({ where }),
    ]);

    return NextResponse.json({ interviews, total, page, limit });
  } catch (err) {
    return apiError(err, "Failed to load interviews");
  }
}

/**
 * Schedules interviews for one or more applicants on a round.
 *
 * Each interview gets its own single-use join link with an expiry. Credits are
 * checked up front for the whole batch so a recruiter is not left with half the
 * batch scheduled and the rest silently dropped; the actual debit happens when
 * the interview runs.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const data = scheduleSchema.parse(await req.json());

    const round = await prisma.interviewRound.findFirst({
      where: { id: data.roundId, job: { orgId: ctx.orgId } },
      include: { job: { select: { id: true, title: true, status: true } } },
    });
    if (!round) return notFound("Round");

    if (round.isArchived) {
      return NextResponse.json(
        { error: "This round is archived. Restore it before scheduling interviews." },
        { status: 400 }
      );
    }

    const isWritten = round.type === "WRITTEN";

    // Written rounds have no interviewer; AI rounds must have one.
    const interviewerId = isWritten ? null : data.aiInterviewerId || round.aiInterviewerId;
    if (!isWritten && !interviewerId) {
      return NextResponse.json(
        {
          error:
            "This round has no AI interviewer assigned. Assign one on the round, or pick one while scheduling.",
        },
        { status: 400 }
      );
    }

    const interviewer = interviewerId
      ? await prisma.aIInterviewer.findFirst({
          where: { id: interviewerId, orgId: ctx.orgId, isActive: true },
        })
      : null;
    if (interviewerId && !interviewer) return notFound("AI interviewer");

    // Applicants must belong to this org AND be on this job.
    const applicantLinks = await prisma.jobApplicant.findMany({
      where: {
        jobId: round.jobId,
        applicantId: { in: data.applicantIds },
        applicant: { orgId: ctx.orgId },
      },
      include: { applicant: true },
    });

    if (applicantLinks.length === 0) {
      return NextResponse.json(
        { error: "None of the selected applicants are on this job." },
        { status: 400 }
      );
    }

    const laterRounds = data.includeLaterRounds
      ? await prisma.interviewRound.findMany({
          where: { jobId: round.jobId, isArchived: false, sequence: { gt: round.sequence } },
          orderBy: { sequence: "asc" },
        })
      : [];

    const missingInterviewer = laterRounds.find((r) => r.type === "AI_INTERVIEW" && !r.aiInterviewerId);
    if (missingInterviewer) {
      return NextResponse.json(
        { error: `"${missingInterviewer.name}" has no AI interviewer assigned. Assign one on that round first.` },
        { status: 400 }
      );
    }

    const credits = await checkCredits(
      ctx.orgId,
      round.durationMinutes,
      round.type,
      applicantLinks.length
    );
    const laterCredits = laterRounds.reduce(
      (sum, r) => sum + creditsForRound(r.durationMinutes, r.type) * applicantLinks.length,
      0
    );
    const totalRequired = Math.round((credits.required + laterCredits) * 100) / 100;

    if (!credits.unlimited && credits.balance < totalRequired) {
      return NextResponse.json(
        {
          error: `Not enough credits. Scheduling ${applicantLinks.length} ${isWritten ? "written round(s)" : `interview(s) of ${round.durationMinutes} min`} needs ${totalRequired} credits, but only ${credits.balance} are available.`,
          creditsRequired: totalRequired,
          creditsAvailable: credits.balance,
        },
        { status: 402 }
      );
    }

    const expiresAt = new Date(
      data.scheduledAt.getTime() + data.validityHours * 60 * 60 * 1000
    );

    const scheduled: {
      id: string;
      applicantName: string;
      applicantEmail: string;
      joinUrl: string;
      inviteSent: boolean;
      inviteError?: string;
    }[] = [];

    for (const link of applicantLinks) {
      const accessToken = generateToken();

      const interview = await prisma.interview.create({
        data: {
          orgId: ctx.orgId,
          jobId: round.jobId,
          roundId: round.id,
          applicantId: link.applicantId,
          aiInterviewerId: interviewer?.id ?? null,
          accessToken,
          scheduledAt: data.scheduledAt,
          expiresAt,
          status: "SCHEDULED",
          // Questions are generated later — on HR review or when the candidate opens it.
          ...(isWritten ? { written: { create: {} } } : {}),
        },
      });

      // Later rounds share the slot and expiry; the candidate reaches them from
      // the first round's completion screen (or their dashboard).
      for (const later of laterRounds) {
        const alreadyOpen = await prisma.interview.findFirst({
          where: {
            roundId: later.id,
            applicantId: link.applicantId,
            status: { in: ["SCHEDULED", "IN_PROGRESS"] },
          },
          select: { id: true },
        });
        if (alreadyOpen) continue;

        await prisma.interview.create({
          data: {
            orgId: ctx.orgId,
            jobId: round.jobId,
            roundId: later.id,
            applicantId: link.applicantId,
            aiInterviewerId: later.type === "WRITTEN" ? null : later.aiInterviewerId,
            accessToken: generateToken(),
            scheduledAt: data.scheduledAt,
            expiresAt,
            status: "SCHEDULED",
            ...(later.type === "WRITTEN" ? { written: { create: {} } } : {}),
          },
        });
      }

      const joinUrl = interviewJoinUrl(accessToken, round.type);
      let inviteSent = false;
      let inviteError: string | undefined;

      if (data.sendInvite) {
        const result = await sendInterviewInvite({
          to: link.applicant.email,
          candidateName: link.applicant.name,
          orgName: ctx.orgName,
          jobTitle: round.job.title,
          roundName: round.name,
          durationMinutes: round.durationMinutes,
          roundType: round.type,
          questionCount: round.questionCount,
          scheduledAt: data.scheduledAt,
          expiresAt,
          joinUrl,
          laterRounds: laterRounds.map((r) => ({
            name: r.name,
            type: r.type,
            durationMinutes: r.durationMinutes,
            questionCount: r.questionCount,
          })),
        });

        inviteSent = result.ok;
        inviteError = result.error;

        await prisma.inviteLog.create({
          data: {
            interviewId: interview.id,
            channel: "EMAIL",
            toAddress: link.applicant.email,
            subject: result.subject,
            status: result.ok ? "SENT" : "FAILED",
            error: result.error ?? null,
          },
        });
      }

      scheduled.push({
        id: interview.id,
        applicantName: link.applicant.name,
        applicantEmail: link.applicant.email,
        joinUrl,
        inviteSent,
        inviteError,
      });
    }

    const notOnJob = data.applicantIds.filter(
      (id) => !applicantLinks.some((l) => l.applicantId === id)
    );

    return NextResponse.json(
      { scheduled, skipped: notOnJob, creditsReserved: totalRequired },
      { status: 201 }
    );
  } catch (err) {
    return apiError(err, "Failed to schedule interviews");
  }
}
