import { randomBytes } from "crypto";
import { generateJson } from "@/lib/ai/client";
import { stripHtml } from "@/lib/sanitize";
import { JOB_LEVEL_CONFIG, PROCTOR_EVENT_CONFIG } from "@/types/interview";
import type {
  HireRecommendation,
  JobLevel,
  ParsedResume,
  ProctorEventType,
  QuestionAnalysis,
  SkillScore,
  WrittenAnswer,
  WrittenQuestion,
  WrittenTelemetry,
} from "@/types/interview";

// ─── Question generation ─────────────────────────────────────────────────────

export interface QuestionGenInput {
  jobTitle: string;
  jobLevel: JobLevel;
  minExperience: number;
  maxExperience: number;
  jobDescription: string;
  mustHaveSkills: string[];
  goodToHaveSkills: string[];
  questionGuidance: string | null;
  questionCount: number;
  durationMinutes: number;
  candidateName: string;
  resume: ParsedResume | null;
  /** From the AI interview round, when it has already run: where to dig deeper. */
  priorRoundSummary: string | null;
}

const QUESTIONS_SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string", description: "Short title, under 10 words." },
          scenario: {
            type: "string",
            description:
              "A concrete business situation with specific numbers and constraints (scale, budget, latency, team, data volume, compliance). 120–220 words, plain text, paragraphs separated by blank lines.",
          },
          tasks: {
            type: "array",
            items: { type: "string" },
            description: "2–4 deliverables the candidate must produce, each one sentence.",
          },
          skill: {
            type: "string",
            description: "The must-have skill this question mainly assesses, copied exactly from the list.",
          },
          evaluationFocus: {
            type: "string",
            description:
              "For the evaluator only: what a strong answer at this seniority must contain, the trade-offs it should weigh, and the generic textbook answer that should NOT score well.",
          },
        },
        required: ["title", "scenario", "tasks", "skill", "evaluationFocus"],
        additionalProperties: false,
      },
    },
  },
  required: ["questions"],
  additionalProperties: false,
};

