import { generateJson } from "@/lib/ai/client";
import { stripHtml } from "@/lib/sanitize";
import { JOB_LEVEL_CONFIG, PROCTOR_EVENT_CONFIG } from "@/types/interview";
import type {
  HireRecommendation,
  JobLevel,
  ProctorEventType,
  QuestionAnalysis,
  SkillScore,
} from "@/types/interview";

export interface EvaluationInput {
  candidateName: string;
  jobTitle: string;
  jobLevel: JobLevel;
  minExperience: number;
  maxExperience: number;
  jobDescription: string;

  roundName: string;
  durationMinutes: number;
  mustHaveSkills: string[];
  goodToHaveSkills: string[];

  /** Wall-clock length of the session; a very short one caps how much is assessable. */
  actualSeconds: number;
  transcript: { role: "INTERVIEWER" | "CANDIDATE"; content: string }[];

  proctorEvents: { type: ProctorEventType; detail: string | null; severity: number }[];
}

export interface EvaluationResult {
  overallScore: number;
  communicationScore: number;
  skillScores: SkillScore[];
  questionAnalysis: QuestionAnalysis[];
  strengths: string[];
  areasForGrowth: string[];
  summary: string;
  recommendation: HireRecommendation;
  cheatingDetected: boolean;
  proctoringSummary: string;
}

const EVALUATION_SCHEMA = {
  type: "object",
  properties: {
    overallScore: {
      type: "number",
      description: "0–100 overall performance, calibrated to the seniority of the role.",
    },
    communicationScore: {
      type: "number",
      description: "0–10 for clarity, structure and ability to explain technical ideas aloud.",
    },
    skillScores: {
      type: "array",
      description:
        "One entry for EVERY must-have and good-to-have skill given, in that order. Never omit a skill.",
      items: {
        type: "object",
        properties: {
          skill: { type: "string" },
          kind: { type: "string", enum: ["MUST", "GOOD"] },
          score: {
            type: "number",
            description:
              "0–10. Use exactly 0 when the interview ended before this skill could be assessed.",
          },
          notes: {
            type: "string",
            description:
              "One or two sentences of specific evidence from the transcript. When the skill was never reached, say so plainly.",
          },
        },
        required: ["skill", "kind", "score", "notes"],
        additionalProperties: false,
      },
    },
    questionAnalysis: {
      type: "array",
      description: "One entry per substantive question the interviewer asked.",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          response: {
            type: "string",
            description: "The candidate's answer, condensed. Empty string if they did not answer.",
          },
          verdict: {
            type: "string",
            enum: ["STRONG", "ADEQUATE", "WEAK", "NOT_ANSWERED"],
          },
          notes: { type: "string", description: "What was right, what was missing." },
        },
        required: ["question", "response", "verdict", "notes"],
        additionalProperties: false,
      },
    },
    strengths: { type: "array", items: { type: "string" } },
    areasForGrowth: { type: "array", items: { type: "string" } },
    summary: {
      type: "string",
      description:
        "3–5 sentences: what the candidate demonstrated, where they fell short, and what the next interviewer should probe.",
    },
    recommendation: {
      type: "string",
      enum: ["STRONG_HIRE", "HIRE", "BORDERLINE", "NO_HIRE", "STRONG_NO_HIRE"],
    },
    cheatingDetected: {
      type: "boolean",
      description:
        "True only when the evidence genuinely indicates dishonesty — another person answering, reading from a script, or a second voice. Camera framing problems alone are not cheating.",
    },
    proctoringSummary: {
      type: "string",
      description:
        "What the monitoring recorded and what it does or does not imply. Reference the actual event counts given.",
    },
  },
  required: [
    "overallScore",
    "communicationScore",
    "skillScores",
    "questionAnalysis",
    "strengths",
    "areasForGrowth",
    "summary",
    "recommendation",
    "cheatingDetected",
    "proctoringSummary",
  ],
  additionalProperties: false,
};

