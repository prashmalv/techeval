"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, RefreshCw, Save, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { WrittenQuestion } from "@/types/interview";

interface Props {
  interviewId: string;
  initialQuestions: WrittenQuestion[] | null;
  /** Questions can only change before the candidate starts. */
  editable: boolean;
  status: string;
}

export default function WrittenQuestionsPanel({ interviewId, initialQuestions, editable, status }: Props) {
  const router = useRouter();
  const [questions, setQuestions] = useState<WrittenQuestion[] | null>(initialQuestions);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<"generate" | "save" | "finalise" | null>(null);

  async function act(action: "generate" | "regenerate" | "finalise") {
    if (action === "regenerate" && !confirm("Replace these questions with a fresh set?")) return;
    setBusy(action === "finalise" ? "finalise" : "generate");
    try {
      const res = await fetch(`/api/hire/interviews/${interviewId}/written`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Action failed");
        return;
      }
      if (action === "finalise") {
        toast.success("Round submitted and evaluated");
        router.refresh();
        return;
      }
      setQuestions(body.questions);
      toast.success("Questions ready — review them below");
    } catch {
      toast.error("Network error");
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!questions) return;
    setBusy("save");
    try {
      const res = await fetch(`/api/hire/interviews/${interviewId}/written`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questions }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not save");
        return;
      }
      toast.success("Questions saved");
      setEditing(false);
    } finally {
      setBusy(null);
    }
  }

  function update(idx: number, patch: Partial<WrittenQuestion>) {
    setQuestions((prev) => prev && prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  }

  return (
    <div className="card p-6 mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Case-study questions</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {editable
              ? "Generated for this candidate from the JD, the round's skills and their resume. Review or edit before they start; if you skip this, they are generated when the candidate opens the round."
              : status === "IN_PROGRESS"
                ? "The candidate is answering now. Questions are locked."
                : "Questions are locked."}
          </p>
        </div>
        <div className="flex gap-2">
          {(status === "IN_PROGRESS" || status === "COMPLETED") && (
            <button onClick={() => act("finalise")} disabled={!!busy} className="btn-secondary text-xs py-1.5 px-3">
              {busy === "finalise" ? <Loader2 size={13} className="animate-spin" /> : null}
              {status === "COMPLETED" ? "Retry evaluation" : "Submit & evaluate now"}
            </button>
          )}
          {editable && !questions && (
            <button onClick={() => act("generate")} disabled={!!busy} className="btn-primary text-xs py-1.5 px-3">
              {busy === "generate" ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              Generate questions
            </button>
          )}
          {editable && questions && !editing && (
            <>
              <button onClick={() => setEditing(true)} className="btn-secondary text-xs py-1.5 px-3">
                <Pencil size={13} /> Edit
              </button>
              <button onClick={() => act("regenerate")} disabled={!!busy} className="btn-secondary text-xs py-1.5 px-3">
                {busy === "generate" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                Regenerate
              </button>
            </>
          )}
          {editing && (
            <button onClick={save} disabled={busy === "save"} className="btn-primary text-xs py-1.5 px-3">
              {busy === "save" ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save
            </button>
          )}
        </div>
      </div>

      {!questions ? (
        <p className="text-sm text-slate-400">No questions generated yet.</p>
      ) : (
        <div className="space-y-4">
          {questions.map((q, i) => (
            <div key={q.id} className="rounded-lg border border-slate-200 p-4">
              {editing ? (
                <div className="space-y-2.5">
                  <input className="input text-sm font-semibold" value={q.title} onChange={(e) => update(i, { title: e.target.value })} />
                  <textarea className="input text-sm" rows={6} value={q.scenario} onChange={(e) => update(i, { scenario: e.target.value })} />
                  <label className="label text-xs">Tasks (one per line)</label>
                  <textarea
                    className="input text-sm"
                    rows={3}
                    value={q.tasks.join("\n")}
                    onChange={(e) => update(i, { tasks: e.target.value.split("\n").filter((t) => t.trim()) })}
                  />
                  <label className="label text-xs">What a strong answer covers (hidden from candidate)</label>
                  <textarea className="input text-xs" rows={3} value={q.evaluationFocus} onChange={(e) => update(i, { evaluationFocus: e.target.value })} />
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="font-semibold text-slate-900 text-sm">
                      Q{i + 1}. {q.title}
                    </div>
                    <span className="badge-gray text-xs shrink-0">{q.skill}</span>
                  </div>
                  <p className="text-sm text-slate-700 mt-2 whitespace-pre-line">{q.scenario}</p>
                  <ol className="list-decimal pl-5 mt-2 text-sm text-slate-700 space-y-0.5">
                    {q.tasks.map((t, k) => (
                      <li key={k}>{t}</li>
                    ))}
                  </ol>
                  <div className="mt-3 rounded bg-slate-50 px-3 py-2 text-xs text-slate-500">
                    <strong className="text-slate-600">Evaluator focus (not shown to candidate):</strong> {q.evaluationFocus}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
