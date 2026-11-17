"use client";

import { Fragment, useState } from "react";
import { formatDistanceToNowStrict } from "date-fns";
import Link from "next/link";
import { FileBarChart, FileText, Plus, Search, Users } from "lucide-react";
import { HR_DECISION_CONFIG } from "@/types/interview";
import AddApplicantModal from "../modals/AddApplicantModal";
import type { ApplicantView, JobView } from "../types";

interface Props {
  job: JobView;
  applicants: ApplicantView[];
}

function relevancyTone(score: number): { bar: string; text: string } {
  if (score >= 70) return { bar: "bg-emerald-500", text: "text-emerald-600" };
  if (score >= 40) return { bar: "bg-amber-500", text: "text-amber-600" };
  return { bar: "bg-red-500", text: "text-red-600" };
}

export default function ApplicantsTab({ job, applicants }: Props) {
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const filtered = query.trim()
    ? applicants.filter(
        (a) =>
          a.name.toLowerCase().includes(query.trim().toLowerCase()) ||
          a.email.toLowerCase().includes(query.trim().toLowerCase())
      )
    : applicants;

  return (
    <>
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-52 max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or email…"
            className="input pl-8 text-sm py-2"
          />
        </div>
        <button onClick={() => setAddOpen(true)} className="btn-primary text-sm py-2 shrink-0">
          <Plus size={15} /> Add applicant
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="py-14 text-center">
          <Users size={30} className="mx-auto text-slate-300 mb-3" />
          <p className="text-slate-500 font-medium">
            {query ? "No applicants match your search." : "No applicants yet."}
          </p>
          {!query && (
            <p className="text-sm text-slate-400 mt-1">
              Upload a resume and we&apos;ll extract the details and score the fit automatically.
            </p>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                {["Applicant name", "Email", "Contact number", "Resume relevancy", "Interviews", "HR decision", ""].map(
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
              {filtered.map((a) => {
                const tone = a.relevancyScore !== null ? relevancyTone(a.relevancyScore) : null;
                const isOpen = expanded === a.applicantId;

                return (
                  <Fragment key={a.applicantId}>
                    <tr className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3.5">
                        <button
                          onClick={() => setExpanded(isOpen ? null : a.applicantId)}
                          className="font-medium text-slate-900 hover:text-indigo-600 text-left"
                        >
                          {isOpen ? "▾" : "▸"} {a.name}
                        </button>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">{a.email}</td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                        {a.phone ? `${a.countryCode} ${a.phone}` : "—"}
                      </td>
                      <td className="px-4 py-3.5">
                        {a.relevancyScore !== null && tone ? (
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${tone.bar}`}
                                style={{ width: `${a.relevancyScore}%` }}
                              />
                            </div>
                            <span className={`text-xs font-semibold ${tone.text}`}>
                              {a.relevancyScore.toFixed(0)}%
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">{a.interviewCount}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${HR_DECISION_CONFIG[a.hrDecision].className}`}>
                          {HR_DECISION_CONFIG[a.hrDecision].label}
                        </span>
                        <div className="text-xs text-slate-400 mt-1">
                          added {formatDistanceToNowStrict(new Date(a.appliedAt), { addSuffix: true })}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <Link
                          href={`/hire/candidates/${a.linkId}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 mr-3"
                        >
                          <FileBarChart size={13} /> Report
                        </Link>
                        {a.resumeUrl && (
                          <a
                            href={a.resumeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                          >
                            <FileText size={13} /> Resume
                          </a>
                        )}
                      </td>
                    </tr>

                    {isOpen && (
                      <tr className="bg-slate-50/60">
                        <td colSpan={7} className="px-4 py-3.5">
                          {a.relevancyNotes ? (
                            <div>
                              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">
                                Resume relevancy notes
                              </div>
                              <p className="text-sm text-slate-700">{a.relevancyNotes}</p>
                            </div>
                          ) : (
                            <p className="text-sm text-slate-400">
                              No relevancy analysis for this applicant. It is generated when a resume
                              is uploaded against this job.
                            </p>
                          )}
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

      <AddApplicantModal open={addOpen} onClose={() => setAddOpen(false)} job={job} />
    </>
  );
}
