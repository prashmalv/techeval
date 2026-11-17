"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { AlertTriangle, Check, Copy, Loader2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import Modal from "../../../_components/Modal";
import {
  INTERVIEWER_STYLE_CONFIG,
  MINUTES_PER_CREDIT,
  ROUND_TYPE_CONFIG,
  WRITTEN_ROUND_CREDITS,
} from "@/types/interview";
import type { ApplicantView, InterviewerOption, RoundView } from "../types";

interface Props {
  open: boolean;
  onClose: () => void;
  round: RoundView;
  /** Active rounds after this one, which can be assigned in the same go. */
  laterRounds: RoundView[];
  applicants: ApplicantView[];
  interviewers: InterviewerOption[];
  creditBalance: number;
  unlimitedCredits: boolean;
}

interface ScheduledResult {
  id: string;
  applicantName: string;
  applicantEmail: string;
  joinUrl: string;
  inviteSent: boolean;
  inviteError?: string;
}

/** Default slot: tomorrow at 10:00 local, in the format a datetime-local input wants. */
function defaultSlot(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ScheduleInterviewModal({
  open,
  onClose,
  round,
  laterRounds,
  applicants,
  interviewers,
  creditBalance,
  unlimitedCredits,
}: Props) {
  const isWritten = round.type === "WRITTEN";
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [scheduledAt, setScheduledAt] = useState(defaultSlot());
  const [validityHours, setValidityHours] = useState(72);
  const [aiInterviewerId, setAiInterviewerId] = useState(round.aiInterviewer?.id ?? "");
  const [sendInvite, setSendInvite] = useState(true);
  const [includeLater, setIncludeLater] = useState(laterRounds.length > 0);
  const [saving, setSaving] = useState(false);
  const [results, setResults] = useState<ScheduledResult[] | null>(null);

  const creditsFor = (r: RoundView) =>
    r.type === "WRITTEN" ? WRITTEN_ROUND_CREDITS : r.durationMinutes / MINUTES_PER_CREDIT;
  const assignedRounds = includeLater ? [round, ...laterRounds] : [round];
  const creditsEach = assignedRounds.reduce((sum, r) => sum + creditsFor(r), 0);
  const laterNeedsInterviewer = includeLater && laterRounds.some((r) => r.type === "AI_INTERVIEW" && !r.aiInterviewer);
  const creditsTotal = useMemo(
    () => Math.round(creditsEach * selected.length * 100) / 100,
    [creditsEach, selected.length]
  );
  const notEnoughCredits = !unlimitedCredits && creditsTotal > creditBalance;
  const needsInterviewer = !isWritten && !round.aiInterviewer && !aiInterviewerId;

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (selected.length === 0) {
      toast.error("Select at least one applicant");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/hire/interviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roundId: round.id,
          applicantIds: selected,
          scheduledAt: new Date(scheduledAt).toISOString(),
          validityHours,
          aiInterviewerId,
          sendInvite,
          includeLaterRounds: includeLater,
        }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not schedule the interviews");
        return;
      }

      setResults(body.scheduled);
      const failed = (body.scheduled as ScheduledResult[]).filter(
        (s) => sendInvite && !s.inviteSent
      ).length;

      if (failed > 0) {
        toast.warning(
          `Scheduled ${body.scheduled.length}, but ${failed} invite email(s) failed to send. Copy the links below.`
        );
      } else {
        toast.success(`Scheduled ${body.scheduled.length} interview(s)`);
      }

      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function copy(url: string) {
    navigator.clipboard.writeText(url);
    toast.success("Link copied");
  }

  // After scheduling, show the links so a recruiter can share them manually if
  // an email bounced.
  if (results) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Interviews scheduled"
        subtitle={`${round.name} · ${format(new Date(scheduledAt), "d MMM yyyy, h:mm a")}`}
        size="max-w-2xl"
      >
        <div className="space-y-3">
          {results.map((r) => (
            <div key={r.id} className="rounded-lg border border-slate-200 px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 text-sm">{r.applicantName}</div>
                  <div className="text-xs text-slate-400">{r.applicantEmail}</div>
                </div>
                {sendInvite &&
                  (r.inviteSent ? (
                    <span className="badge-green text-xs shrink-0">
                      <Check size={11} className="mr-1" /> Invite sent
                    </span>
                  ) : (
                    <span className="badge-red text-xs shrink-0">Email failed</span>
                  ))}
              </div>

              {!r.inviteSent && r.inviteError && (
                <p className="text-xs text-red-600 mt-1.5">{r.inviteError}</p>
              )}

              <div className="flex items-center gap-2 mt-2.5">
                <input
                  readOnly
                  value={r.joinUrl}
                  className="input text-xs py-1.5 font-mono bg-slate-50"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <button
                  type="button"
                  onClick={() => copy(r.joinUrl)}
                  className="btn-secondary text-xs py-1.5 px-3 shrink-0"
                >
                  <Copy size={13} /> Copy
                </button>
              </div>
            </div>
          ))}

          <div className="flex justify-end pt-2">
            <button onClick={onClose} className="btn-primary">
              Done
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={isWritten ? "Assign written case study" : "Schedule interview"}
      subtitle={
        isWritten
          ? `${round.name} · ${round.questionCount} question(s) · ${round.durationMinutes} minutes to answer`
          : `${round.name} · ${round.durationMinutes} minutes`
      }
      size="max-w-2xl"
    >
      <form onSubmit={onSubmit} className="space-y-5">
        {applicants.length === 0 ? (
          <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 flex gap-2.5">
            <TriangleAlert size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <p className="text-sm text-amber-900">
              This job has no applicants yet. Add applicants on the Applicants tab first.
            </p>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="label mb-0">
                Applicants <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={() =>
                  setSelected(
                    selected.length === applicants.length ? [] : applicants.map((a) => a.applicantId)
                  )
                }
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                {selected.length === applicants.length ? "Clear all" : "Select all"}
              </button>
            </div>

            <div className="max-h-60 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 scrollbar-thin">
              {applicants.map((a) => (
                <label
                  key={a.applicantId}
                  className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-slate-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(a.applicantId)}
                    onChange={() => toggle(a.applicantId)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-slate-900 truncate">{a.name}</div>
                    <div className="text-xs text-slate-400 truncate">{a.email}</div>
                  </div>
                  {a.relevancyScore !== null && (
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        a.relevancyScore >= 70
                          ? "text-emerald-600"
                          : a.relevancyScore >= 40
                            ? "text-amber-600"
                            : "text-red-600"
                      }`}
                    >
                      {a.relevancyScore.toFixed(0)}%
                    </span>
                  )}
                  {a.interviewCount > 0 && (
                    <span className="badge-gray text-xs shrink-0">
                      {a.interviewCount} prior
                    </span>
                  )}
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">
              Interview date &amp; time <span className="text-red-500">*</span>
            </label>
            <input
              type="datetime-local"
              className="input"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="label">
              Link valid for <span className="text-red-500">*</span>
            </label>
            <select
              className="input"
              value={validityHours}
              onChange={(e) => setValidityHours(Number(e.target.value))}
            >
              <option value={24}>24 hours after the slot</option>
              <option value={48}>2 days after the slot</option>
              <option value={72}>3 days after the slot</option>
              <option value={168}>1 week after the slot</option>
              <option value={336}>2 weeks after the slot</option>
            </select>
          </div>
        </div>

        {isWritten && (
          <div className="rounded-lg bg-violet-50 border border-violet-100 px-4 py-3 text-xs text-violet-900/80">
            Each candidate gets their own case-study questions, generated from the JD, this
            round&apos;s skills and their resume. You can review and edit them on the interview
            page before the candidate starts; otherwise they are generated when the candidate
            opens the round.
          </div>
        )}

        {!isWritten && (
        <div>
          <label className="label">AI interviewer</label>
          <select
            className="input"
            value={aiInterviewerId}
            onChange={(e) => setAiInterviewerId(e.target.value)}
          >
            <option value="">
              {round.aiInterviewer
                ? `Use the round default (${round.aiInterviewer.name})`
                : "Select an interviewer"}
            </option>
            {interviewers.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} — {i.headline} ({INTERVIEWER_STYLE_CONFIG[i.style].label})
              </option>
            ))}
          </select>
          {needsInterviewer && (
            <p className="text-xs text-amber-600 mt-1">
              This round has no interviewer assigned, so you must pick one here.
            </p>
          )}
        </div>
        )}

        {laterRounds.length > 0 && (
          <label className="flex items-start gap-2.5 cursor-pointer rounded-lg border border-indigo-100 bg-indigo-50/50 px-3.5 py-3">
            <input
              type="checkbox"
              checked={includeLater}
              onChange={(e) => setIncludeLater(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="text-sm text-slate-700">
              Also assign the later rounds — one link for the candidate
              <span className="block text-xs text-slate-500 mt-0.5">
                {laterRounds
                  .map((r) => `${r.name} (${ROUND_TYPE_CONFIG[r.type].short})`)
                  .join(" · ")}
                . The candidate gets a single email and link, and moves to the next round
                automatically as each one finishes.
              </span>
              {laterNeedsInterviewer && (
                <span className="block text-xs text-amber-600 mt-1">
                  A later AI round has no interviewer assigned — set one on that round first.
                </span>
              )}
            </span>
          </label>
        )}

        <label className="flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={sendInvite}
            onChange={(e) => setSendInvite(e.target.checked)}
            className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span className="text-sm text-slate-700">
            Email the invite now
            <span className="block text-xs text-slate-400">
              Leave unchecked to schedule quietly and copy the links yourself.
            </span>
          </span>
        </label>

        <div
          className={`rounded-lg border px-4 py-3 ${
            notEnoughCredits
              ? "bg-red-50 border-red-200"
              : "bg-slate-50 border-slate-200"
          }`}
        >
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-600">
              {selected.length} candidate(s) × {assignedRounds.length} round(s) ·{" "}
              {creditsEach.toFixed(2)} credits each
            </span>
            <span className="font-semibold text-slate-900">{creditsTotal.toFixed(2)} credits</span>
          </div>
          <div className="flex items-center justify-between text-xs mt-1.5">
            <span className="text-slate-400">Available balance</span>
            <span className={notEnoughCredits ? "text-red-600 font-semibold" : "text-slate-500"}>
              {unlimitedCredits ? "Unlimited" : `${creditBalance.toFixed(2)} credits`}
            </span>
          </div>

          {notEnoughCredits && (
            <p className="text-xs text-red-700 mt-2 flex items-start gap-1.5">
              <AlertTriangle size={13} className="shrink-0 mt-0.5" />
              Not enough credits. Buy more under Subscription, or select fewer applicants.
            </p>
          )}
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
          <button type="button" onClick={onClose} disabled={saving} className="btn-secondary">
            Cancel
          </button>
          <button
            type="submit"
            disabled={
              saving ||
              selected.length === 0 ||
              notEnoughCredits ||
              needsInterviewer ||
              laterNeedsInterviewer
            }
            className="btn-primary"
          >
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Scheduling…
              </>
            ) : (
              `Schedule ${selected.length || ""} interview${selected.length === 1 ? "" : "s"}`
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
