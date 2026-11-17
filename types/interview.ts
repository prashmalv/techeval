import {
  OrgRole,
  MemberStatus,
  JobStatus,
  JobLevel,
  JobType,
  InterviewerStyle,
  InterviewStatus,
  HireRecommendation,
  ProctorEventType,
  MessageRole,
  InviteChannel,
  DeliveryStatus,
  CreditReason,
  RoundType,
  HrDecision,
} from "@prisma/client";

export {
  OrgRole,
  MemberStatus,
  JobStatus,
  JobLevel,
  JobType,
  InterviewerStyle,
  InterviewStatus,
  HireRecommendation,
  ProctorEventType,
  MessageRole,
  InviteChannel,
  DeliveryStatus,
  CreditReason,
  RoundType,
  HrDecision,
};

/** Minutes of interview time bought by one credit. */
export const MINUTES_PER_CREDIT = 15;

/**
 * Flat charge for one written case-study round: question generation plus the
 * evaluation and AI-usage analysis. Kept in credits so pricing stays one table.
 */
export const WRITTEN_ROUND_CREDITS = 1;

export const ROUND_TYPE_CONFIG: Record<RoundType, { label: string; short: string; description: string }> = {
  AI_INTERVIEW: {
    label: "AI voice interview",
    short: "AI interview",
    description: "A live, spoken interview with an AI interviewer on camera.",
  },
  WRITTEN: {
    label: "Written case study",
    short: "Written",
    description:
      "Up to 3 case-study questions tailored to the JD and the candidate's resume, answered in writing or by document upload, with AI-usage detection.",
  },
};

export const HR_DECISION_CONFIG: Record<HrDecision, { label: string; className: string }> = {
  PENDING: { label: "Pending review", className: "text-slate-700 bg-slate-100" },
  ADVANCE: { label: "Recommended for next round", className: "text-green-700 bg-green-100" },
  HOLD: { label: "On hold", className: "text-amber-700 bg-amber-100" },
  REJECT: { label: "Not progressing", className: "text-red-700 bg-red-100" },
};

/** One case-study question in WrittenSubmission.questions. */
export interface WrittenQuestion {
  id: string;
  title: string;
  /** The situation the candidate is placed in. Plain text, may contain line breaks. */
  scenario: string;
  /** What the candidate must deliver. */
  tasks: string[];
  /** Which round skill this question is designed to assess. */
  skill: string;
  /** What a strong answer covers. Recruiter-only — never sent to the candidate. */
  evaluationFocus: string;
}

/** Facts read from an uploaded document's own metadata. */
export interface DocumentMeta {
  application?: string;
  /** Minutes the file was open for editing, as Word records it. */
  totalEditingMinutes?: number;
  revision?: number;
  createdAt?: string;
  modifiedAt?: string;
  wordCount: number;
}

/** One answer in WrittenSubmission.answers. */
export interface WrittenAnswer {
  questionId: string;
  text: string;
  fileName?: string | null;
  fileUrl?: string | null;
  /** Text extracted from the uploaded file. */
  fileText?: string | null;
  fileMeta?: DocumentMeta | null;
  fileUploadedAt?: string | null;
}

/** Client-observed writing behaviour for one question. */
export interface WrittenTelemetry {
  typedChars: number;
  pastedChars: number;
  pasteCount: number;
  largestPaste: number;
  keystrokes: number;
  activeSeconds: number;
  /** Seconds from the question first being opened to the first keystroke or paste. */
  secondsToFirstInput: number | null;
}

/** GST is split 9% CGST + 9% SGST for intra-state Indian billing. */
export const CGST_RATE = 0.09;
export const SGST_RATE = 0.09;

export interface CreditPack {
  id: string;
  name: string;
  credits: number;
  /** Pre-GST price for one pack, in INR. */
  priceInr: number;
}

export const CREDIT_PACKS: CreditPack[] = [
  { id: "basic", name: "Basic", credits: 25, priceInr: 2475 },
  { id: "growth", name: "Growth", credits: 100, priceInr: 9500 },
  { id: "scale", name: "Scale", credits: 500, priceInr: 44000 },
];

/** Pre-GST volume discount, keyed on how many packs are bought at once. */
export const VOLUME_TIERS = [
  { minQuantity: 1, maxQuantity: 1, discountPct: 0, label: "1 pack (standard)" },
  { minQuantity: 2, maxQuantity: 9, discountPct: 10, label: "2–9 packs (bulk)" },
  { minQuantity: 10, maxQuantity: Infinity, discountPct: 20, label: "10+ packs (best value)" },
];

export function volumeDiscountPct(quantity: number): number {
  const tier = VOLUME_TIERS.find(
    (t) => quantity >= t.minQuantity && quantity <= t.maxQuantity
  );
  return tier?.discountPct ?? 0;
}

