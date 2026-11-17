import type { LiveSession } from "@/lib/live/session";
import type { InterviewerContext } from "@/lib/ai/interviewer";
import type { ParsedResume } from "@/types/interview";

/**
 * Flattens a loaded interview into the context the interviewer brain needs.
 *
 * Round criteria fall back to the job's skills so a round created without an
 * explicit rubric still has something to assess.
 */
export function buildInterviewerContext(session: LiveSession): InterviewerContext {
  const interviewer = session.aiInterviewer;
  const resume = (session.applicant.parsedResume as ParsedResume | null) ?? null;

  const mustHaveSkills =
    session.round.mustHaveSkills.length > 0
      ? session.round.mustHaveSkills
      : session.job.requiredSkills;

  // Skills the candidate claims that this round's rubric does not cover. When a
  // resume lists no projects, these are what the interviewer probes instead —
  // otherwise a candidate's real strengths never come up at all.
  const rubric = new Set(
    [...mustHaveSkills, ...session.round.goodToHaveSkills].map((s) => s.toLowerCase().trim())
  );
  const additionalSkills = (resume?.skills ?? []).filter(
    (skill) => !rubric.has(skill.toLowerCase().trim())
  );

  return {
    interviewerName: interviewer?.name ?? "Alex",
    interviewerHeadline: interviewer?.headline ?? "Interviewer",
    style: interviewer?.style ?? "TECHNICAL",
    persona:
      interviewer?.persona ??
      "You are a professional interviewer. Ask one question at a time and follow up when an answer is vague.",
    greeting: interviewer?.greeting ?? null,

    candidateName: session.applicant.name,
    resume,
    projects: resume?.projects ?? [],
    additionalSkills,

    jobTitle: session.job.title,
    jobLevel: session.job.level,
    minExperience: session.job.minExperience,
    maxExperience: session.job.maxExperience,
    jobDescription: session.job.description,

    roundName: session.round.name,
    durationMinutes: session.round.durationMinutes,
    mustHaveSkills,
    goodToHaveSkills: session.round.goodToHaveSkills,
    questionGuidance: session.round.questionGuidance,
  };
}
