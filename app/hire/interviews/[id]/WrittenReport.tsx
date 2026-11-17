import { FileText, MessageSquareWarning, ShieldAlert } from "lucide-react";
import type {
  QuestionAnalysis,
  SkillScore,
  WrittenAnswer,
  WrittenQuestion,
  WrittenTelemetry,
} from "@/types/interview";

interface Props {
  contentScore: number | null;
  overallScore: number;
  communicationScore: number;
  aiUsageLikelihood: number | null;
  aiUsageAnalysis: string | null;
  aiUsageSignals: string[];
  consistencyNotes: string | null;
  suggestedCrossQuestions: string[];
  skillScores: SkillScore[];
  questionAnalysis: QuestionAnalysis[];
  strengths: string[];
  areasForGrowth: string[];
  questions: WrittenQuestion[];
  answers: (WrittenAnswer & { fileLink?: string | null })[];
  telemetry: Record<string, WrittenTelemetry>;
}

export function aiUsageBand(likelihood: number): { label: string; tone: string; bar: string } {
  if (likelihood >= 70) return { label: "High", tone: "text-red-700 bg-red-100", bar: "bg-red-500" };
  if (likelihood >= 40) return { label: "Medium", tone: "text-amber-700 bg-amber-100", bar: "bg-amber-500" };
  return { label: "Low", tone: "text-emerald-700 bg-emerald-100", bar: "bg-emerald-500" };
}

const VERDICT_TONE: Record<QuestionAnalysis["verdict"], string> = {
  STRONG: "bg-emerald-100 text-emerald-700",
  ADEQUATE: "bg-amber-100 text-amber-700",
  WEAK: "bg-red-100 text-red-700",
  NOT_ANSWERED: "bg-slate-200 text-slate-600",
};

