import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { recordCredits } from "@/lib/credits";
import { modelFor } from "@/lib/ai/client";
import { evaluateWritten, generateWrittenQuestions } from "@/lib/ai/written";
import { WRITTEN_ROUND_CREDITS } from "@/types/interview";
import type {
  ParsedResume,
  WrittenAnswer,
  WrittenQuestion,
  WrittenTelemetry,
} from "@/types/interview";

/**
 * The most recent completed AI voice interview for the same candidate on the
 * same job. Written questions build on it, and the AI-usage check compares the
 * candidate's written voice against their spoken one.
 */
export async function findPriorInterview(applicantId: string, jobId: string) {
  return prisma.interview.findFirst({
    where: {
      applicantId,
      jobId,
      status: "COMPLETED",
      round: { type: "AI_INTERVIEW" },
    },
    include: {
      messages: { orderBy: { sequence: "asc" } },
      evaluation: { select: { summary: true, areasForGrowth: true } },
    },
    orderBy: { endedAt: "desc" },
  });
}

/**
 * Generates this candidate's questions unless they already exist.
 *
 * Safe under concurrent calls (HR clicking "generate" while the candidate opens
 * the round): only the first writer's questions are kept.
 */
export async function ensureWrittenQuestions(
  interviewId: string,
  opts: { regenerate?: boolean } = {}
): Promise<WrittenQuestion[]> {
  const interview = await prisma.interview.findUniqueOrThrow({
    where: { id: interviewId },
    include: { job: true, round: true, applicant: true, written: true },
  });

  if (interview.round.type !== "WRITTEN") {
    throw new Error("This interview is not a written round.");
  }

  const written =
    interview.written ?? (await prisma.writtenSubmission.create({ data: { interviewId } }));

  if (written.questions && !opts.regenerate) {
    return written.questions as unknown as WrittenQuestion[];
  }

  const prior = await findPriorInterview(interview.applicantId, interview.jobId);

  const questions = await generateWrittenQuestions({
    jobTitle: interview.job.title,
    jobLevel: interview.job.level,
    minExperience: interview.job.minExperience,
    maxExperience: interview.job.maxExperience,
    jobDescription: interview.job.description,
    mustHaveSkills:
      interview.round.mustHaveSkills.length > 0
        ? interview.round.mustHaveSkills
        : interview.job.requiredSkills,
    goodToHaveSkills: interview.round.goodToHaveSkills,
    questionGuidance: interview.round.questionGuidance,
    questionCount: interview.round.questionCount,
    durationMinutes: interview.round.durationMinutes,
    candidateName: interview.applicant.name,
    resume: (interview.applicant.parsedResume as ParsedResume | null) ?? null,
    priorRoundSummary: prior?.evaluation
      ? `${prior.evaluation.summary}\nWeak areas: ${prior.evaluation.areasForGrowth.join("; ")}`
      : null,
  });

  const json = questions as unknown as Prisma.InputJsonValue;

  if (opts.regenerate) {
    await prisma.writtenSubmission.update({
      where: { interviewId },
      data: { questions: json, questionsGeneratedAt: new Date(), questionsEditedAt: null },
    });
    return questions;
  }

  // First writer wins; a concurrent caller re-reads what was stored.
  await prisma.writtenSubmission.updateMany({
    where: { interviewId, questions: { equals: Prisma.DbNull } },
    data: { questions: json, questionsGeneratedAt: new Date() },
  });

  const stored = await prisma.writtenSubmission.findUniqueOrThrow({ where: { interviewId } });
  return stored.questions as unknown as WrittenQuestion[];
}

/** Strips the evaluator-only field before questions go to the candidate. */
export function candidateView(questions: WrittenQuestion[]) {
  return questions.map(({ evaluationFocus: _hidden, ...q }) => q);
}

/**
 * Closes a written round: marks it complete, debits credits, and writes the
 * evaluation. Idempotent — the status guard means a retry never double-charges.
 */
