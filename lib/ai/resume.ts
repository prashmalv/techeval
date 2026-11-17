import { generateJson } from "@/lib/ai/client";
import type { ParsedResume } from "@/types/interview";

const RESUME_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string", description: "Candidate's full name, or empty string if absent." },
    email: { type: "string", description: "Primary email, or empty string if absent." },
    phone: {
      type: "string",
      description: "Phone number without country code, or empty string if absent.",
    },
    currentTitle: { type: "string" },
    currentCompany: { type: "string" },
    totalExperienceYears: {
      type: "number",
      description: "Total professional experience in years. Use 0 for freshers.",
    },
    skills: {
      type: "array",
      items: { type: "string" },
      description: "Technical skills, tools and frameworks named in the resume.",
    },
    education: {
      type: "array",
      items: { type: "string" },
      description: "One line per qualification, e.g. 'B.Tech Computer Science, VIT, 2019'.",
    },
    highlights: {
      type: "array",
      items: { type: "string" },
      description: "3–5 short factual highlights from the candidate's work history.",
    },
    projects: {
      type: "array",
      description:
        "Projects or significant pieces of work the resume describes, most substantial first. Include work projects as well as personal or academic ones. Empty array if the resume describes no specific projects.",
      items: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description:
              "The project's name, or a short label drawn from its description if it is unnamed.",
          },
          description: {
            type: "string",
            description:
              "One or two sentences on what was built and what the candidate did, using only what the resume states.",
          },
          techUsed: {
            type: "array",
            items: { type: "string" },
            description: "Technologies the resume attributes to this project specifically.",
          },
        },
        required: ["name", "description", "techUsed"],
        additionalProperties: false,
      },
    },
  },
  required: [
    "name",
    "email",
    "phone",
    "currentTitle",
    "currentCompany",
    "totalExperienceYears",
    "skills",
    "education",
    "highlights",
    "projects",
  ],
  additionalProperties: false,
};

/**
 * Extracts structured fields from a resume PDF.
 *
 * The PDF goes to Claude as a document block, so scanned and text PDFs both work
 * without a separate text-extraction dependency.
 */
export async function parseResume(pdfBase64: string): Promise<ParsedResume> {
  const raw = await generateJson<ParsedResume>({
    system:
      "You extract structured data from resumes. Report only what the document actually says — never infer, embellish, or fill gaps with plausible guesses. Use an empty string or 0 when a field is genuinely absent.",
    prompt:
      "Extract the candidate's details from this resume. If the resume lists multiple roles, treat the most recent one as current. Capture every project the resume describes — the interviewer uses these to ask the candidate about work they have actually done.",
    schema: RESUME_SCHEMA,
    pdfBase64,
    tier: "fast",
    maxTokens: 10000,
  });

  // Structured outputs guarantee the shape, not that optional text is non-empty.
  return {
    ...raw,
    name: raw.name?.trim() || undefined,
    email: raw.email?.trim().toLowerCase() || undefined,
    phone: raw.phone?.trim() || undefined,
    currentTitle: raw.currentTitle?.trim() || undefined,
    currentCompany: raw.currentCompany?.trim() || undefined,
    skills: raw.skills ?? [],
    education: raw.education ?? [],
    highlights: raw.highlights ?? [],
    // Drop unnamed or empty entries so the interviewer never asks about a blank project.
    projects: (raw.projects ?? []).filter((pr) => pr?.name?.trim() && pr?.description?.trim()),
  };
}

export interface RelevancyResult {
  /** 0–100 match between the resume and the job. */
  score: number;
  notes: string;
  matchedSkills: string[];
  missingSkills: string[];
}

const RELEVANCY_SCHEMA = {
  type: "object",
  properties: {
    score: {
      type: "integer",
      description:
        "0–100 fit between this resume and the job. Be strict: 80+ means a strong match on the must-have skills and the experience band.",
    },
    notes: {
      type: "string",
      description: "2–3 sentences explaining the score, naming specific gaps or strengths.",
    },
    matchedSkills: { type: "array", items: { type: "string" } },
    missingSkills: { type: "array", items: { type: "string" } },
  },
  required: ["score", "notes", "matchedSkills", "missingSkills"],
  additionalProperties: false,
};

/** Scores a parsed resume against a job, for the Applicants "Resume relevancy" column. */
export async function scoreRelevancy(opts: {
  resume: ParsedResume;
  jobTitle: string;
  requiredSkills: string[];
  minExperience: number;
  maxExperience: number;
  description: string;
}): Promise<RelevancyResult> {
  const prompt = `Score how well this candidate matches the job.

JOB
Title: ${opts.jobTitle}
Experience band: ${opts.minExperience}–${opts.maxExperience} years
Required skills: ${opts.requiredSkills.join(", ") || "(none listed)"}
Description: ${opts.description.replace(/<[^>]+>/g, " ").slice(0, 2500)}

CANDIDATE
Current role: ${opts.resume.currentTitle ?? "unknown"} at ${opts.resume.currentCompany ?? "unknown"}
Total experience: ${opts.resume.totalExperienceYears ?? 0} years
Skills: ${opts.resume.skills.join(", ") || "(none extracted)"}
Education: ${opts.resume.education.join("; ") || "(none extracted)"}
Highlights: ${opts.resume.highlights.join("; ") || "(none extracted)"}

Weigh the must-have skills and the experience band most heavily. A candidate well outside the experience band cannot score above 60 even with every skill matched.`;

  return generateJson<RelevancyResult>({
    system:
      "You screen resumes against job requirements for a hiring team. You are calibrated and strict — inflated scores waste interviewer time. Judge only on the evidence in the resume.",
    prompt,
    schema: RELEVANCY_SCHEMA,
    tier: "fast",
    maxTokens: 8000,
  });
}
