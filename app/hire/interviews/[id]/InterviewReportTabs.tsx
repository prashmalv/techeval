"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Bot, CheckCircle2, CircleAlert, User } from "lucide-react";
import { cn } from "@/lib/cn";
import type { MessageRole, QuestionAnalysis, SkillScore } from "@/types/interview";

const TABS = [
  { id: "scores", label: "Score & criteria" },
  { id: "transcript", label: "Interview transcript" },
  { id: "analysis", label: "Interview Analysis" },
] as const;

type TabId = (typeof TABS)[number]["id"];

interface Message {
  id: string;
  role: MessageRole;
  content: string;
  spokenAt: string;
}

interface Props {
  skillScores: SkillScore[];
  questionAnalysis: QuestionAnalysis[];
  strengths: string[];
  areasForGrowth: string[];
  communicationScore: number;
  messages: Message[];
  interviewerName: string;
  candidateName: string;
}

const VERDICT_TONE: Record<QuestionAnalysis["verdict"], string> = {
  STRONG: "bg-emerald-100 text-emerald-700",
  ADEQUATE: "bg-amber-100 text-amber-700",
  WEAK: "bg-red-100 text-red-700",
  NOT_ANSWERED: "bg-slate-200 text-slate-600",
};

const VERDICT_LABEL: Record<QuestionAnalysis["verdict"], string> = {
  STRONG: "Strong",
  ADEQUATE: "Adequate",
  WEAK: "Weak",
  NOT_ANSWERED: "Not answered",
};

