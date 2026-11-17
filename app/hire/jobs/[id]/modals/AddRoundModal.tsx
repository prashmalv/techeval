"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import Modal from "../../../_components/Modal";
import TagInput from "../../../_components/TagInput";
import {
  INTERVIEWER_STYLE_CONFIG,
  MINUTES_PER_CREDIT,
  ROUND_TYPE_CONFIG,
  WRITTEN_ROUND_CREDITS,
  type RoundType,
} from "@/types/interview";
import type { InterviewerOption, JobView } from "../types";

interface Props {
  open: boolean;
  onClose: () => void;
  job: JobView;
  interviewers: InterviewerOption[];
  nextSequence: number;
}

const DURATION_OPTIONS = [10, 15, 20, 30, 45, 60];
/** Written rounds are answered at the candidate's pace, so they need longer windows. */
const WRITTEN_DURATION_OPTIONS = [30, 45, 60, 90, 120];

export default function AddRoundModal({ open, onClose, job, interviewers, nextSequence }: Props) {
  const router = useRouter();
  const [name, setName] = useState(
    nextSequence === 1 ? "AI technical interview" : "Written case study"
  );
  const [type, setType] = useState<RoundType>(nextSequence === 1 ? "AI_INTERVIEW" : "WRITTEN");
  const [durationMinutes, setDurationMinutes] = useState(nextSequence === 1 ? 15 : 60);
  const [questionCount, setQuestionCount] = useState(3);
  const [mustHaveSkills, setMustHaveSkills] = useState<string[]>([]);
  const [goodToHaveSkills, setGoodToHaveSkills] = useState<string[]>([]);
  const [questionGuidance, setQuestionGuidance] = useState("");
  const [aiInterviewerId, setAiInterviewerId] = useState(interviewers[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [suggesting, setSuggesting] = useState(false);

  async function suggest() {
    setSuggesting(true);
    try {
      const res = await fetch("/api/hire/ai/round-criteria", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: job.id, roundName: name, durationMinutes }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not suggest criteria");
        return;
      }

      setMustHaveSkills(body.mustHaveSkills ?? []);
      setGoodToHaveSkills(body.goodToHaveSkills ?? []);
      setQuestionGuidance(body.questionGuidance ?? "");
      toast.success("Criteria suggested — review before saving");
    } catch {
      toast.error("Network error while suggesting criteria");
    } finally {
      setSuggesting(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (mustHaveSkills.length === 0) {
      toast.error("Add at least one must-have skill");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/hire/jobs/${job.id}/rounds`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          type,
          questionCount,
          durationMinutes,
          mustHaveSkills,
          goodToHaveSkills,
          questionGuidance,
          aiInterviewerId: type === "WRITTEN" ? "" : aiInterviewerId,
        }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not create the round");
        return;
      }

      toast.success(`"${body.round.name}" added`);
      onClose();
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title="Add interview round"
      subtitle="Must-have skills become the scored criteria on the candidate's report."
      size="max-w-2xl"
    >
      <form onSubmit={onSubmit} className="space-y-5">
        <div>
          <label className="label">Round type</label>
          <div className="grid sm:grid-cols-2 gap-3">
            {(Object.keys(ROUND_TYPE_CONFIG) as RoundType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setType(t);
                  setDurationMinutes(t === "WRITTEN" ? 60 : 15);
                }}
                className={`text-left rounded-lg border px-3.5 py-3 transition-colors ${
                  type === t
                    ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="text-sm font-semibold text-slate-900">
                  {ROUND_TYPE_CONFIG[t].label}
                </div>
                <div className="text-xs text-slate-500 mt-0.5 leading-snug">
                  {ROUND_TYPE_CONFIG[t].description}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">
              Round name <span className="text-red-500">*</span>
            </label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Screening round"
              required
              minLength={2}
              maxLength={80}
            />
          </div>
          <div>
            <label className="label">
              Duration <span className="text-red-500">*</span>
            </label>
            <select
              className="input"
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
            >
              {(type === "WRITTEN" ? WRITTEN_DURATION_OPTIONS : DURATION_OPTIONS).map((d) => (
                <option key={d} value={d}>
                  {type === "WRITTEN"
                    ? `${d} minutes to answer`
                    : `${d} minutes (${(d / MINUTES_PER_CREDIT).toFixed(2)} credits)`}
                </option>
              ))}
            </select>
          </div>
        </div>

        {type === "WRITTEN" && (
          <div>
            <label className="label">Case-study questions per candidate</label>
            <select
              className="input sm:w-1/2"
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
            >
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n} question{n === 1 ? "" : "s"}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-400 mt-1">
              {WRITTEN_ROUND_CREDITS} credit per candidate. Questions are generated per candidate
              from the JD, these skills and their resume.
            </p>
          </div>
        )}

        {type === "AI_INTERVIEW" && (
        <div>
          <label className="label">
            AI interviewer{" "}
            {interviewers.length === 0 && (
              <span className="text-xs font-normal text-amber-600">
                — create one under AI Interviewers first
              </span>
            )}
          </label>
          <select
            className="input"
            value={aiInterviewerId}
            onChange={(e) => setAiInterviewerId(e.target.value)}
            disabled={interviewers.length === 0}
          >
            <option value="">Assign later</option>
            {interviewers.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} — {i.headline} ({INTERVIEWER_STYLE_CONFIG[i.style].label})
              </option>
            ))}
          </select>
        </div>
        )}

        <div className="rounded-lg bg-indigo-50/60 border border-indigo-100 px-4 py-3 flex items-center justify-between gap-3">
          <p className="text-xs text-indigo-900/80">
            Let AI split this job&apos;s skills into must-have and good-to-have and draft the
            questioning plan.
          </p>
          <button
            type="button"
            onClick={suggest}
            disabled={suggesting || name.trim().length < 2}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-indigo-200 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 shrink-0"
          >
            {suggesting ? (
              <>
                <Loader2 size={13} className="animate-spin" /> Suggesting…
              </>
            ) : (
              <>
                <Sparkles size={13} /> Suggest criteria
              </>
            )}
          </button>
        </div>

        <div>
          <label className="label">
            Must-have skills <span className="text-red-500">*</span>
          </label>
          <TagInput
            value={mustHaveSkills}
            onChange={setMustHaveSkills}
            placeholder="Type a skill and press Enter"
            suggestions={job.requiredSkills}
          />
          <p className="text-xs text-slate-400 mt-1">
            Each of these gets its own score out of 10 in the evaluation report.
          </p>
        </div>

        <div>
          <label className="label">Good-to-have skills</label>
          <TagInput
            value={goodToHaveSkills}
            onChange={setGoodToHaveSkills}
            placeholder="Optional bonus skills"
            suggestions={job.requiredSkills.filter(
              (s) => !mustHaveSkills.some((m) => m.toLowerCase() === s.toLowerCase())
            )}
          />
        </div>

        <div>
          <label className="label">Question guidance</label>
          <textarea
            className="input text-sm"
            rows={4}
            value={questionGuidance}
            onChange={(e) => setQuestionGuidance(e.target.value)}
            placeholder={
              type === "WRITTEN"
                ? "What should the case studies focus on? e.g. One RAG architecture design for an enterprise, one LLM cost-optimisation scenario, one evaluation strategy question."
                : "How should the interviewer sequence questions? e.g. Start with Python fundamentals, then move to a Pandas scenario, then a pipeline design question."
            }
            maxLength={4000}
          />
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
          <button type="button" onClick={onClose} disabled={saving} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Adding…
              </>
            ) : (
              "Add round"
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
