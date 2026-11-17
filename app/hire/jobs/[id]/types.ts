import type {
  DeliveryStatus,
  HrDecision,
  RoundType,
  HireRecommendation,
  InterviewStatus,
  InterviewerStyle,
  JobLevel,
  JobStatus,
  JobType,
} from "@/types/interview";

/** Serialisable view models passed from the job detail server page into the tabs. */

export interface JobView {
  id: string;
  title: string;
  industry: string | null;
  level: JobLevel;
  type: JobType;
  minExperience: number;
  maxExperience: number;
  requiredSkills: string[];
  description: string;
  openings: number;
  status: JobStatus;
  createdByName: string;
  createdAt: string;
}

export interface RoundView {
  id: string;
  name: string;
  type: RoundType;
  questionCount: number;
  sequence: number;
  durationMinutes: number;
  mustHaveSkills: string[];
  goodToHaveSkills: string[];
  questionGuidance: string | null;
  isArchived: boolean;
  aiInterviewer: { id: string; name: string; headline: string } | null;
  interviewCount: number;
  createdAt: string;
}

export interface ApplicantView {
  linkId: string;
  applicantId: string;
  name: string;
  email: string;
  countryCode: string;
  phone: string | null;
  resumeUrl: string | null;
  relevancyScore: number | null;
  relevancyNotes: string | null;
  interviewCount: number;
  hrDecision: HrDecision;
  appliedAt: string;
}

export interface InviteLogView {
  id: string;
  toAddress: string;
  status: DeliveryStatus;
  error: string | null;
  sentAt: string;
}

export interface InterviewView {
  id: string;
  status: InterviewStatus;
  scheduledAt: string;
  expiresAt: string;
  /** Candidate's join link, so a recruiter can re-share it any time. */
  joinUrl: string;
  applicantName: string;
  applicantEmail: string;
  roundName: string;
  roundType: RoundType;
  recommendation: HireRecommendation | null;
  overallScore: number | null;
  inviteLogs: InviteLogView[];
}

export interface InterviewerOption {
  id: string;
  name: string;
  headline: string;
  style: InterviewerStyle;
}
