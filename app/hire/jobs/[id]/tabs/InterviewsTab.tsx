"use client";

import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  Check,
  FileText,
  Info,
  Link as LinkIcon,
  Loader2,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { INTERVIEW_STATUS_BADGE, RECOMMENDATION_BADGE } from "@/types/interview";
import { copyText, CopyButton } from "../../../_components/CopyField";
import type { InterviewView } from "../types";

export default function InterviewsTab({ interviews }: { interviews: InterviewView[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function copyLink(interview: InterviewView) {
    const ok = await copyText(interview.joinUrl);
    if (!ok) {
      toast.error("Could not copy. Open the invite log below and copy it manually.");
      return;
    }
    setCopiedId(interview.id);
    toast.success(`Join link copied for ${interview.applicantName}`);
    setTimeout(() => setCopiedId(null), 2000);
  }

  const filtered = query.trim()
    ? interviews.filter(
        (i) =>
          i.applicantName.toLowerCase().includes(query.trim().toLowerCase()) ||
          i.applicantEmail.toLowerCase().includes(query.trim().toLowerCase())
      )
    : interviews;

  async function resend(interview: InterviewView) {
    const expired = new Date(interview.expiresAt) < new Date();

    if (
      expired &&
      !confirm(
        "This link has expired. Resending will issue a fresh link valid for 3 more days and invalidate the old one. Continue?"
      )
    ) {
      return;
    }

    setBusyId(interview.id);
    try {
      const res = await fetch(`/api/hire/interviews/${interview.id}/resend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(expired ? { extendHours: 72 } : {}),
      });

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not resend the invite");
        return;
      }

      toast.success(`Invite resent to ${interview.applicantEmail}`);
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function cancel(interview: InterviewView) {
    if (!confirm(`Cancel the interview for ${interview.applicantName}? Their link stops working.`)) {
      return;
    }

    setBusyId(interview.id);
    try {
      const res = await fetch(`/api/hire/interviews/${interview.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CANCELLED" }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not cancel the interview");
        return;
      }

      toast.success("Interview cancelled");
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="relative max-w-sm mb-4">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by applicant…"
          className="input pl-8 text-sm py-2"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="py-14 text-center">
          <FileText size={30} className="mx-auto text-slate-300 mb-3" />
          <p className="text-slate-500 font-medium">
            {query ? "No interviews match your search." : "No interviews scheduled yet."}
          </p>
          {!query && (
            <p className="text-sm text-slate-400 mt-1">
              Use &quot;Schedule interview&quot; on the Rounds tab to invite applicants.
            </p>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                {["Applicant", "Round", "Status", "Recommendation", "Interview date", "Invite log", ""].map(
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
              {filtered.map((i) => {
                const rec = i.recommendation ? RECOMMENDATION_BADGE[i.recommendation] : null;
                const expired = new Date(i.expiresAt) < new Date();
                const canAct = ["SCHEDULED", "EXPIRED", "NO_SHOW"].includes(i.status);
                const isOpen = expanded === i.id;

                return (
                  <Fragment key={i.id}>
                    <tr className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-900">{i.applicantName}</div>
                        <div className="text-xs text-slate-400">{i.applicantEmail}</div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">
                        {i.roundName}
                        {i.roundType === "WRITTEN" && (
                          <span className="ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold bg-violet-50 text-violet-700">
                            Written
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={`${INTERVIEW_STATUS_BADGE[i.status]} text-xs`}>
                          {i.status.charAt(0) + i.status.slice(1).toLowerCase().replace("_", " ")}
                        </span>
                        {expired && i.status === "SCHEDULED" && (
                          <div className="text-xs text-amber-600 mt-1">Link expired</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        {rec ? (
                          <span
                            className={`text-xs font-semibold px-2 py-0.5 rounded-full ${rec.className}`}
                          >
                            {rec.label}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                        {format(new Date(i.scheduledAt), "dd/MM/yyyy, h:mm a")}
                      </td>
                      <td className="px-4 py-3.5">
                        <button
                          onClick={() => setExpanded(isOpen ? null : i.id)}
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                          aria-label="Show invite log"
                        >
                          <Info size={15} />
                        </button>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1">
                          {canAct && !expired && (
                            <button
                              onClick={() => void copyLink(i)}
                              title="Copy the candidate's join link"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 transition-colors"
                            >
                              {copiedId === i.id ? (
                                <Check size={15} className="text-emerald-600" />
                              ) : (
                                <LinkIcon size={15} />
                              )}
                            </button>
                          )}
                          {canAct && (
                            <>
                              <button
                                onClick={() => resend(i)}
                                disabled={busyId === i.id}
                                title={expired ? "Issue a fresh link and resend" : "Resend invite"}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 transition-colors disabled:opacity-50"
                              >
                                {busyId === i.id ? (
                                  <Loader2 size={15} className="animate-spin" />
                                ) : (
                                  <RefreshCw size={15} />
                                )}
                              </button>
                              <button
                                onClick={() => cancel(i)}
                                disabled={busyId === i.id}
                                title="Cancel interview"
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-50"
                              >
                                <XCircle size={15} />
                              </button>
                            </>
                          )}
                          {i.status === "COMPLETED" && (
                            <a
                              href={`/hire/interviews/${i.id}`}
                              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
                            >
                              View report
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>

                    {isOpen && (
                      <tr className="bg-slate-50/60">
                        <td colSpan={7} className="px-4 py-3.5">
                          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                            Invite log
                          </div>
                          {i.inviteLogs.length === 0 ? (
                            <p className="text-sm text-slate-400">
                              No invite has been emailed for this interview.
                            </p>
                          ) : (
                            <div className="space-y-1.5">
                              {i.inviteLogs.map((log) => (
                                <div
                                  key={log.id}
                                  className="flex flex-wrap items-center gap-2 text-xs"
                                >
                                  <span
                                    className={
                                      log.status === "SENT"
                                        ? "badge-green text-xs"
                                        : "badge-red text-xs"
                                    }
                                  >
                                    {log.status === "SENT" ? "Sent" : "Failed"}
                                  </span>
                                  <span className="text-slate-600">{log.toAddress}</span>
                                  <span className="text-slate-400">
                                    {format(new Date(log.sentAt), "dd/MM/yyyy, h:mm:ss a")}
                                  </span>
                                  {log.error && (
                                    <span className="text-red-600">— {log.error}</span>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                          {canAct && (
                            <div className="mt-3.5 pt-3 border-t border-slate-200">
                              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
                                Candidate join link
                              </div>
                              <div className="flex items-center gap-2">
                                <input
                                  readOnly
                                  value={i.joinUrl}
                                  onFocus={(e) => e.currentTarget.select()}
                                  className="input text-xs py-1.5 font-mono bg-white"
                                />
                                <CopyButton value={i.joinUrl} disabled={expired} />
                              </div>
                              {expired && (
                                <p className="text-xs text-amber-600 mt-1.5">
                                  This link has expired. Use Resend to issue a fresh one — the old
                                  link stops working.
                                </p>
                              )}
                            </div>
                          )}

                          <div className="text-xs text-slate-400 mt-2.5">
                            Link valid until {format(new Date(i.expiresAt), "d MMM yyyy, h:mm a")}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
