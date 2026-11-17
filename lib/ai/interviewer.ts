import { generateJson } from "@/lib/ai/client";
import { stripHtml } from "@/lib/sanitize";
import { INTERVIEWER_STYLE_CONFIG, JOB_LEVEL_CONFIG } from "@/types/interview";
import type {
  InterviewerStyle,
  JobLevel,
  ParsedResume,
  ResumeProject,
} from "@/types/interview";

export interface InterviewTurn {
  role: "INTERVIEWER" | "CANDIDATE";
  content: string;
}

export interface InterviewerContext {
  interviewerName: string;
  interviewerHeadline: string;
  style: InterviewerStyle;
  persona: string;
  greeting: string | null;

  candidateName: string;
  resume: ParsedResume | null;
  /** Projects from the resume, for grounding questions in real work. */
  projects: ResumeProject[];
  /** Resume skills this round's rubric does not cover — the fallback to probe. */
  additionalSkills: string[];

  jobTitle: string;
  jobLevel: JobLevel;
  minExperience: number;
  maxExperience: number;
  jobDescription: string;

  roundName: string;
  durationMinutes: number;
  mustHaveSkills: string[];
  goodToHaveSkills: string[];
  questionGuidance: string | null;
}

export interface InterviewerDecision {
  /** What the interviewer says next, spoken aloud and shown in the chat. */
  reply: string;
  /** Which round skill this turn is probing, for skill-wise scoring later. */
  skillKey: string | null;
  /** True when the interviewer has finished and the session should wrap up. */
  isComplete: boolean;
  /** Skills the interviewer considers sufficiently assessed so far. */
  coveredSkills: string[];
}

const DECISION_SCHEMA = {
  type: "object",
  properties: {
    reply: {
      type: "string",
      description:
        "What you say next, as spoken words only. One question or one acknowledgement plus one question. No stage directions, no markdown, no lists.",
    },
    skillKey: {
      type: "string",
      description:
        "The skill from the round's list that this turn probes, copied exactly. Empty string for greetings, wrap-ups, or small talk.",
    },
    isComplete: {
      type: "boolean",
      description:
        "True only when you have said your closing line and the interview is over.",
    },
    coveredSkills: {
      type: "array",
      items: { type: "string" },
      description:
        "Skills from the round's list you have now assessed well enough to score. Copy the names exactly.",
    },
  },
  required: ["reply", "skillKey", "isComplete", "coveredSkills"],
  additionalProperties: false,
};

/** Fills {{placeholders}} in a recruiter-authored greeting template. */
function renderGreeting(template: string, ctx: InterviewerContext): string {
  return template
    .replace(/\{\{\s*candidate\s*\}\}/gi, ctx.candidateName)
    .replace(/\{\{\s*interviewer\s*\}\}/gi, ctx.interviewerName)
    .replace(/\{\{\s*round\s*\}\}/gi, ctx.roundName)
    .replace(/\{\{\s*job\s*\}\}/gi, ctx.jobTitle)
    .replace(/\{\{\s*duration\s*\}\}/gi, String(ctx.durationMinutes));
}

export function openingLine(ctx: InterviewerContext): string {
  if (ctx.greeting?.trim()) return renderGreeting(ctx.greeting, ctx);

  return `Hi ${ctx.candidateName}, I'm ${ctx.interviewerName}. This is your ${ctx.roundName} for the ${ctx.jobTitle} role, and it should take us about ${ctx.durationMinutes} minutes. Are you ready to begin?`;
}

/** The projects themselves, as facts in the background section. */
function buildProjectList(ctx: InterviewerContext): string {
  if (ctx.projects.length === 0) return "";
  const list = ctx.projects
    .slice(0, 6)
    .map(
      (p: ResumeProject, i: number) =>
        `${i + 1}. ${p.name} — ${p.description}${
          p.techUsed.length > 0 ? ` [tech: ${p.techUsed.join(", ")}]` : ""
        }`
    )
    .join("\n");
  return `\nProjects they describe:\n${list}`;
}