function summariseProctoring(events: EvaluationInput["proctorEvents"]): string {
  if (events.length === 0) {
    return "No proctoring events were recorded during this session.";
  }

  const counts = events.reduce<Record<string, number>>((acc, e) => {
    acc[e.type] = (acc[e.type] ?? 0) + 1;
    return acc;
  }, {});

  const lines = Object.entries(counts).map(([type, count]) => {
    const config = PROCTOR_EVENT_CONFIG[type as ProctorEventType];
    return `- ${config?.label ?? type}: ${count} event(s) (severity ${config?.severity ?? 1}/3)`;
  });

  // Detail strings carry the vision model's own observations about each frame.
  const details = events
    .filter((e) => e.detail)
    .slice(0, 20)
    .map((e) => `- ${PROCTOR_EVENT_CONFIG[e.type]?.label ?? e.type}: ${e.detail}`);

  return [
    lines.join("\n"),
    details.length > 0 ? `\nObserver notes on flagged frames:\n${details.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function evaluateInterview(input: EvaluationInput): Promise<EvaluationResult> {
  const level = JOB_LEVEL_CONFIG[input.jobLevel];
  const actualMinutes = Math.round(input.actualSeconds / 60);

  const transcript = input.transcript
    .map((t) => `${t.role === "CANDIDATE" ? input.candidateName : "Interviewer"}: ${t.content}`)
    .join("\n");

  const candidateTurns = input.transcript.filter((t) => t.role === "CANDIDATE").length;

  const prompt = `Evaluate this interview.

ROLE
${input.jobTitle} · ${level.label} (${level.yearsRange}) · ${input.minExperience}–${input.maxExperience} years expected
${stripHtml(input.jobDescription).slice(0, 1500)}

ROUND: ${input.roundName}
Planned length: ${input.durationMinutes} minutes. Actual length: ${actualMinutes} minute(s), with ${candidateTurns} candidate turn(s).

MUST-HAVE SKILLS (score every one)
${input.mustHaveSkills.map((s) => `- ${s}`).join("\n") || "- (none specified)"}

GOOD-TO-HAVE SKILLS (score every one)
${input.goodToHaveSkills.map((s) => `- ${s}`).join("\n") || "- (none specified)"}

TRANSCRIPT
${transcript || "(the candidate did not speak)"}

PROCTORING RECORD
${summariseProctoring(input.proctorEvents)}

---

Score every skill listed above, in the order given, including the ones the interview never reached — those get exactly 0 with a note saying the interview ended first. Do not invent evidence for a skill that was not discussed.

Base every judgement on what is actually in the transcript. The transcript comes from speech recognition, so allow for garbled words and odd transliteration; judge the substance of what the candidate meant, not the spelling. Do not penalise a candidate for the interview being cut short — reflect that in the notes and the summary instead.

Calibrate to ${level.label} expectations: a strong answer for a junior is not a strong answer for a lead.

For the proctoring assessment, weigh what the events actually support. Repeated camera-framing warnings are a quality-of-session problem, not evidence of dishonesty. Multiple faces, a second voice, or answers that read as though they were being dictated are what would justify setting cheatingDetected to true.

Identity: "Different person" events mean a webcam frame did not match the reference photo taken when the candidate started. One isolated event among many clean frames can be a lighting or angle artefact; repeated events, or one alongside a change in voice or answer quality, point to a different person taking over — treat that as serious.

Voices: "Multiple voices" events come from speaker separation on the candidate's microphone and quote what the other voice said. An event saying the candidate repeated what another voice said moments earlier is strong evidence of being fed answers — check the quoted words against the transcript. A single short second-voice event with unrelated content (e.g. a family member in another room) is weak on its own.

Say plainly in proctoringSummary what was and was not observed, including identity and voice findings.`;

  const result = await generateJson<EvaluationResult>({
    system:
      "You are an experienced technical interviewer writing up an interview for a hiring team that will act on your assessment. You are specific, evidence-led, and calibrated — inflated scores waste everyone's time and unfairly harsh ones lose good candidates. You never invent evidence, and you say plainly when the interview did not gather enough to judge something.",
    prompt,
    schema: EVALUATION_SCHEMA,
    // The hiring decision rests on this report.
    tier: "smart",
    maxTokens: 32000,
  });

  // Structured outputs guarantee the shape; clamp the ranges so a stray value
  // cannot break the report UI's progress bars.
  const clamp = (n: number, max: number) => Math.min(max, Math.max(0, n));

  return {
    ...result,
    overallScore: clamp(result.overallScore, 100),
    communicationScore: clamp(result.communicationScore, 10),
    skillScores: (result.skillScores ?? []).map((s) => ({
      ...s,
      score: clamp(s.score, 10),
    })),
    questionAnalysis: result.questionAnalysis ?? [],
    strengths: result.strengths ?? [],
    areasForGrowth: result.areasForGrowth ?? [],
  };
}