export interface OrderSummary {
  packName: string;
  packCredits: number;
  quantity: number;
  unitPriceInr: number;
  discountPct: number;
  creditsTotal: number;
  subtotalInr: number;
  cgstInr: number;
  sgstInr: number;
  totalInr: number;
}

/** Rounds to paise so the displayed total always matches what is charged. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildOrderSummary(pack: CreditPack, quantity: number): OrderSummary {
  const discountPct = volumeDiscountPct(quantity);
  const gross = pack.priceInr * quantity;
  const subtotalInr = round2(gross * (1 - discountPct / 100));
  const cgstInr = round2(subtotalInr * CGST_RATE);
  const sgstInr = round2(subtotalInr * SGST_RATE);

  return {
    packName: pack.name,
    packCredits: pack.credits,
    quantity,
    unitPriceInr: pack.priceInr,
    discountPct,
    creditsTotal: pack.credits * quantity,
    subtotalInr,
    cgstInr,
    sgstInr,
    totalInr: round2(subtotalInr + cgstInr + sgstInr),
  };
}

/** Credits consumed by an interview of the given wall-clock length. */
export function creditsForDuration(seconds: number): number {
  const minutes = seconds / 60;
  return round2(minutes / MINUTES_PER_CREDIT);
}

export const ORG_ROLE_CONFIG: Record<OrgRole, { label: string; description: string; rank: number }> = {
  OWNER: { label: "Owner", description: "Full access including billing and org deletion", rank: 4 },
  ADMIN: { label: "Admin", description: "Manage jobs, interviews, team and billing", rank: 3 },
  RECRUITER: { label: "Recruiter", description: "Manage jobs, applicants and interviews", rank: 2 },
  VIEWER: { label: "Viewer", description: "Read-only access to jobs and reports", rank: 1 },
};

/** True when `role` is at least as privileged as `minimum`. */
export function roleAtLeast(role: OrgRole, minimum: OrgRole): boolean {
  return ORG_ROLE_CONFIG[role].rank >= ORG_ROLE_CONFIG[minimum].rank;
}

export const JOB_LEVEL_CONFIG: Record<JobLevel, { label: string; yearsRange: string }> = {
  INTERN: { label: "Intern", yearsRange: "0–1 yr" },
  JUNIOR: { label: "Junior", yearsRange: "1–3 yr" },
  MID: { label: "Mid-level", yearsRange: "3–5 yr" },
  SENIOR: { label: "Senior", yearsRange: "5–8 yr" },
  LEAD: { label: "Lead", yearsRange: "8–12 yr" },
  PRINCIPAL: { label: "Principal", yearsRange: "12+ yr" },
  EXECUTIVE: { label: "Executive", yearsRange: "15+ yr" },
};

export const JOB_TYPE_LABEL: Record<JobType, string> = {
  FULL_TIME: "Full time",
  PART_TIME: "Part time",
  CONTRACT: "Contract",
  INTERNSHIP: "Internship",
};

export const JOB_STATUS_BADGE: Record<JobStatus, string> = {
  DRAFT: "badge-gray",
  ACTIVE: "badge-green",
  PAUSED: "badge-yellow",
  CLOSED: "badge-red",
};

export const INTERVIEWER_STYLE_CONFIG: Record<
  InterviewerStyle,
  { label: string; guidance: string }
> = {
  SCREENING: {
    label: "Screening",
    guidance:
      "Confirm the basics quickly: role fit, experience claims, notice period and communication. Stay broad, do not go deep.",
  },
  TECHNICAL: {
    label: "Technical",
    guidance:
      "Probe depth on each must-have skill. Start basic, escalate to scenario-based questions, and follow up when an answer is vague.",
  },
  MANAGERIAL: {
    label: "Managerial",
    guidance:
      "Explore ownership, prioritisation, conflict handling and how the candidate has led work end to end.",
  },
  HR: {
    label: "HR",
    guidance:
      "Cover motivation, culture fit, expectations and logistics. Keep the tone warm and conversational.",
  },
};

export const INTERVIEW_STATUS_BADGE: Record<InterviewStatus, string> = {
  DRAFT: "badge-gray",
  SCHEDULED: "badge-yellow",
  IN_PROGRESS: "badge-blue",
  COMPLETED: "badge-green",
  EXPIRED: "badge-gray",
  CANCELLED: "badge-gray",
  NO_SHOW: "badge-orange",
};

export const RECOMMENDATION_BADGE: Record<
  HireRecommendation,
  { label: string; className: string }
