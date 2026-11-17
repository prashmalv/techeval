import { generateJson } from "@/lib/ai/client";
import { JOB_LEVEL_CONFIG, JOB_TYPE_LABEL } from "@/types/interview";
import type { JobLevel, JobType } from "@/types/interview";

export interface JdInput {
  title: string;
  industry?: string;
  level: JobLevel;
  type: JobType;
  minExperience: number;
  maxExperience: number;
  requiredSkills: string[];
}

export interface GeneratedJd {
  /** HTML body suitable for the rich-text description field. */
  description: string;
  /** Skills the AI suggests adding, on top of what the recruiter typed. */
  suggestedSkills: string[];
}

const JD_SCHEMA = {
  type: "object",
  properties: {
    description: {
      type: "string",
      description:
        "The job description as simple HTML using only <p>, <strong>, <ul> and <li> tags. No headings, no inline styles.",
    },
    suggestedSkills: {
      type: "array",
      items: { type: "string" },
      description: "Up to 6 additional skills worth assessing that the recruiter did not list.",
    },
  },
  required: ["description", "suggestedSkills"],
  additionalProperties: false,
};

export async function generateJobDescription(input: JdInput): Promise<GeneratedJd> {
  const level = JOB_LEVEL_CONFIG[input.level];

  const prompt = `Write a job description for this opening.

Title: ${input.title}
${input.industry ? `Industry: ${input.industry}` : ""}
Seniority: ${level.label} (${level.yearsRange})
Employment type: ${JOB_TYPE_LABEL[input.type]}
Experience required: ${input.minExperience}–${input.maxExperience} years
Skills the recruiter listed: ${input.requiredSkills.join(", ") || "(none listed yet)"}

Cover, in this order: a two-sentence role summary, a "Responsibilities" list of 4–6 items, a "Requirements" list of 4–6 items, and a short "Good to have" list. Write for the Indian job market and keep the whole thing under 350 words.

Also return up to 6 additional skills worth assessing in a technical interview for this role, beyond the ones the recruiter already listed.`;

  return generateJson<GeneratedJd>({
    system:
      "You write clear, concrete job descriptions for technical hiring teams. Avoid corporate filler, superlatives, and any mention of salary or benefits unless given. Return HTML using only <p>, <strong>, <ul> and <li> tags.",
    prompt,
    schema: JD_SCHEMA,
    // A client reads this, so it gets the stronger model.
    tier: "smart",
    maxTokens: 12000,
  });
}

export interface SuggestedRound {
  name: string;
  durationMinutes: number;
  mustHaveSkills: string[];
  goodToHaveSkills: string[];
  questionGuidance: string;
}

const ROUND_SCHEMA = {
  type: "object",
  properties: {
    mustHaveSkills: {
      type: "array",
      items: { type: "string" },
      description: "4–8 skills that are non-negotiable for this round.",
    },
    goodToHaveSkills: {
      type: "array",
      items: { type: "string" },
      description: "2–5 skills that are a bonus rather than a requirement.",
    },
    questionGuidance: {
      type: "string",
      description:
        "2–4 sentences telling the AI interviewer how to sequence questions for this round, from basics to scenario-based.",
    },
  },
  required: ["mustHaveSkills", "goodToHaveSkills", "questionGuidance"],
  additionalProperties: false,
};

/**
 * Splits a job's skills into must-have vs good-to-have for one round and drafts
 * the interviewer's questioning plan. Used to pre-fill the "Add round" form.
 */
export async function suggestRoundCriteria(opts: {
  jobTitle: string;
  level: JobLevel;
  roundName: string;
  durationMinutes: number;
  requiredSkills: string[];
  description: string;
}): Promise<Omit<SuggestedRound, "name" | "durationMinutes">> {
  const prompt = `Plan the evaluation criteria for one interview round.

Job title: ${opts.jobTitle}
Seniority: ${JOB_LEVEL_CONFIG[opts.level].label}
Round name: ${opts.roundName}
Round length: ${opts.durationMinutes} minutes
Skills on the job: ${opts.requiredSkills.join(", ") || "(none listed)"}

Job description:
${opts.description.replace(/<[^>]+>/g, " ").slice(0, 3000)}

Split the skills into must-have and good-to-have for THIS round, and keep the total small enough to actually assess in ${opts.durationMinutes} minutes. Then write guidance for the AI interviewer on how to sequence questions from basic to complex to scenario-based.`;

  return generateJson({
    system:
      "You design technical interview rubrics. You are realistic about how much can be covered in a short round and you prefer depth on a few skills over shallow coverage of many.",
    prompt,
    schema: ROUND_SCHEMA,
    tier: "fast",
    maxTokens: 8000,
  });
}

export interface ParsedJd {
  title: string;
  level: "INTERN" | "JUNIOR" | "MID" | "SENIOR" | "LEAD" | "PRINCIPAL" | "EXECUTIVE";
  minExperience: number;
  maxExperience: number;
  requiredSkills: string[];
  /** The JD itself, reformatted as simple HTML without changing its substance. */
  description: string;
}

const PARSED_JD_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "The job title as written in the JD." },
    level: {
      type: "string",
      enum: ["INTERN", "JUNIOR", "MID", "SENIOR", "LEAD", "PRINCIPAL", "EXECUTIVE"],
      description:
        "Seniority implied by the title and experience: JUNIOR 1–3 yrs, MID 3–5, SENIOR 5–8, LEAD 8–12, PRINCIPAL 12+.",
    },
    minExperience: { type: "number", description: "Minimum years required; 0 if not stated." },
    maxExperience: {
      type: "number",
      description: "Maximum years; if only a minimum is given, use minimum + 3.",
    },
    requiredSkills: {
      type: "array",
      items: { type: "string" },
      description: "8–15 concrete technical skills, tools or platforms the JD requires, most important first.",
    },
    description: {
      type: "string",
      description:
        "The full JD rewritten as simple HTML using only <p>, <strong>, <ul> and <li>. Keep every responsibility and requirement; do not add anything that is not in the source.",
    },
  },
  required: ["title", "level", "minExperience", "maxExperience", "requiredSkills", "description"],
  additionalProperties: false,
};

/** Turns an uploaded JD document's text into the fields of the Create Job form. */
export async function parseJobDescription(text: string): Promise<ParsedJd> {
  const result = await generateJson<ParsedJd>({
    system:
      "You extract structured hiring data from job descriptions. You never invent requirements that are not in the source text.",
    prompt: `Extract the job details from this job description.\n\n---\n${text.slice(0, 20000)}\n---`,
    schema: PARSED_JD_SCHEMA,
    tier: "fast",
    maxTokens: 8000,
  });

  const min = Math.max(0, Math.min(50, result.minExperience || 0));
  const max = Math.max(min, Math.min(50, result.maxExperience || min));
  return { ...result, minExperience: min, maxExperience: max };
}