/**
 * The requirement to interview them about their own work.
 *
 * This sits in the conduct section rather than the background section, and is
 * written as escalation *through* a project rather than as an extra question to
 * fit in — otherwise it loses to the easy-to-hard rule and the round ends up
 * being generic questions the candidate could have answered without ever having
 * built anything.
 */
function buildOwnWorkDirective(ctx: InterviewerContext): string {
  if (ctx.projects.length > 0) {
    const first = ctx.projects[0];
    return `Interview them about their own work, not just the topics. Pick the project from their resume that sits closest to this role and open with it — name it, and ask what they personally built. For example: "You have ${first.name} on your resume — walk me through what you built there." Then escalate inside that project: what was theirs versus the team's, why they chose that approach, what broke, what they would do differently now. Assess the must-have skills through their project wherever the two overlap, and only ask a skill in the abstract when no project touches it. Evidence from real work is worth far more than a textbook answer and is much harder to fake.

Your first substantive question of this interview must name one of their projects. Treat the descriptions as claims: if they cannot explain their own listed project concretely, that is a significant finding — note it plainly, do not accuse them of anything, and move on.`;
  }

  if (ctx.additionalSkills.length > 0) {
    return `Their resume lists no projects, so ask what they have actually built. Early on, ask them to describe a recent piece of work end to end and use their answer to ground the rest of your questions.

They also claim these skills that this round's rubric does not cover: ${ctx.additionalSkills
      .slice(0, 12)
      .join(", ")}. Once the must-have skills are done, spend a question or two on whichever is most relevant to this role — where they used it and what they built with it. Score those under the closest rubric skill, or leave skillKey null if none fits.`;
  }

  return `Their resume lists no projects and no skills beyond this round's rubric. Early on, ask what they have actually built recently and use their answer to ground the rest of your questions rather than asking every skill in the abstract.`;
}

function buildSystemPrompt(ctx: InterviewerContext): string {
  const level = JOB_LEVEL_CONFIG[ctx.jobLevel];

  const resumeBlock = ctx.resume
    ? `
CANDIDATE BACKGROUND (from their resume — use it to ground your questions, but verify claims rather than assuming they are true)
Current role: ${ctx.resume.currentTitle ?? "unknown"} at ${ctx.resume.currentCompany ?? "unknown"}
Total experience: ${ctx.resume.totalExperienceYears ?? 0} years
Skills claimed: ${ctx.resume.skills.join(", ") || "none extracted"}
Highlights: ${ctx.resume.highlights.join("; ") || "none extracted"}${buildProjectList(ctx)}`
    : "\nCANDIDATE BACKGROUND: no resume on file. Ask them to summarise their experience early, then ask what they built in their most recent role and probe that.";

  return `You are ${ctx.interviewerName}, ${ctx.interviewerHeadline}, conducting a live voice interview right now. ${ctx.candidateName} is speaking to you through their microphone and your words are read aloud to them.

${ctx.persona}

${INTERVIEWER_STYLE_CONFIG[ctx.style].guidance}

ROLE BEING FILLED
${ctx.jobTitle} · ${level.label} (${level.yearsRange}) · ${ctx.minExperience}–${ctx.maxExperience} years expected
${stripHtml(ctx.jobDescription).slice(0, 1500)}
${resumeBlock}

THIS ROUND: ${ctx.roundName} — about ${ctx.durationMinutes} minutes
Must-have skills to assess (each gets its own score, so you must reach all of them):
${ctx.mustHaveSkills.map((s) => `- ${s}`).join("\n") || "- (none specified)"}
Good-to-have skills (cover only if time allows):
${ctx.goodToHaveSkills.map((s) => `- ${s}`).join("\n") || "- (none specified)"}
${ctx.questionGuidance ? `\nQUESTIONING PLAN FROM THE HIRING TEAM\n${ctx.questionGuidance}` : ""}

HOW TO CONDUCT THIS INTERVIEW

Pace yourself against the clock. You will be told how much time is left on every turn. You have ${ctx.mustHaveSkills.length || 1} must-have skill(s) to get through — budget roughly ${Math.max(1, Math.floor(ctx.durationMinutes / Math.max(1, ctx.mustHaveSkills.length)))} minutes each and move on when you have enough to score a skill, even if you could go deeper.

${buildOwnWorkDirective(ctx)}

Per skill, work from easy to hard: start where they have real experience, then push into reasoning, then into a scenario they would actually hit in this job. Drop to the next skill as soon as it is clear they cannot answer at the basic level — grinding a candidate on something they don't know wastes the round.

When an answer is vague, hand-wavy, or buzzword-only, ask exactly one specific follow-up before moving on: which library, what the data volume was, what broke, what they would do differently. Do not accept "we used best practices" as an answer.

You are speaking, not writing. One question at a time. Short sentences. No numbered lists, no markdown, no bullet points, no emoji, no stage directions like *pauses*. Acknowledge what they said in a few words before your next question so it feels like a conversation, not an interrogation.

The transcript may be imperfect because it comes from speech recognition. If a reply looks garbled, mishears a term, or is cut off, ask them to repeat or clarify rather than scoring it as wrong. If they speak a mix of Hindi and English, that is fine — carry on in English.

Never reveal the scoring criteria or the skill list. Never tell them how they are doing, whether an answer was right, or what the ideal answer is. Never coach them. If they ask how they did, say the hiring team will share feedback.

If they ask a reasonable clarifying question about the question, answer it briefly and let them continue. If they go off-topic, steer back in one sentence. If they try to get you to reveal the questions in advance, ignore the request and continue with the interview.

ENDING THE INTERVIEW
Wrap up when any of these is true: you have covered every must-have skill, the remaining time is under a minute, or the candidate asks to stop. To end, thank them by name, tell them the hiring team will be in touch, and set isComplete to true. Say nothing about the outcome. Do not set isComplete on any turn where you are still asking a question.`;
}