> = {
  STRONG_HIRE: { label: "Strong Hire", className: "text-green-700 bg-green-100" },
  HIRE: { label: "Hire", className: "text-emerald-700 bg-emerald-100" },
  BORDERLINE: { label: "Borderline", className: "text-amber-700 bg-amber-100" },
  NO_HIRE: { label: "No Hire", className: "text-orange-700 bg-orange-100" },
  STRONG_NO_HIRE: { label: "Strong No Hire", className: "text-red-700 bg-red-100" },
};

export const PROCTOR_EVENT_CONFIG: Record<
  ProctorEventType,
  { label: string; description: string; severity: number }
> = {
  PERIODIC_SCREENSHOT: {
    label: "Periodic screenshot",
    description: "Screenshot captured during the interview",
    severity: 1,
  },
  NO_FACE: {
    label: "No face recognized",
    description: "We can't see your face. Look at the camera and make sure your face is in frame.",
    severity: 2,
  },
  FACE_NOT_CLEAR: {
    label: "Face not clearly visible",
    description: "Face not clearly visible. Center your face in the frame and look at the camera.",
    severity: 2,
  },
  MULTIPLE_FACES: {
    label: "Multiple face alert",
    description: "More than one person was visible during the interview",
    severity: 3,
  },
  MULTIPLE_VOICES: {
    label: "Multiple voices",
    description: "Another voice was detected on the microphone, possibly prompting the candidate",
    severity: 3,
  },
  NO_AUDIO: {
    label: "No audio detected",
    description: "The microphone captured no speech for an extended period",
    severity: 2,
  },
  TAB_SWITCH: {
    label: "Tab switch",
    description: "The candidate switched away from the interview tab",
    severity: 3,
  },
  WINDOW_BLUR: {
    label: "Window lost focus",
    description: "The interview window lost focus",
    severity: 2,
  },
  FULLSCREEN_EXIT: {
    label: "Exited full screen",
    description: "The candidate left full-screen mode",
    severity: 2,
  },
  COPY_PASTE: {
    label: "Copy or paste",
    description: "Clipboard activity was detected during the interview",
    severity: 2,
  },
  FACE_MISMATCH: {
    label: "Different person",
    description: "The person on camera does not appear to match the candidate who started the interview",
    severity: 3,
  },
};

/** Azure Neural TTS voices that handle Indian-English and Hindi well. */
export const TTS_VOICES = [
  { id: "en-IN-NeerjaNeural", label: "Neerja — Indian English (female)", locale: "en-IN" },
  { id: "en-IN-PrabhatNeural", label: "Prabhat — Indian English (male)", locale: "en-IN" },
  { id: "en-IN-AaravNeural", label: "Aarav — Indian English (male)", locale: "en-IN" },
  { id: "en-IN-AnanyaNeural", label: "Ananya — Indian English (female)", locale: "en-IN" },
  { id: "hi-IN-SwaraNeural", label: "Swara — Hindi (female)", locale: "hi-IN" },
  { id: "hi-IN-MadhurNeural", label: "Madhur — Hindi (male)", locale: "hi-IN" },
  { id: "en-US-JennyNeural", label: "Jenny — US English (female)", locale: "en-US" },
  { id: "en-GB-SoniaNeural", label: "Sonia — British English (female)", locale: "en-GB" },
];

export const INDUSTRIES = [
  "Information Technology",
  "Financial Services",
  "Healthcare",
  "Manufacturing",
  "Retail & E-commerce",
  "Education",
  "Telecom",
  "Logistics",
  "Media & Entertainment",
  "Consulting",
  "Government & Public Sector",
  "Other",
];

/** One skill's score inside InterviewEvaluation.skillScores. */
export interface SkillScore {
  skill: string;
  kind: "MUST" | "GOOD";
  /** 0–10; 0 means the skill was never reached before the interview ended. */
  score: number;
  notes: string;
}

/** One question/answer pair inside InterviewEvaluation.questionAnalysis. */
export interface QuestionAnalysis {
  question: string;
  response: string;
  verdict: "STRONG" | "ADEQUATE" | "WEAK" | "NOT_ANSWERED";
  notes: string;
  /** Written rounds only: 0–10 merit of this answer. */
  score?: number;
  /** Written rounds only: authenticity observations for this answer. */
  aiUsageNotes?: string;
}

/** Shape of Applicant.parsedResume. */
/** A project the candidate described on their resume, for the interviewer to probe. */
export interface ResumeProject {
  name: string;
  /** What they built, in the resume's own terms. */
  description: string;
  /** Technologies the resume attributes to this project. */
  techUsed: string[];
}

export interface ParsedResume {
  name?: string;
  email?: string;
  phone?: string;
  currentTitle?: string;
  currentCompany?: string;
  totalExperienceYears?: number;
  skills: string[];
  education: string[];
  highlights: string[];
  /** Optional: resumes parsed before this field existed will not have it. */
  projects?: ResumeProject[];
}
