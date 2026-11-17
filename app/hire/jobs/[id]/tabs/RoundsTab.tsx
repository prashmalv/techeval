"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDistanceToNowStrict } from "date-fns";
import { Archive, CalendarPlus, Layers, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MINUTES_PER_CREDIT, ROUND_TYPE_CONFIG, WRITTEN_ROUND_CREDITS } from "@/types/interview";
import AddRoundModal from "../modals/AddRoundModal";
import ScheduleInterviewModal from "../modals/ScheduleInterviewModal";
import type { ApplicantView, InterviewerOption, JobView, RoundView } from "../types";

interface Props {
  job: JobView;
  rounds: RoundView[];
  interviewers: InterviewerOption[];
  applicants: ApplicantView[];
  creditBalance: number;
  unlimitedCredits: boolean;
}

export default function RoundsTab({ job, rounds, interviewers, applicants, creditBalance, unlimitedCredits }: Props) {
  const router = useRouter();
  const [addOpen, setAddOpen] = useState(false);
  const [scheduleRound, setScheduleRound] = useState<RoundView | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const active = rounds.filter((r) => !r.isArchived);
  const archived = rounds.filter((r) => r.isArchived);

  async function removeRound(round: RoundView) {
    const label = round.interviewCount > 0 ? "archive" : "delete";
    if (
      !confirm(
        round.interviewCount > 0
          ? `"${round.name}" has ${round.interviewCount} interview(s) on record, so it will be archived rather than deleted. Continue?`
          : `Delete the round "${round.name}"? This cannot be undone.`
      )
    ) {
      return;
    }

    setBusyId(round.id);
    try {
      const res = await fetch(`/api/hire/rounds/${round.id}`, { method: "DELETE" });
      const body = await res.json();

      if (!res.ok) {
        toast.error(body.error ?? `Could not ${label} the round`);
        return;
      }

      toast.success(body.message ?? `Round ${label}d`);
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function restoreRound(round: RoundView) {
    setBusyId(round.id);
    try {
      const res = await fetch(`/api/hire/rounds/${round.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: false }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        toast.error(body.error ?? "Could not restore the round");
        return;
      }
      toast.success(`"${round.name}" restored`);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3 mb-4">
        <p className="text-sm text-slate-500">
          Each round is either an AI voice interview or a written case study tailored to the JD and resume.
        </p>
        <button onClick={() => setAddOpen(true)} className="btn-primary text-sm py-2 shrink-0">
          <Plus size={15} /> Add round
        </button>
      </div>

      {active.length === 0 ? (
        <div className="py-14 text-center">
          <Layers size={30} className="mx-auto text-slate-300 mb-3" />
          <p className="text-slate-500 font-medium">No rounds yet.</p>
          <p className="text-sm text-slate-400 mt-1">
            Add a round before you can schedule interviews for this job.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                {["Round name", "Duration", "Interviewer", "Skills", "Interviews", "Created", "Quick action", ""].map(
                  (h, i) => (
                    <th
                      key={i}
                      className="text-left px-4 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wide"
                    >
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {active.map((round) => (
                <tr key={round.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3.5">
                    <div className="font-medium text-slate-900">{round.name}</div>
                    <div className="text-xs text-slate-400 flex items-center gap-1.5">
                      Round {round.sequence}
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          round.type === "WRITTEN"
                            ? "bg-violet-50 text-violet-700"
                            : "bg-indigo-50 text-indigo-700"
                        }`}
                      >
                        {ROUND_TYPE_CONFIG[round.type].short}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                    {round.durationMinutes} min
                    <div className="text-xs text-slate-400">
                      {round.type === "WRITTEN"
                        ? `${round.questionCount} question(s) · ${WRITTEN_ROUND_CREDITS} credit`
                        : `${(round.durationMinutes / MINUTES_PER_CREDIT).toFixed(2)} credits`}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    {round.type === "WRITTEN" ? (
                      <span className="text-xs text-slate-500">Not needed (written)</span>
                    ) : round.aiInterviewer ? (
                      <>
                        <div className="text-slate-800">{round.aiInterviewer.name}</div>
                        <div className="text-xs text-slate-400">{round.aiInterviewer.headline}</div>
                      </>
                    ) : (
                      <span className="text-xs text-amber-600 font-medium">Not assigned</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="text-xs text-slate-600">
                      {round.mustHaveSkills.length} must-have
                    </div>
                    <div className="text-xs text-slate-400">
                      {round.goodToHaveSkills.length} good-to-have
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-slate-700">{round.interviewCount}</td>
                  <td className="px-4 py-3.5 text-xs text-slate-400 whitespace-nowrap">
                    {formatDistanceToNowStrict(new Date(round.createdAt), { addSuffix: true })}
                  </td>
                  <td className="px-4 py-3.5">
                    <button
                      onClick={() => setScheduleRound(round)}
                      className="btn-secondary text-xs py-1.5 px-3 whitespace-nowrap"
                    >
                      <CalendarPlus size={13} />{" "}
                      {round.type === "WRITTEN" ? "Assign to candidates" : "Schedule interview"}
                    </button>
                  </td>
                  <td className="px-4 py-3.5">
                    <button
                      onClick={() => removeRound(round)}
                      disabled={busyId === round.id}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-50"
                      aria-label={round.interviewCount > 0 ? "Archive round" : "Delete round"}
                    >
                      {busyId === round.id ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : round.interviewCount > 0 ? (
                        <Archive size={15} />
                      ) : (
                        <Trash2 size={15} />
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {archived.length > 0 && (
        <div className="mt-4">
          <button
            onClick={() => setShowArchived((v) => !v)}
            className="text-sm text-slate-500 hover:text-slate-700 font-medium"
          >
            {showArchived ? "▾" : "▸"} Archived rounds ({archived.length})
          </button>

          {showArchived && (
            <div className="mt-2.5 space-y-2">
              {archived.map((round) => (
                <div
                  key={round.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5"
                >
                  <div>
                    <span className="text-sm text-slate-600">{round.name}</span>
                    <span className="text-xs text-slate-400 ml-2">
                      {round.durationMinutes} min · {round.interviewCount} interview(s)
                    </span>
                  </div>
                  <button
                    onClick={() => restoreRound(round)}
                    disabled={busyId === round.id}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 disabled:opacity-50"
                  >
                    {busyId === round.id ? "Restoring…" : "Restore"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <AddRoundModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        job={job}
        interviewers={interviewers}
        nextSequence={active.length + 1}
      />

      {scheduleRound && (
        <ScheduleInterviewModal
          open
          onClose={() => setScheduleRound(null)}
          round={scheduleRound}
          laterRounds={active.filter((r) => r.sequence > scheduleRound.sequence)}
          applicants={applicants}
          interviewers={interviewers}
          creditBalance={creditBalance}
          unlimitedCredits={unlimitedCredits}
        />
      )}
    </>
  );
}