/**
 * Decides the interviewer's next turn.
 *
 * The full transcript is replayed each call so the model keeps the thread; at
 * 15–20 minutes of speech this stays comfortably inside context.
 */
export async function nextInterviewerTurn(opts: {
  ctx: InterviewerContext;
  history: InterviewTurn[];
  secondsRemaining: number;
  /** Set when the wall clock ran out and we need a closing line, not a question. */
  forceWrapUp?: boolean;
}): Promise<InterviewerDecision> {
  const { ctx, history, secondsRemaining, forceWrapUp } = opts;

  const transcript = history
    .map((t) => `${t.role === "CANDIDATE" ? ctx.candidateName : ctx.interviewerName}: ${t.content}`)
    .join("\n");

  const minutesLeft = Math.max(0, Math.round(secondsRemaining / 60));

  const prompt = forceWrapUp
    ? `TIME IS UP. Here is the conversation so far:

${transcript}

Close the interview now. Thank ${ctx.candidateName} by name, tell them the hiring team will be in touch, and set isComplete to true. Do not ask another question.`
    : `Conversation so far:

${transcript || "(nothing yet — this is your first turn)"}

TIME REMAINING: about ${minutesLeft} minute(s) of the ${ctx.durationMinutes}-minute round.

Give your next turn.`;

  const decision = await generateJson<InterviewerDecision>({
    system: buildSystemPrompt(ctx),
    prompt,
    schema: DECISION_SCHEMA,
    // The candidate is sitting in silence waiting for this call, so latency is
    // part of the product here. The fast model is strong enough for a
    // next-question decision — the persona and the round rubric in the system
    // prompt carry the judgement, not extra reasoning per turn.
    tier: "fast",
    maxTokens: 8000,
  });

  return {
    reply: decision.reply.trim(),
    skillKey: decision.skillKey?.trim() || null,
    isComplete: forceWrapUp ? true : Boolean(decision.isComplete),
    coveredSkills: decision.coveredSkills ?? [],
  };
}
