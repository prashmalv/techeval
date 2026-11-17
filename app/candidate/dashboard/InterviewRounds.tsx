import Link from "next/link";
import { format } from "date-fns";
import { ArrowRight, CheckCircle2, Clock, FileText, Lock, Mic } from "lucide-react";
import type { CandidateRound } from "@/lib/candidate-rounds";

const STATUS_LABEL: Record<string, { label: string; className: string }> = {
  SCHEDULED: { label: "Ready", className: "bg-indigo-50 text-indigo-700" },
  IN_PROGRESS: { label: "In progress", className: "bg-amber-50 text-amber-700" },
  COMPLETED: { label: "Completed", className: "bg-emerald-50 text-emerald-700" },
  EXPIRED: { label: "Link expired", className: "bg-slate-100 text-slate-500" },
  NO_SHOW: { label: "Missed", className: "bg-slate-100 text-slate-500" },
};

export default function InterviewRounds({ rounds }: { rounds: CandidateRound[] }) {
  const groups = rounds.reduce<Record<string, CandidateRound[]>>((acc, r) => {
    (acc[`${r.orgName} · ${r.jobTitle}`] ??= []).push(r);
    return acc;
  }, {});

  return (
    <div className="space-y-5">
      {Object.entries(groups).map(([title, items]) => (
        <div key={title} className="card overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 bg-slate-50 text-sm font-semibold text-slate-800">
            {title}
          </div>
          <div className="divide-y divide-slate-100">
            {items.map((r, idx) => {
              const status = STATUS_LABEL[r.status] ?? STATUS_LABEL.SCHEDULED;
              const Icon = r.roundType === "WRITTEN" ? FileText : Mic;
              return (
                <div key={r.id} className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                      <Icon size={17} />
                    </div>
                    <div>
                      <div className="font-medium text-slate-900">
                        Round {idx + 1}: {r.roundName}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>
                          {r.roundType === "WRITTEN"
                            ? `Written · ${r.questionCount} case stud${r.questionCount === 1 ? "y" : "ies"} · ${r.durationMinutes} min`
                            : `AI voice interview · ~${r.durationMinutes} min · camera & mic needed`}
                        </span>
                        {(r.status === "SCHEDULED" || r.status === "IN_PROGRESS") && (
                          <span className="flex items-center gap-1">
                            <Clock size={11} /> Open until {format(r.expiresAt, "d MMM, h:mm a")}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${status.className}`}>
                      {r.status === "COMPLETED" && <CheckCircle2 size={11} className="inline mr-1 -mt-0.5" />}
                      {status.label}
                    </span>
                    {r.href ? (
                      <Link href={r.href} className="btn-primary text-xs py-1.5 px-3">
                        {r.status === "IN_PROGRESS" ? "Resume" : "Start"} <ArrowRight size={12} />
                      </Link>
                    ) : r.lockedReason ? (
                      <span className="text-xs text-slate-400 flex items-center gap-1">
                        <Lock size={12} /> {r.lockedReason}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
