"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import type { WrittenTelemetry } from "@/types/interview";
import NextRoundCta from "@/app/_components/NextRoundCta";

interface Props {
  token: string;
  alreadyStarted: boolean;
  candidateName: string;
  orgName: string;
  jobTitle: string;
  roundName: string;
  durationMinutes: number;
  questionCount: number;
  deadline: string | null;
}

interface Question {
  id: string;
  title: string;
  scenario: string;
  tasks: string[];
  skill: string;
}

interface AnswerState {
  text: string;
  fileName: string | null;
  fileWordCount: number | null;
}

type Phase = "intro" | "loading" | "answering" | "submitting" | "done";

const AUTOSAVE_MS = 15_000;

function emptyTelemetry(): WrittenTelemetry {
  return {
    typedChars: 0,
    pastedChars: 0,
    pasteCount: 0,
    largestPaste: 0,
    keystrokes: 0,
    activeSeconds: 0,
    secondsToFirstInput: null,
  };
}

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export default function WrittenClient(props: Props) {
  const { token } = props;
  const [phase, setPhase] = useState<Phase>("intro");
  const [agreed, setAgreed] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, AnswerState>>({});
  const [current, setCurrent] = useState(0);
  const [deadline, setDeadline] = useState<number | null>(
    props.deadline ? new Date(props.deadline).getTime() : null
  );
  const [now, setNow] = useState(() => Date.now());
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const telemetryRef = useRef<Record<string, WrittenTelemetry>>({});
  const openedAtRef = useRef<Record<string, number>>({});
  const dirtyRef = useRef(false);
  const answersRef = useRef(answers);
  const submittingRef = useRef(false);
  const currentIdRef = useRef<string | null>(null);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const currentQuestion = questions[current];
  currentIdRef.current = currentQuestion?.id ?? null;

  // ─── Start / resume ────────────────────────────────────────────────────────
  async function start() {
    setPhase("loading");
    try {
      const res = await fetch(`/api/written/${token}/start`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not open the round");
        setPhase("intro");
        return;
      }
      setQuestions(body.questions);
      const initial: Record<string, AnswerState> = {};
      for (const q of body.questions as Question[]) {
        const a = (body.answers as { questionId: string; text: string; fileName: string | null; fileWordCount: number | null }[]).find(
          (x) => x.questionId === q.id
        );
        initial[q.id] = { text: a?.text ?? "", fileName: a?.fileName ?? null, fileWordCount: a?.fileWordCount ?? null };
        telemetryRef.current[q.id] ??= emptyTelemetry();
      }
      setAnswers(initial);
      setDeadline(body.deadline ? new Date(body.deadline).getTime() : null);
      setPhase("answering");
    } catch {
      toast.error("Network error. Please try again.");
      setPhase("intro");
    }
  }

  // ─── Saving ────────────────────────────────────────────────────────────────
  const save = useCallback(
    async (force = false) => {
      if (!force && !dirtyRef.current) return true;
      dirtyRef.current = false;
      setSaveState("saving");
      try {
        const res = await fetch(`/api/written/${token}/save`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            answers: Object.entries(answersRef.current).map(([questionId, a]) => ({
              questionId,
              text: a.text,
            })),
            telemetry: telemetryRef.current,
          }),
          keepalive: true,
        });
        if (!res.ok) throw new Error();
        setSaveState("saved");
        return true;
      } catch {
        dirtyRef.current = true;
        setSaveState("error");
        return false;
      }
    },
    [token]
  );

  useEffect(() => {
    if (phase !== "answering") return;
    const id = setInterval(() => save(), AUTOSAVE_MS);
    return () => clearInterval(id);
  }, [phase, save]);

  // ─── Submit ────────────────────────────────────────────────────────────────
  const submit = useCallback(
    async (auto = false) => {
      if (submittingRef.current) return;
      if (!auto) {
        const unanswered = questions.filter(
          (q) => !answersRef.current[q.id]?.text.trim() && !answersRef.current[q.id]?.fileName
        ).length;
        const msg =
          unanswered > 0
            ? `${unanswered} question(s) have no answer yet. Submit anyway? You cannot change answers after submitting.`
            : "Submit your answers? You cannot change them after submitting.";
        if (!confirm(msg)) return;
      }
      submittingRef.current = true;
      setPhase("submitting");
      await save(true);
      try {
        await fetch(`/api/written/${token}/submit`, { method: "POST" });
      } catch {
        // The server auto-submits saved answers when the time runs out anyway.
      }
      setPhase("done");
    },
    [questions, save, token]
  );

  // ─── Clock, active time, time-up ───────────────────────────────────────────
  useEffect(() => {
    if (phase !== "answering") return;
    const id = setInterval(() => {
      setNow(Date.now());
      const qid = currentIdRef.current;
      if (qid && document.visibilityState === "visible") {
        (telemetryRef.current[qid] ??= emptyTelemetry()).activeSeconds += 1;
      }
    }, 1000);
    return () => clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (phase === "answering" && deadline && now >= deadline) {
      toast.info("Time is up — submitting your answers.");
      submit(true);
    }
  }, [now, deadline, phase, submit]);

  // Record when each question was first opened, for time-to-first-input.
  useEffect(() => {
    if (currentQuestion && !openedAtRef.current[currentQuestion.id]) {
      openedAtRef.current[currentQuestion.id] = Date.now();
    }
  }, [currentQuestion]);

  // ─── Browser monitoring ────────────────────────────────────────────────────
  useEffect(() => {
    if (phase !== "answering") return;
    let last = 0;
    async function report(type: string, detail: string) {
      if (Date.now() - last < 3000) return;
      last = Date.now();
      setWarning("Leaving this page is recorded in your report.");
      setTimeout(() => setWarning(null), 6000);
      try {
        await fetch(`/api/live/${token}/proctor`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type, detail }),
          keepalive: true,
        });
      } catch {
        // Best effort only.
      }
    }
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        report("TAB_SWITCH", "Candidate switched away from the written round tab");
        save();
      }
    };
    const onBlur = () => {
      if (document.visibilityState === "visible") report("WINDOW_BLUR", "Written round window lost focus");
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      save(true);
      e.preventDefault();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [phase, save, token]);

  // ─── Editing ───────────────────────────────────────────────────────────────
  function markFirstInput(qid: string) {
    const t = (telemetryRef.current[qid] ??= emptyTelemetry());
    if (t.secondsToFirstInput === null) {
      const opened = openedAtRef.current[qid] ?? Date.now();
      t.secondsToFirstInput = Math.round((Date.now() - opened) / 1000);
    }
  }

  function onChange(qid: string, value: string, previous: string) {
    const t = (telemetryRef.current[qid] ??= emptyTelemetry());
    const delta = value.length - previous.length;
    // Pastes are counted in onPaste; only count growth that came from typing.
    if (delta > 0 && delta <= 3) t.typedChars += delta;
    setAnswers((prev) => ({ ...prev, [qid]: { ...prev[qid], text: value } }));
    dirtyRef.current = true;
  }

  function onPaste(qid: string, e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const len = e.clipboardData.getData("text").length;
    const t = (telemetryRef.current[qid] ??= emptyTelemetry());
    markFirstInput(qid);
    t.pasteCount += 1;
    t.pastedChars += len;
    t.largestPaste = Math.max(t.largestPaste, len);
  }

  function onKeyDown(qid: string, e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key.length === 1 || e.key === "Enter" || e.key === "Backspace") {
      markFirstInput(qid);
      (telemetryRef.current[qid] ??= emptyTelemetry()).keystrokes += 1;
    }
  }

  async function upload(qid: string, file: File) {
    markFirstInput(qid);
    setUploadingId(qid);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("questionId", qid);
      const res = await fetch(`/api/written/${token}/upload`, { method: "POST", body: fd });
      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Upload failed");
        return;
      }
      setAnswers((prev) => ({
        ...prev,
        [qid]: { ...prev[qid], fileName: body.fileName, fileWordCount: body.wordCount },
      }));
      toast.success(`${body.fileName} attached (${body.wordCount} words)`);
    } catch {
      toast.error("Network error during upload");
    } finally {
      setUploadingId(null);
    }
  }

  async function removeFile(qid: string) {
    setUploadingId(qid);
    try {
      await fetch(`/api/written/${token}/upload?questionId=${encodeURIComponent(qid)}`, { method: "DELETE" });
      setAnswers((prev) => ({ ...prev, [qid]: { ...prev[qid], fileName: null, fileWordCount: null } }));
    } finally {
      setUploadingId(null);
    }
  }

  // ─── Views ─────────────────────────────────────────────────────────────────
  if (phase === "done") {
    return (
      <Centered>
        <div className="card p-8 text-center">
          <CheckCircle2 size={36} className="mx-auto mb-4 text-emerald-500" />
          <h1 className="text-lg font-bold text-slate-900">Answers submitted</h1>
          <p className="text-sm text-slate-500 mt-2 leading-relaxed">
            Thank you, {props.candidateName.split(" ")[0]}. {props.orgName}&apos;s hiring team will
            review your answers and get in touch about the next step.
          </p>
          <NextRoundCta token={token} />
        </div>
      </Centered>
    );
  }

  if (phase === "intro" || phase === "loading") {
    return (
      <Centered wide>
        <div className="card p-7">
          <div className="text-xs uppercase tracking-wide text-slate-400">{props.orgName}</div>
          <h1 className="text-xl font-bold text-slate-900 mt-1">
            {props.roundName} · {props.jobTitle}
          </h1>
          <div className="flex flex-wrap gap-4 mt-3 text-sm text-slate-600">
            <span className="flex items-center gap-1.5">
              <FileText size={15} /> {props.questionCount} case-study question{props.questionCount === 1 ? "" : "s"}
            </span>
            <span className="flex items-center gap-1.5">
              <Clock size={15} /> {props.durationMinutes} minutes once you start
            </span>
          </div>

          <ul className="mt-5 space-y-2 text-sm text-slate-700 list-disc pl-5">
            <li>The questions are written for this role and for the experience on your resume.</li>
            <li>
              Type your answer, paste it from your own draft, or upload a PDF / Word (.docx) document
              for each question. Diagrams can be described in text.
            </li>
            <li>Answers save automatically. The timer keeps running if you close the page.</li>
            <li>When the timer ends, whatever you have saved is submitted automatically.</li>
          </ul>

          <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex gap-2.5">
            <ShieldCheck size={18} className="shrink-0 mt-0.5" />
            <div>
              <strong>Your own work only.</strong> Using ChatGPT, Copilot, Gemini or any other AI tool
              to write your answers is not allowed. Every submission is analysed for AI-generated
              content and compared with your interview answers, and this directly affects your score.
              Leaving this tab is recorded.
            </div>
          </div>

          <label className="flex items-start gap-2.5 mt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="text-sm text-slate-700">
              I confirm my answers will be my own work, written without AI tools.
            </span>
          </label>

          <button
            onClick={start}
            disabled={!agreed || phase === "loading"}
            className="btn-primary w-full mt-5 justify-center"
          >
            {phase === "loading" ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Preparing your questions… (up to a minute)
              </>
            ) : props.alreadyStarted ? (
              "Resume the round"
            ) : (
              "Start the round"
            )}
          </button>
        </div>
      </Centered>
    );
  }

  const remaining = deadline ? deadline - now : null;
  const lowTime = remaining !== null && remaining < 5 * 60 * 1000;
  const answer = currentQuestion ? answers[currentQuestion.id] : null;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Image src="/rlai-logo.png" alt="RLAI" width={52} height={27} className="object-contain" unoptimized />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate">{props.jobTitle}</div>
              <div className="text-xs text-slate-400 truncate">{props.roundName}</div>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-400 hidden sm:inline">
              {saveState === "saving"
                ? "Saving…"
                : saveState === "saved"
                  ? "All changes saved"
                  : saveState === "error"
                    ? "Offline — retrying"
                    : ""}
            </span>
            {remaining !== null && (
              <span
                className={`font-mono text-sm font-bold px-2.5 py-1 rounded-lg ${
                  lowTime ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-700"
                }`}
              >
                <Clock size={13} className="inline mr-1 -mt-0.5" />
                {formatRemaining(remaining)}
              </span>
            )}
            <button
              onClick={() => submit(false)}
              disabled={phase === "submitting"}
              className="btn-primary text-sm py-2"
            >
              {phase === "submitting" ? (
                <>
                  <Loader2 size={15} className="animate-spin" /> Submitting…
                </>
              ) : (
                "Submit"
              )}
            </button>
          </div>
        </div>
      </header>

      {warning && (
        <div className="max-w-5xl mx-auto px-4 mt-3">
          <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-2 text-sm text-amber-900 flex items-center gap-2">
            <AlertTriangle size={15} /> {warning}
          </div>
        </div>
      )}

      <div className="max-w-5xl mx-auto px-4 py-5">
        <div className="flex gap-2 mb-4 overflow-x-auto">
          {questions.map((q, i) => {
            const a = answers[q.id];
            const done = !!a?.text.trim() || !!a?.fileName;
            return (
              <button
                key={q.id}
                onClick={() => {
                  save();
                  setCurrent(i);
                }}
                className={`shrink-0 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors ${
                  i === current
                    ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                Question {i + 1} {done && <CheckCircle2 size={13} className="inline ml-1 text-emerald-500 -mt-0.5" />}
              </button>
            );
          })}
        </div>

        {currentQuestion && answer && (
          <div className="grid lg:grid-cols-5 gap-5">
            <div className="lg:col-span-2 card p-5 h-fit lg:sticky lg:top-20">
              <div className="text-xs uppercase tracking-wide text-slate-400">
                Question {current + 1} of {questions.length}
              </div>
              <h2 className="text-lg font-bold text-slate-900 mt-1">{currentQuestion.title}</h2>
              <div className="text-sm text-slate-700 mt-3 whitespace-pre-line leading-relaxed">
                {currentQuestion.scenario}
              </div>
              <div className="mt-4">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
                  Your tasks
                </div>
                <ol className="list-decimal pl-5 space-y-1.5 text-sm text-slate-800">
                  {currentQuestion.tasks.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="lg:col-span-3 space-y-4">
              <div className="card p-4">
                <label className="label">Your answer</label>
                <textarea
                  className="input text-sm leading-relaxed min-h-[360px]"
                  value={answer.text}
                  onChange={(e) => onChange(currentQuestion.id, e.target.value, answer.text)}
                  onPaste={(e) => onPaste(currentQuestion.id, e)}
                  onKeyDown={(e) => onKeyDown(currentQuestion.id, e)}
                  placeholder="Explain your approach, the choices you would make and why, the trade-offs, and what you have seen go wrong in practice. Draw on your own projects where you can."
                  maxLength={30000}
                  spellCheck
                />
                <div className="text-xs text-slate-400 mt-1 text-right">
                  {answer.text.trim().split(/\s+/).filter(Boolean).length} words
                </div>
              </div>

              <div className="card p-4">
                <div className="text-sm font-medium text-slate-800 mb-2">Or attach a document</div>
                {answer.fileName ? (
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText size={16} className="text-emerald-600 shrink-0" />
                      <span className="text-sm text-emerald-900 truncate">{answer.fileName}</span>
                      {answer.fileWordCount !== null && (
                        <span className="text-xs text-emerald-700 shrink-0">{answer.fileWordCount} words</span>
                      )}
                    </div>
                    <button
                      onClick={() => removeFile(currentQuestion.id)}
                      disabled={uploadingId === currentQuestion.id}
                      className="text-slate-400 hover:text-red-600"
                      aria-label="Remove document"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-200 px-4 py-5 text-sm text-slate-500 hover:border-indigo-300 hover:text-indigo-600 cursor-pointer">
                    {uploadingId === currentQuestion.id ? (
                      <>
                        <Loader2 size={16} className="animate-spin" /> Uploading…
                      </>
                    ) : (
                      <>
                        <Upload size={16} /> Upload PDF, Word (.docx) or text — max 5 MB
                      </>
                    )}
                    <input
                      type="file"
                      className="hidden"
                      accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                      disabled={uploadingId !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) upload(currentQuestion.id, f);
                      }}
                    />
                  </label>
                )}
                <p className="text-xs text-slate-400 mt-2">
                  If you add both, the typed answer and the document are evaluated together.
                </p>
              </div>

              <div className="flex justify-between">
                <button
                  onClick={() => {
                    save();
                    setCurrent((c) => Math.max(0, c - 1));
                  }}
                  disabled={current === 0}
                  className="btn-secondary text-sm"
                >
                  Previous
                </button>
                {current < questions.length - 1 ? (
                  <button
                    onClick={() => {
                      save();
                      setCurrent((c) => c + 1);
                    }}
                    className="btn-primary text-sm"
                  >
                    Next question
                  </button>
                ) : (
                  <button onClick={() => submit(false)} className="btn-primary text-sm">
                    Review &amp; submit
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Centered({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-12">
      <div className={`w-full ${wide ? "max-w-xl" : "max-w-md"}`}>
        <div className="flex items-center justify-center gap-2.5 mb-8">
          <Image src="/rlai-logo.png" alt="RLAI" width={72} height={37} className="object-contain" unoptimized />
          <div>
            <div className="text-base font-bold text-slate-900 leading-none">Written case study</div>
            <div className="text-xs text-slate-400 mt-0.5">by RLAI TechEval</div>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
