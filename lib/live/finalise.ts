import prisma from "@/lib/prisma";
import { recordCredits } from "@/lib/credits";
import { evaluateInterview } from "@/lib/ai/evaluation";
import { modelFor } from "@/lib/ai/client";
import { creditsForDuration } from "@/types/interview";
import type { Prisma } from "@prisma/client";

/**
 * Closes out a finished interview: stamps the duration, debits credits, and
 * writes the evaluation report.
 *
 * Safe to call more than once — the status guard means a retry after a failed
 * evaluation will not double-charge.
 */
export async function finaliseInterview(opts: {
  interviewId: string;
  durationSeconds: number;
  reason: "COMPLETED" | "CANDIDATE_LEFT" | "TIMED_OUT";
}): Promise<void> {
  const { interviewId, durationSeconds, reason } = opts;

  const interview = await prisma.interview.findUnique({
    where: { id: interviewId },
    include: {
      job: true,
      round: true,
      applicant: { select: { name: true } },
      messages: { orderBy: { sequence: "asc" } },
      proctorEvents: true,
      evaluation: { select: { id: true } },
    },
  });

  if (!interview) throw new Error(`Interview ${interviewId} not found`);

  // Bill and close exactly once. A second caller finds the status already moved
  // on and skips straight to the evaluation check below.
  if (interview.status === "IN_PROGRESS") {
    // The round length is the ceiling: an overrun caused by a stalled tab is our
    // problem, not something to bill the customer for.
    const billableSeconds = Math.min(durationSeconds, interview.round.durationMinutes * 60);
    const credits = creditsForDuration(billableSeconds);

    await prisma.$transaction(async (tx) => {
      await tx.interview.update({
        where: { id: interviewId },
        data: {
          status: reason === "CANDIDATE_LEFT" && durationSeconds < 60 ? "NO_SHOW" : "COMPLETED",
          endedAt: new Date(),
          durationSeconds,
          creditsUsed: credits,
        },
      });

      if (credits > 0) {
        await recordCredits({
          orgId: interview.orgId,
          delta: -credits,
          reason: "INTERVIEW_USAGE",
          interviewId,
          note: `${interview.round.name} · ${Math.round(billableSeconds / 60)} min`,
          tx,
        });
      }
    });
  }

  if (interview.evaluation) return;

  const transcript = interview.messages
    .filter((m) => m.role !== "SYSTEM")
    .map((m) => ({ role: m.role as "INTERVIEWER" | "CANDIDATE", content: m.content }));

  const candidateSpoke = transcript.some((t) => t.role === "CANDIDATE");

  // Nothing to evaluate — write a factual stub instead of asking the model to
  // score silence, which would invent a narrative.
  if (!candidateSpoke) {
    await prisma.interviewEvaluation.create({
      data: {
        interviewId,
        overallScore: 0,
        communicationScore: 0,
        skillScores: [
          ...interview.round.mustHaveSkills.map((skill) => ({
            skill,
            kind: "MUST" as const,
            score: 0,
            notes: "The candidate did not answer any questions, so this skill was not assessed.",
          })),
          ...interview.round.goodToHaveSkills.map((skill) => ({
            skill,
            kind: "GOOD" as const,
            score: 0,
            notes: "The candidate did not answer any questions, so this skill was not assessed.",
          })),
        ],
        questionAnalysis: [],
        strengths: [],
        areasForGrowth: ["No responses were recorded, so nothing could be assessed."],
        summary:
          reason === "CANDIDATE_LEFT"
            ? "The candidate joined but left before answering any questions. Nothing could be assessed."
            : "No spoken responses were recorded during this session. This may indicate a microphone problem rather than a lack of engagement — consider rescheduling before drawing any conclusion.",
        recommendation: "BORDERLINE",
        cheatingDetected: false,
        proctoringSummary:
          interview.proctorEvents.length === 0
            ? "No proctoring events were recorded."
            : `${interview.proctorEvents.length} proctoring event(s) were recorded, but with no transcript they cannot be interpreted.`,
        model: modelFor("smart"),
      },
    });
    return;
  }

  const evaluation = await evaluateInterview({
    candidateName: interview.applicant.name,
    jobTitle: interview.job.title,
    jobLevel: interview.job.level,
    minExperience: interview.job.minExperience,
    maxExperience: interview.job.maxExperience,
    jobDescription: interview.job.description,
    roundName: interview.round.name,
    durationMinutes: interview.round.durationMinutes,
    mustHaveSkills:
      interview.round.mustHaveSkills.length > 0
        ? interview.round.mustHaveSkills
        : interview.job.requiredSkills,
    goodToHaveSkills: interview.round.goodToHaveSkills,
    actualSeconds: durationSeconds,
    transcript,
    proctorEvents: interview.proctorEvents.map((e) => ({
      type: e.type,
      detail: e.detail,
      severity: e.severity,
    })),
  });

  await prisma.interviewEvaluation.create({
    data: {
      interviewId,
      overallScore: evaluation.overallScore,
      communicationScore: evaluation.communicationScore,
      // Prisma's Json input type does not accept interface-typed arrays.
      skillScores: evaluation.skillScores as unknown as Prisma.InputJsonValue,
      questionAnalysis: evaluation.questionAnalysis as unknown as Prisma.InputJsonValue,
      strengths: evaluation.strengths,
      areasForGrowth: evaluation.areasForGrowth,
      summary: evaluation.summary,
      recommendation: evaluation.recommendation,
      cheatingDetected: evaluation.cheatingDetected,
      proctoringSummary: evaluation.proctoringSummary,
      model: modelFor("smart"),
    },
  });
}