export async function finaliseWritten(interviewId: string): Promise<void> {
  const interview = await prisma.interview.findUniqueOrThrow({
    where: { id: interviewId },
    include: {
      job: true,
      round: true,
      applicant: true,
      written: true,
      proctorEvents: true,
      evaluation: { select: { id: true } },
    },
  });

  if (interview.status === "IN_PROGRESS") {
    const now = new Date();
    const durationSeconds = interview.startedAt
      ? Math.max(0, Math.floor((now.getTime() - interview.startedAt.getTime()) / 1000))
      : 0;

    await prisma.$transaction(async (tx) => {
      await tx.interview.update({
        where: { id: interviewId },
        data: {
          status: "COMPLETED",
          endedAt: now,
          durationSeconds,
          creditsUsed: WRITTEN_ROUND_CREDITS,
        },
      });
      await tx.writtenSubmission.update({
        where: { interviewId },
        data: { submittedAt: now },
      });
      await recordCredits({
        orgId: interview.orgId,
        delta: -WRITTEN_ROUND_CREDITS,
        reason: "INTERVIEW_USAGE",
        interviewId,
        note: `${interview.round.name} · written case study`,
        tx,
      });
    });
  }

  if (interview.evaluation) return;

  const fresh = await prisma.interview.findUniqueOrThrow({
    where: { id: interviewId },
    select: { startedAt: true, endedAt: true, written: true },
  });

  const questions = (fresh.written?.questions ?? []) as unknown as WrittenQuestion[];
  const answers = (fresh.written?.answers ?? []) as unknown as WrittenAnswer[];
  const telemetry = (fresh.written?.telemetry ?? {}) as unknown as Record<string, WrittenTelemetry>;

  const mustHaveSkills =
    interview.round.mustHaveSkills.length > 0
      ? interview.round.mustHaveSkills
      : interview.job.requiredSkills;

  const answered = answers.some((a) => (a.text?.trim().length ?? 0) > 0 || (a.fileText?.trim().length ?? 0) > 0);

  if (!answered) {
    await prisma.interviewEvaluation.create({
      data: {
        interviewId,
        overallScore: 0,
        contentScore: 0,
        communicationScore: 0,
        skillScores: [
          ...mustHaveSkills.map((skill) => ({ skill, kind: "MUST", score: 0, notes: "No answer was submitted." })),
          ...interview.round.goodToHaveSkills.map((skill) => ({ skill, kind: "GOOD", score: 0, notes: "No answer was submitted." })),
        ],
        questionAnalysis: questions.map((q) => ({
          question: q.title,
          response: "",
          verdict: "NOT_ANSWERED",
          notes: "No answer was submitted.",
          score: 0,
        })),
        strengths: [],
        areasForGrowth: ["No answers were submitted, so nothing could be assessed."],
        summary: "The candidate submitted the written round without answering any question.",
        recommendation: "NO_HIRE",
        cheatingDetected: false,
        proctoringSummary: `${interview.proctorEvents.length} browser monitoring event(s) recorded.`,
        aiUsageSignals: [],
        suggestedCrossQuestions: [],
        model: modelFor("smart"),
      },
    });
    return;
  }

  const prior = await findPriorInterview(interview.applicantId, interview.jobId);
  const transcript = prior
    ? prior.messages
        .filter((m) => m.role !== "SYSTEM")
        .map((m) => `${m.role === "CANDIDATE" ? "Candidate" : "Interviewer"}: ${m.content}`)
        .join("\n")
    : null;

  const result = await evaluateWritten({
    jobTitle: interview.job.title,
    jobLevel: interview.job.level,
    minExperience: interview.job.minExperience,
    maxExperience: interview.job.maxExperience,
    jobDescription: interview.job.description,
    mustHaveSkills,
    goodToHaveSkills: interview.round.goodToHaveSkills,
    questionGuidance: interview.round.questionGuidance,
    durationMinutes: interview.round.durationMinutes,
    candidateName: interview.applicant.name,
    resume: (interview.applicant.parsedResume as ParsedResume | null) ?? null,
    questions,
    answers,
    telemetry,
    proctorEvents: interview.proctorEvents.map((e) => ({ type: e.type, detail: e.detail })),
    startedAt: fresh.startedAt,
    submittedAt: fresh.endedAt ?? new Date(),
    interviewTranscript: transcript,
    interviewSummary: prior?.evaluation?.summary ?? null,
  });

  await prisma.interviewEvaluation.create({
    data: {
      interviewId,
      overallScore: result.overallScore,
      contentScore: result.contentScore,
      communicationScore: result.communicationScore,
      skillScores: result.skillScores as unknown as Prisma.InputJsonValue,
      questionAnalysis: result.questionAnalysis as unknown as Prisma.InputJsonValue,
      strengths: result.strengths,
      areasForGrowth: result.areasForGrowth,
      summary: result.summary,
      recommendation: result.recommendation,
      cheatingDetected: result.cheatingDetected,
      proctoringSummary: result.proctoringSummary,
      aiUsageLikelihood: result.aiUsageLikelihood,
      aiUsageAnalysis: result.aiUsageAnalysis,
      aiUsageSignals: result.aiUsageSignals,
      consistencyNotes: result.consistencyNotes,
      suggestedCrossQuestions: result.suggestedCrossQuestions,
      model: modelFor("smart"),
    },
  });
}