function resumeBlock(resume: ParsedResume | null): string {
  if (!resume) return "(no resume on file)";
  const projects = (resume.projects ?? [])
    .slice(0, 5)
    .map((p) => `- ${p.name}: ${p.description} [${p.techUsed.join(", ")}]`)
    .join("\n");
  return [
    `Current: ${resume.currentTitle ?? "?"} at ${resume.currentCompany ?? "?"} · ${resume.totalExperienceYears ?? "?"} years`,
    `Skills: ${resume.skills.slice(0, 30).join(", ")}`,
    resume.highlights.length ? `Highlights:\n${resume.highlights.map((h) => `- ${h}`).join("\n")}` : "",
    projects ? `Projects:\n${projects}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Writes case-study questions for one candidate.
 *
 * Questions are anchored in the JD's real problems and the candidate's own
 * claimed experience, so a generic answer (or one pasted from a chatbot) stands
 * out against what the scenario actually asks.
 */
export async function generateWrittenQuestions(input: QuestionGenInput): Promise<WrittenQuestion[]> {
  const level = JOB_LEVEL_CONFIG[input.jobLevel];
  const count = Math.min(3, Math.max(1, input.questionCount));

  const prompt = `Write ${count} case-study question(s) for a written assessment.

ROLE
${input.jobTitle} · ${level.label} (${level.yearsRange}) · ${input.minExperience}–${input.maxExperience} years
${stripHtml(input.jobDescription).slice(0, 4000)}

SKILLS TO ASSESS
Must-have: ${input.mustHaveSkills.join(", ") || "(use the JD)"}
Good-to-have: ${input.goodToHaveSkills.join(", ") || "(none)"}
${input.questionGuidance ? `\nRECRUITER GUIDANCE\n${input.questionGuidance}\n` : ""}
CANDIDATE: ${input.candidateName}
${resumeBlock(input.resume)}
${input.priorRoundSummary ? `\nFROM THE EARLIER AI INTERVIEW\n${input.priorRoundSummary}\n` : ""}
TIME AVAILABLE: ${input.durationMinutes} minutes for all questions together.

---

Rules:
- Each question is a realistic case study this person would face in this job, not a quiz or a definition question.
- Spread the questions across different must-have skills.
- Pitch difficulty at ${level.label}: a ${level.label} should need real judgement and trade-offs, not recall.
- Where the resume shows relevant work, set at least one scenario next to it (same domain or stack) and ask the candidate to draw on what they actually did — e.g. "compare with an approach you used before". This makes a personal, experience-based answer possible and a generic one obvious.
- Include specific numbers and constraints so the answer must commit to concrete choices.
- The questions must be answerable in writing within the time available.
- Never reveal the evaluation focus in the scenario or tasks.`;

  const result = await generateJson<{ questions: Omit<WrittenQuestion, "id">[] }>({
    system:
      "You are a principal engineer and hiring manager who designs written case studies for technical hiring. Your questions are specific, realistic, and impossible to answer well with a generic textbook response.",
    prompt,
    schema: QUESTIONS_SCHEMA,
    tier: "smart",
    maxTokens: 16000,
  });

  return result.questions.slice(0, count).map((q) => ({
    ...q,
    id: randomBytes(6).toString("hex"),
    tasks: q.tasks.filter(Boolean).slice(0, 5),
  }));
}

// ─── Evaluation ──────────────────────────────────────────────────────────────

export interface WrittenEvaluationInput extends Omit<QuestionGenInput, "questionCount" | "priorRoundSummary"> {
  questions: WrittenQuestion[];
  answers: WrittenAnswer[];
  telemetry: Record<string, WrittenTelemetry>;
  proctorEvents: { type: ProctorEventType; detail: string | null }[];
  startedAt: Date | null;
  submittedAt: Date;
  /** Candidate's own words from the AI interview, if that round ran. */
  interviewTranscript: string | null;
  interviewSummary: string | null;
}

export interface WrittenEvaluationResult {
  overallScore: number;
  contentScore: number;
  communicationScore: number;
  skillScores: SkillScore[];
  questionAnalysis: QuestionAnalysis[];
  strengths: string[];
  areasForGrowth: string[];
  summary: string;
  recommendation: HireRecommendation;
  cheatingDetected: boolean;
  proctoringSummary: string;
  aiUsageLikelihood: number;
  aiUsageAnalysis: string;
  aiUsageSignals: string[];
  consistencyNotes: string;
  suggestedCrossQuestions: string[];
}

const EVAL_SCHEMA = {
  type: "object",
  properties: {
    contentScore: {
      type: "number",
      description: "0–100 quality of the answers on their technical merit alone, calibrated to seniority.",
    },
    communicationScore: { type: "number", description: "0–10 clarity and structure of the writing." },
    skillScores: {
      type: "array",
      description: "One entry for EVERY must-have and good-to-have skill, in the order given.",
      items: {
        type: "object",
        properties: {
          skill: { type: "string" },
          kind: { type: "string", enum: ["MUST", "GOOD"] },
          score: { type: "number", description: "0–10; 0 when no answer touched this skill." },
          notes: { type: "string" },
        },
        required: ["skill", "kind", "score", "notes"],
        additionalProperties: false,
      },
    },
    questionAnalysis: {
      type: "array",
      description: "One entry per question, in order.",
      items: {
        type: "object",
        properties: {
          question: { type: "string", description: "The question title." },
          response: { type: "string", description: "The candidate's answer condensed to 2–3 sentences." },
          verdict: { type: "string", enum: ["STRONG", "ADEQUATE", "WEAK", "NOT_ANSWERED"] },
          score: { type: "number", description: "0–10 for this answer's technical merit." },
          notes: { type: "string", description: "What was right, what was missing, against the evaluation focus." },
          aiUsageNotes: {
            type: "string",
            description: "Specific authenticity observations for this answer, quoting short phrases where useful.",
          },
        },
        required: ["question", "response", "verdict", "score", "notes", "aiUsageNotes"],
        additionalProperties: false,
      },
    },
    strengths: { type: "array", items: { type: "string" } },
    areasForGrowth: { type: "array", items: { type: "string" } },
    summary: {
      type: "string",
      description: "4–6 sentences for HR: technical quality, authenticity verdict, and what the senior interviewer should verify.",
    },
    recommendation: {
      type: "string",
      enum: ["STRONG_HIRE", "HIRE", "BORDERLINE", "NO_HIRE", "STRONG_NO_HIRE"],
      description: "Recommendation for progressing to the senior round, taking authenticity into account.",
    },
    aiUsageLikelihood: {
      type: "number",
      description: "0–100 probability that the substance of the answers was produced with an AI assistant.",
    },
    aiUsageAnalysis: {
      type: "string",
      description: "Explain the likelihood: which signals point each way and how much weight each carries.",
    },
    aiUsageSignals: {
      type: "array",
      items: { type: "string" },
      description: "Short, specific evidence bullets (both for and against AI use).",
    },
    consistencyNotes: {
      type: "string",
      description:
        "How the written answers compare with the candidate's spoken interview and resume: depth, vocabulary, claims. Say plainly if no interview transcript was available.",
    },
    suggestedCrossQuestions: {
      type: "array",
      items: { type: "string" },
      description: "3–6 pointed questions the senior interviewer can ask live to confirm the candidate really owns these answers.",
    },
    proctoringSummary: { type: "string", description: "What the browser monitoring recorded and what it implies." },
  },
  required: [
    "contentScore",
    "communicationScore",
    "skillScores",
    "questionAnalysis",
    "strengths",
    "areasForGrowth",
    "summary",
    "recommendation",
    "aiUsageLikelihood",
    "aiUsageAnalysis",
    "aiUsageSignals",
    "consistencyNotes",
    "suggestedCrossQuestions",
    "proctoringSummary",
  ],
  additionalProperties: false,
};

/**
 * Hard facts about how each answer was produced, computed in code so they reach
 * the report even if the model glosses over them.
 */
export function behaviourFacts(
  questions: WrittenQuestion[],
  answers: WrittenAnswer[],
  telemetry: Record<string, WrittenTelemetry>
): string[] {
  const facts: string[] = [];

  questions.forEach((q, idx) => {
    const a = answers.find((x) => x.questionId === q.id);
    const t = telemetry[q.id];
    const label = `Q${idx + 1}`;
    const textLen = a?.text?.trim().length ?? 0;

    if (t && textLen > 200) {
      const pastedShare = Math.min(100, Math.round((t.pastedChars / Math.max(textLen, 1)) * 100));
      if (pastedShare >= 70) {
        facts.push(
          `${label}: about ${pastedShare}% of the typed-box answer arrived by paste (${t.pasteCount} paste(s), largest ${t.largestPaste} characters).`
        );
      }
      if (t.secondsToFirstInput !== null && t.secondsToFirstInput < 90 && t.largestPaste > 800) {
        facts.push(
          `${label}: a ${t.largestPaste}-character block was pasted ${t.secondsToFirstInput}s after the question was opened — too soon to have read the scenario and written it.`
        );
      }
    }

    const meta = a?.fileMeta;
    if (meta) {
      if (meta.totalEditingMinutes !== undefined && meta.wordCount > 300 && meta.totalEditingMinutes <= 5) {
        facts.push(
          `${label}: uploaded document has ${meta.wordCount} words but Word recorded only ${meta.totalEditingMinutes} minute(s) of editing time — consistent with pasted-in content.`
        );
      }
      if (meta.revision !== undefined && meta.revision <= 2 && meta.wordCount > 300) {
        facts.push(`${label}: uploaded document was saved only ${meta.revision} time(s) despite ${meta.wordCount} words.`);
      }
    }
  });

  return facts;
}

function summariseProctoring(events: WrittenEvaluationInput["proctorEvents"]): string {
  if (events.length === 0) return "No browser monitoring events were recorded.";
  const counts = events.reduce<Record<string, number>>((acc, e) => {
    acc[e.type] = (acc[e.type] ?? 0) + 1;
    return acc;
  }, {});
  return Object.entries(counts)
    .map(([type, n]) => `- ${PROCTOR_EVENT_CONFIG[type as ProctorEventType]?.label ?? type}: ${n}`)
    .join("\n");
}

/**
 * The score HR sees is answer quality discounted by how likely the answers are
 * AI-written. The rule is fixed and shown on the report, so it is explainable.
 */
export function authenticityFactor(likelihood: number): number {
  if (likelihood >= 70) return 0.4;
  if (likelihood >= 40) return 0.75;
  return 1;
}

const REC_ORDER: HireRecommendation[] = ["STRONG_NO_HIRE", "NO_HIRE", "BORDERLINE", "HIRE", "STRONG_HIRE"];

export async function evaluateWritten(input: WrittenEvaluationInput): Promise<WrittenEvaluationResult> {
  const level = JOB_LEVEL_CONFIG[input.jobLevel];
  const facts = behaviourFacts(input.questions, input.answers, input.telemetry);
  const minutesUsed = input.startedAt
    ? Math.round((input.submittedAt.getTime() - input.startedAt.getTime()) / 60000)
    : null;

  const qa = input.questions
    .map((q, i) => {
      const a = input.answers.find((x) => x.questionId === q.id);
      const t = input.telemetry[q.id];
      const typed = a?.text?.trim() ?? "";
      const file = a?.fileText?.trim() ?? "";
      return `### Q${i + 1}: ${q.title}  (skill: ${q.skill})
SCENARIO: ${q.scenario}
TASKS: ${q.tasks.map((x) => `\n- ${x}`).join("")}
EVALUATION FOCUS (evaluator only): ${q.evaluationFocus}

ANSWER (typed/pasted in the answer box):
${typed || "(empty)"}
${file ? `\nANSWER (uploaded document "${a?.fileName}"):\n${file.slice(0, 15000)}` : ""}

HOW IT WAS WRITTEN: ${
        t
          ? `${t.keystrokes} keystrokes, ${t.typedChars} characters typed, ${t.pastedChars} characters pasted in ${t.pasteCount} paste(s) (largest ${t.largestPaste}), ~${Math.round(t.activeSeconds / 60)} active minute(s) on this question, first input ${t.secondsToFirstInput ?? "?"}s after opening it.`
          : "no telemetry"
      }${
        a?.fileMeta
          ? `\nDOCUMENT METADATA: ${JSON.stringify(a.fileMeta)}`
          : ""
      }`;
    })
    .join("\n\n");

  const prompt = `Evaluate this written case-study round and assess whether the candidate used AI to produce it.

ROLE
${input.jobTitle} · ${level.label} (${level.yearsRange}) · ${input.minExperience}–${input.maxExperience} years
${stripHtml(input.jobDescription).slice(0, 2500)}

MUST-HAVE SKILLS (score every one): ${input.mustHaveSkills.join(", ") || "(none)"}
GOOD-TO-HAVE SKILLS (score every one): ${input.goodToHaveSkills.join(", ") || "(none)"}

CANDIDATE: ${input.candidateName}
${resumeBlock(input.resume)}

TIME: ${input.durationMinutes} minutes allowed; ${minutesUsed ?? "?"} minute(s) used.

${qa}

BROWSER MONITORING
${summariseProctoring(input.proctorEvents)}

BEHAVIOURAL FACTS (computed by the platform)
${facts.length ? facts.map((f) => `- ${f}`).join("\n") : "- None flagged."}

EARLIER AI INTERVIEW (the candidate's own spoken words)
${input.interviewSummary ? `Evaluator summary: ${input.interviewSummary}\n` : ""}${input.interviewTranscript ? input.interviewTranscript.slice(0, 12000) : "(no interview transcript available)"}

---

How to judge authenticity. Candidates were allowed to paste from their own draft or upload a document, so pasting on its own is NOT evidence of AI use. Weigh these together:
1. Writing fingerprints of AI assistants: uniformly polished structure, "Overview / Key considerations / Conclusion" scaffolding, balanced bullet lists that cover every angle without committing, hedge phrases, generic best-practice lists, no first-person experience, no rough edges, identical tone across all answers.
2. Specificity: does the answer use the scenario's actual numbers and constraints and commit to concrete choices with reasons, or could it be pasted under any similar question? Real practitioners name specific gotchas, versions, failure stories and costs.
3. Consistency with the person: compare with the spoken interview transcript and the resume. A candidate who was vague or shallow when speaking but writes like a principal architect is a strong signal. Similar depth and vocabulary is evidence of authenticity.
4. Behavioural facts: very fast large pastes, documents with near-zero editing time, and tab switches during the round support AI use; steady typing over a reasonable time supports authenticity.
Be calibrated. Polished writing alone is not proof — some candidates write well. Give a likelihood, list evidence on both sides, and give the senior interviewer pointed cross-questions to settle it live.

Score contentScore on technical merit as if the answers were the candidate's own; the platform applies the authenticity adjustment separately. Calibrate to ${level.label}.`;

  const result = await generateJson<Omit<WrittenEvaluationResult, "overallScore" | "cheatingDetected">>({
    system:
      "You are a principal engineer reviewing written case-study answers for a hiring panel, and an expert at telling AI-assistant output from a practitioner's own writing. You are evidence-led and calibrated, and you never invent evidence.",
    prompt,
    schema: EVAL_SCHEMA,
    tier: "smart",
    maxTokens: 32000,
  });

  const clamp = (n: number, max: number) => Math.min(max, Math.max(0, Number.isFinite(n) ? n : 0));
  const likelihood = clamp(result.aiUsageLikelihood, 100);
  const contentScore = clamp(result.contentScore, 100);
  const overallScore = Math.round(contentScore * authenticityFactor(likelihood) * 10) / 10;

  // High AI likelihood caps the recommendation: HR can still advance the
  // candidate, but only after the cross-questions settle it.
  let recommendation = result.recommendation;
  if (likelihood >= 70 && REC_ORDER.indexOf(recommendation) > REC_ORDER.indexOf("BORDERLINE")) {
    recommendation = "BORDERLINE";
  }

  return {
    ...result,
    contentScore,
    overallScore,
    recommendation,
    aiUsageLikelihood: likelihood,
    cheatingDetected: likelihood >= 70,
    communicationScore: clamp(result.communicationScore, 10),
    skillScores: (result.skillScores ?? []).map((s) => ({ ...s, score: clamp(s.score, 10) })),
    questionAnalysis: (result.questionAnalysis ?? []).map((q) => ({ ...q, score: clamp(q.score ?? 0, 10) })),
    // Platform-computed facts lead the list so they cannot be lost.
    aiUsageSignals: [...facts, ...(result.aiUsageSignals ?? [])],
    strengths: result.strengths ?? [],
    areasForGrowth: result.areasForGrowth ?? [],
    suggestedCrossQuestions: result.suggestedCrossQuestions ?? [],
  };
}
