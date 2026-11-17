"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import JobDetailsTab from "./tabs/JobDetailsTab";
import RoundsTab from "./tabs/RoundsTab";
import ApplicantsTab from "./tabs/ApplicantsTab";
import InterviewsTab from "./tabs/InterviewsTab";
import type {
  ApplicantView,
  InterviewView,
  InterviewerOption,
  JobView,
  RoundView,
} from "./types";

const TABS = [
  { id: "details", label: "Job details" },
  { id: "rounds", label: "Rounds" },
  { id: "applicants", label: "Applicants" },
  { id: "interviews", label: "Interviews" },
] as const;

type TabId = (typeof TABS)[number]["id"];

interface Props {
  job: JobView;
  rounds: RoundView[];
  applicants: ApplicantView[];
  interviews: InterviewView[];
  interviewers: InterviewerOption[];
  initialTab?: string;
  creditBalance: number;
  unlimitedCredits: boolean;
}

export default function JobTabs({
  job,
  rounds,
  applicants,
  interviews,
  interviewers,
  initialTab,
  creditBalance,
  unlimitedCredits,
}: Props) {
  const [tab, setTab] = useState<TabId>(
    TABS.some((t) => t.id === initialTab) ? (initialTab as TabId) : "details"
  );

  return (
    <div className="card">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-4 py-3 flex-wrap">
        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "rounded-md px-4 py-1.5 text-sm font-medium transition-colors",
                tab === t.id
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5">
        {tab === "details" && <JobDetailsTab job={job} />}
        {tab === "rounds" && (
          <RoundsTab
            job={job}
            rounds={rounds}
            interviewers={interviewers}
            applicants={applicants}
            creditBalance={creditBalance}
            unlimitedCredits={unlimitedCredits}
          />
        )}
        {tab === "applicants" && (
          <ApplicantsTab job={job} applicants={applicants} />
        )}
        {tab === "interviews" && <InterviewsTab interviews={interviews} />}
      </div>
    </div>
  );
}