export default function WrittenReport(props: Props) {
  const likelihood = props.aiUsageLikelihood ?? 0;
  const band = aiUsageBand(likelihood);
  const factor = likelihood >= 70 ? 40 : likelihood >= 40 ? 75 : 100;

  return (
    <div className="space-y-6">
      {/* Scores and AI usage */}
      <div className="grid md:grid-cols-3 gap-4">
        <div className="card p-5">
          <div className="text-xs uppercase tracking-wide text-slate-400">Final score</div>
          <div className="text-3xl font-bold text-slate-900 mt-1">
            {props.overallScore.toFixed(0)}
            <span className="text-base text-slate-400">/100</span>
          </div>
          <p className="text-xs text-slate-500 mt-1.5">
            Answer quality {props.contentScore?.toFixed(0) ?? "—"} × {factor}% authenticity weight
          </p>
        </div>
        <div className="card p-5">
          <div className="text-xs uppercase tracking-wide text-slate-400">AI usage likelihood</div>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-3xl font-bold text-slate-900">{likelihood.toFixed(0)}%</span>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${band.tone}`}>{band.label}</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 mt-2 overflow-hidden">
            <div className={`h-full ${band.bar}`} style={{ width: `${likelihood}%` }} />
          </div>
        </div>
        <div className="card p-5">
          <div className="text-xs uppercase tracking-wide text-slate-400">Written communication</div>
          <div className="text-3xl font-bold text-slate-900 mt-1">
            {props.communicationScore.toFixed(1)}
            <span className="text-base text-slate-400">/10</span>
          </div>
        </div>
      </div>

      <div className="card p-6">
        <div className="flex items-center gap-2 mb-3">
          <ShieldAlert size={17} className="text-indigo-600" />
          <h3 className="text-base font-semibold text-slate-900">Authenticity analysis</h3>
        </div>
        {props.aiUsageAnalysis && (
          <p className="text-sm text-slate-700 leading-relaxed">{props.aiUsageAnalysis}</p>
        )}
        {props.aiUsageSignals.length > 0 && (
          <ul className="mt-3 space-y-1.5 text-sm text-slate-700 list-disc pl-5">
            {props.aiUsageSignals.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        )}
        {props.consistencyNotes && (
          <div className="mt-4 rounded-lg bg-slate-50 px-4 py-3">
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">
              Consistency with AI interview &amp; resume
            </div>
            <p className="text-sm text-slate-700">{props.consistencyNotes}</p>
          </div>
        )}
        <p className="text-xs text-slate-400 mt-3">
          This is a likelihood, not proof. Scoring rule: below 40% counts in full, 40–69% at 75%,
          70% and above at 40% with the recommendation capped at Borderline. Settle doubtful cases
          with the cross-questions below.
        </p>
      </div>

      {props.suggestedCrossQuestions.length > 0 && (
        <div className="card p-6 border-l-4 border-l-violet-500">
          <div className="flex items-center gap-2 mb-3">
            <MessageSquareWarning size={17} className="text-violet-600" />
            <h3 className="text-base font-semibold text-slate-900">Cross-questions for the senior round</h3>
          </div>
          <ol className="list-decimal pl-5 space-y-1.5 text-sm text-slate-700">
            {props.suggestedCrossQuestions.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ol>
        </div>
      )}

      {/* Per-question */}
      <div className="card p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-4">Answers</h3>
        <div className="space-y-5">
          {props.questions.map((q, i) => {
            const analysis = props.questionAnalysis[i];
            const answer = props.answers.find((a) => a.questionId === q.id);
            const t = props.telemetry[q.id];
            return (
              <div key={q.id} className="rounded-lg border border-slate-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="font-semibold text-slate-900 text-sm">
                    Q{i + 1}. {q.title} <span className="font-normal text-slate-400">· {q.skill}</span>
                  </div>
                  {analysis && (
                    <div className="flex items-center gap-2">
                      {analysis.score !== undefined && (
                        <span className="text-sm font-bold text-slate-900">{analysis.score.toFixed(1)}/10</span>
                      )}
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${VERDICT_TONE[analysis.verdict]}`}>
                        {analysis.verdict.replace("_", " ").toLowerCase()}
                      </span>
                    </div>
                  )}
                </div>

                {analysis && (
                  <div className="mt-2 space-y-1.5 text-sm">
                    <p className="text-slate-700">{analysis.notes}</p>
                    {analysis.aiUsageNotes && (
                      <p className="text-slate-600">
                        <strong className="text-slate-700">Authenticity:</strong> {analysis.aiUsageNotes}
                      </p>
                    )}
                  </div>
                )}

                {t && (
                  <p className="text-xs text-slate-400 mt-2">
                    {t.keystrokes} keystrokes · {t.pastedChars} chars pasted in {t.pasteCount} paste(s)
                    {t.largestPaste > 0 ? ` (largest ${t.largestPaste})` : ""} · ~
                    {Math.round(t.activeSeconds / 60)} min on question
                    {t.secondsToFirstInput !== null ? ` · first input after ${t.secondsToFirstInput}s` : ""}
                  </p>
                )}

                <details className="mt-3">
                  <summary className="text-xs font-semibold text-indigo-600 cursor-pointer">
                    Show question &amp; candidate answer
                  </summary>
                  <div className="mt-2 space-y-3">
                    <p className="text-xs text-slate-500 whitespace-pre-line">{q.scenario}</p>
                    <div className="rounded bg-slate-50 px-3 py-2 text-sm text-slate-800 whitespace-pre-wrap">
                      {answer?.text?.trim() || <span className="text-slate-400">(no typed answer)</span>}
                    </div>
                    {answer?.fileName && (
                      <div className="text-sm">
                        <div className="flex items-center gap-2 text-slate-700">
                          <FileText size={14} />
                          {answer.fileLink ? (
                            <a href={answer.fileLink} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">
                              {answer.fileName}
                            </a>
                          ) : (
                            answer.fileName
                          )}
                          {answer.fileMeta && (
                            <span className="text-xs text-slate-400">
                              {answer.fileMeta.wordCount} words
                              {answer.fileMeta.totalEditingMinutes !== undefined
                                ? ` · ${answer.fileMeta.totalEditingMinutes} min editing time`
                                : ""}
                              {answer.fileMeta.application ? ` · ${answer.fileMeta.application}` : ""}
                            </span>
                          )}
                        </div>
                        {answer.fileText && (
                          <div className="mt-1.5 rounded bg-slate-50 px-3 py-2 text-xs text-slate-700 whitespace-pre-wrap max-h-80 overflow-y-auto">
                            {answer.fileText}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </details>
              </div>
            );
          })}
        </div>
      </div>

      {/* Skills and summary lists */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="card p-6">
          <h3 className="text-base font-semibold text-slate-900 mb-3">Skill scores</h3>
          <div className="space-y-3">
            {props.skillScores.map((s) => (
              <div key={`${s.kind}-${s.skill}`}>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-800">
                    {s.skill} {s.kind === "GOOD" && <span className="text-xs text-slate-400">(bonus)</span>}
                  </span>
                  <span className="font-semibold text-slate-900">{s.score.toFixed(1)}/10</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 mt-1 overflow-hidden">
                  <div className="h-full bg-indigo-500" style={{ width: `${s.score * 10}%` }} />
                </div>
                <p className="text-xs text-slate-500 mt-1">{s.notes}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="card p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900 mb-2">Strengths</h3>
            <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
              {props.strengths.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900 mb-2">Areas for growth</h3>
            <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
              {props.areasForGrowth.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