export default function InterviewReportTabs({
  skillScores,
  questionAnalysis,
  strengths,
  areasForGrowth,
  communicationScore,
  messages,
  interviewerName,
  candidateName,
}: Props) {
  const [tab, setTab] = useState<TabId>("scores");
  const [openQuestion, setOpenQuestion] = useState<number | null>(null);

  const mustHave = skillScores.filter((s) => s.kind === "MUST");
  const goodToHave = skillScores.filter((s) => s.kind === "GOOD");

  return (
    <div className="card">
      <div className="border-b border-slate-200 px-4 py-3">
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
        {tab === "scores" && (
          <>
            <h3 className="text-base font-semibold text-slate-900 mb-5">
              Evaluation criteria breakdown
            </h3>

            <div className="grid lg:grid-cols-2 gap-x-10 gap-y-6">
              <SkillColumn title="Must Have skills" skills={mustHave} />
              <SkillColumn title="Good To Have skills" skills={goodToHave} />
            </div>

            <div className="mt-6 rounded-lg bg-slate-50 px-4 py-3 flex items-center justify-between">
              <span className="text-sm text-slate-600">Communication</span>
              <span className="text-sm font-bold text-slate-900">
                {communicationScore.toFixed(1)}/10
              </span>
            </div>

            <div className="grid md:grid-cols-2 gap-5 mt-6">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-5">
                <h4 className="flex items-center gap-2 font-bold text-emerald-800 mb-3">
                  <CheckCircle2 size={17} /> Strengths
                </h4>
                {strengths.length === 0 ? (
                  <p className="text-sm text-emerald-800/70">None recorded.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {strengths.map((s, i) => (
                      <li key={i} className="text-sm text-emerald-900 flex gap-2">
                        <span className="text-emerald-500 shrink-0">•</span>
                        {s}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-xl bg-orange-50 border border-orange-200 p-5">
                <h4 className="flex items-center gap-2 font-bold text-orange-800 mb-3">
                  <CircleAlert size={17} /> Areas for Growth
                </h4>
                {areasForGrowth.length === 0 ? (
                  <p className="text-sm text-orange-800/70">None recorded.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {areasForGrowth.map((s, i) => (
                      <li key={i} className="text-sm text-orange-900 flex gap-2">
                        <span className="text-orange-500 shrink-0">•</span>
                        {s}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        )}

        {tab === "transcript" && (
          <>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">Conversation</h3>
              <span className="badge-gray text-xs">{messages.length} messages</span>
            </div>

            {messages.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">
                No transcript was recorded for this interview.
              </p>
            ) : (
              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1 scrollbar-thin">
                {messages
                  .filter((m) => m.role !== "SYSTEM")
                  .map((m) => {
                    const isCandidate = m.role === "CANDIDATE";
                    return (
                      <div
                        key={m.id}
                        className={cn("flex gap-2.5", isCandidate ? "justify-end" : "justify-start")}
                      >
                        {!isCandidate && (
                          <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                            <Bot size={14} className="text-slate-500" />
                          </div>
                        )}

                        <div
                          className={cn(
                            "max-w-[75%] rounded-2xl px-4 py-2.5",
                            isCandidate
                              ? "bg-indigo-600 text-white"
                              : "bg-white border border-slate-200 text-slate-800"
                          )}
                        >
                          <div
                            className={cn(
                              "flex items-center gap-2 text-xs mb-1",
                              isCandidate ? "text-indigo-200" : "text-slate-400"
                            )}
                          >
                            <span className="font-semibold">
                              {isCandidate ? candidateName : interviewerName}
                            </span>
                            <span>{format(new Date(m.spokenAt), "h:mm:ss a")}</span>
                          </div>
                          <p className="text-sm leading-relaxed whitespace-pre-wrap">{m.content}</p>
                        </div>

                        {isCandidate && (
                          <div className="w-7 h-7 rounded-full bg-indigo-100 flex items-center justify-center shrink-0">
                            <User size={14} className="text-indigo-600" />
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </>
        )}

        {tab === "analysis" && (
          <>
            {questionAnalysis.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">
                No question-level analysis is available.
              </p>
            ) : (
              <div className="space-y-4">
                {questionAnalysis.map((qa, i) => {
                  const isOpen = openQuestion === i;
                  return (
                    <div key={i} className="rounded-xl border border-slate-200 p-5">
                      <div className="text-sm font-bold text-slate-900">Question {i + 1}:</div>
                      <p className="text-sm text-slate-700 mt-1">{qa.question}</p>

                      <div className="text-sm font-bold text-slate-900 mt-3">Response:</div>
                      <p className="text-sm text-slate-600 mt-1">{qa.response || "—"}</p>

                      <button
                        onClick={() => setOpenQuestion(isOpen ? null : i)}
                        className={cn(
                          "mt-4 w-full flex items-center justify-between gap-3 rounded-lg px-4 py-2.5 text-sm transition-colors",
                          qa.verdict === "STRONG"
                            ? "bg-emerald-50 hover:bg-emerald-100"
                            : qa.verdict === "ADEQUATE"
                              ? "bg-amber-50 hover:bg-amber-100"
                              : "bg-red-50 hover:bg-red-100"
                        )}
                      >
                        <span className="flex items-center gap-2.5 font-medium text-slate-700">
                          Q/A Analysis
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${VERDICT_TONE[qa.verdict]}`}
                          >
                            {VERDICT_LABEL[qa.verdict]}
                          </span>
                        </span>
                        <span className="text-slate-400">{isOpen ? "▴" : "▾"}</span>
                      </button>

                      {isOpen && (
                        <p className="text-sm text-slate-700 leading-relaxed mt-3 px-1">
                          {qa.notes}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function SkillColumn({ title, skills }: { title: string; skills: SkillScore[] }) {
  return (
    <div>
      <h4 className="text-sm font-bold text-slate-900 mb-4">{title}</h4>

      {skills.length === 0 ? (
        <p className="text-sm text-slate-400">None defined for this round.</p>
      ) : (
        <div className="space-y-5">
          {skills.map((s) => (
            <div key={s.skill}>
              <div className="flex items-start justify-between gap-3">
                <div className="font-medium text-slate-900 text-sm">{s.skill}</div>
                <div className="text-sm font-bold text-emerald-700 shrink-0">
                  {s.score.toFixed(0)}/10
                </div>
              </div>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">{s.notes}</p>
              <div className="mt-2 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={cn(
                    "h-full rounded-full",
                    s.score >= 7
                      ? "bg-emerald-500"
                      : s.score >= 4
                        ? "bg-amber-500"
                        : s.score > 0
                          ? "bg-red-500"
                          : "bg-slate-300"
                  )}
                  style={{ width: `${Math.max(s.score * 10, 2)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
