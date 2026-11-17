"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import Modal from "../_components/Modal";
import TagInput from "../_components/TagInput";
import {
  INDUSTRIES,
  JOB_LEVEL_CONFIG,
  JOB_TYPE_LABEL,
  type JobLevel,
  type JobStatus,
  type JobType,
} from "@/types/interview";

const LEVELS = Object.keys(JOB_LEVEL_CONFIG) as JobLevel[];
const TYPES = Object.keys(JOB_TYPE_LABEL) as JobType[];

export default function CreateJobButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [parsingJd, setParsingJd] = useState(false);

  const [title, setTitle] = useState("");
  const [industry, setIndustry] = useState("");
  const [level, setLevel] = useState<JobLevel>("MID");
  const [type, setType] = useState<JobType>("FULL_TIME");
  const [minExperience, setMinExperience] = useState(3);
  const [maxExperience, setMaxExperience] = useState(5);
  const [requiredSkills, setRequiredSkills] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [openings, setOpenings] = useState(1);
  const [status, setStatus] = useState<JobStatus>("ACTIVE");
  const [suggestedSkills, setSuggestedSkills] = useState<string[]>([]);

  function reset() {
    setTitle("");
    setIndustry("");
    setLevel("MID");
    setType("FULL_TIME");
    setMinExperience(3);
    setMaxExperience(5);
    setRequiredSkills([]);
    setDescription("");
    setOpenings(1);
    setStatus("ACTIVE");
    setSuggestedSkills([]);
  }

  /** Fills the whole form from an uploaded JD document; the recruiter reviews before saving. */
  async function uploadJd(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setParsingJd(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/hire/ai/parse-jd", { method: "POST", body: fd });
      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not read the JD");
        return;
      }

      setTitle(body.title || title);
      setLevel(body.level);
      setMinExperience(body.minExperience);
      setMaxExperience(body.maxExperience);
      setRequiredSkills(body.requiredSkills ?? []);
      setDescription(body.description ?? "");
      toast.success("JD imported — review the fields before saving");
    } catch {
      toast.error("Network error while reading the JD");
    } finally {
      setParsingJd(false);
    }
  }

  async function generateDescription() {
    if (title.trim().length < 2) {
      toast.error("Enter a job title first");
      return;
    }

    setGenerating(true);
    try {
      const res = await fetch("/api/hire/ai/job-description", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          industry,
          level,
          type,
          minExperience,
          maxExperience,
          requiredSkills,
        }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not generate the description");
        return;
      }

      setDescription(body.description);
      setSuggestedSkills(body.suggestedSkills ?? []);
      toast.success("Description generated — review and edit before saving");
    } catch {
      toast.error("Network error while generating");
    } finally {
      setGenerating(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (requiredSkills.length === 0) {
      toast.error("Add at least one required skill");
      return;
    }
    if (maxExperience < minExperience) {
      toast.error("Max experience cannot be less than min experience");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/hire/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          industry,
          level,
          type,
          minExperience,
          maxExperience,
          requiredSkills,
          description,
          openings,
          status,
        }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not create the job");
        return;
      }

      toast.success(`${body.job.title} created`);
      setOpen(false);
      reset();
      router.push(`/hire/jobs/${body.job.id}`);
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button onClick={() => setOpen(true)} className="btn-primary shrink-0">
        <Plus size={16} /> Create job
      </button>

      <Modal
        open={open}
        onClose={() => !saving && setOpen(false)}
        title="Create new job"
        subtitle="The AI interviewer uses these details to decide what to ask."
        size="max-w-3xl"
      >
        <form onSubmit={onSubmit} className="space-y-5">
          <div>
            <div className="flex items-center justify-between">
              <label className="label mb-0">
                Job title <span className="text-red-500">*</span>
              </label>
              <span className="text-xs text-slate-400">{title.length}/100</span>
            </div>
            <input
              className="input mt-1.5"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Python Developer (Data Engineering)"
              required
              maxLength={100}
            />
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="label">Industry</label>
              <select
                className="input"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
              >
                <option value="">Select</option>
                {INDUSTRIES.map((i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">
                Job level <span className="text-red-500">*</span>
              </label>
              <select
                className="input"
                value={level}
                onChange={(e) => setLevel(e.target.value as JobLevel)}
              >
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {JOB_LEVEL_CONFIG[l].label} ({JOB_LEVEL_CONFIG[l].yearsRange})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">
                Job type <span className="text-red-500">*</span>
              </label>
              <select
                className="input"
                value={type}
                onChange={(e) => setType(e.target.value as JobType)}
              >
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {JOB_TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="label">
                Min experience (yrs) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                className="input"
                value={minExperience}
                onChange={(e) => setMinExperience(Number(e.target.value))}
                min={0}
                max={50}
                step={0.5}
                required
              />
            </div>
            <div>
              <label className="label">
                Max experience (yrs) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                className="input"
                value={maxExperience}
                onChange={(e) => setMaxExperience(Number(e.target.value))}
                min={0}
                max={50}
                step={0.5}
                required
              />
            </div>
            <div>
              <label className="label">
                No. of openings <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                className="input"
                value={openings}
                onChange={(e) => setOpenings(Number(e.target.value))}
                min={1}
                max={999}
                required
              />
            </div>
          </div>

          <div>
            <label className="label">
              Required skills <span className="text-red-500">*</span>
            </label>
            <TagInput
              value={requiredSkills}
              onChange={setRequiredSkills}
              placeholder="Type a skill and press Enter"
              suggestions={suggestedSkills}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="label mb-0">
                Job description <span className="text-red-500">*</span>
              </label>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-400">{description.length}/10000</span>
                <label
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer ${
                    parsingJd ? "opacity-50 pointer-events-none" : ""
                  }`}
                >
                  {parsingJd ? (
                    <>
                      <Loader2 size={13} className="animate-spin" /> Reading JD…
                    </>
                  ) : (
                    <>
                      <FileUp size={13} /> Upload JD
                    </>
                  )}
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                    className="hidden"
                    onChange={uploadJd}
                    disabled={parsingJd}
                  />
                </label>
                <button
                  type="button"
                  onClick={generateDescription}
                  disabled={generating}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 disabled:opacity-50"
                >
                  {generating ? (
                    <>
                      <Loader2 size={13} className="animate-spin" /> Generating…
                    </>
                  ) : (
                    <>
                      <Sparkles size={13} /> Generate from AI
                    </>
                  )}
                </button>
              </div>
            </div>
            <textarea
              className="input font-mono text-xs leading-relaxed"
              rows={9}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Write a short description of the job, or generate one with AI and edit it."
              required
              minLength={20}
              maxLength={10000}
            />
            <p className="text-xs text-slate-400 mt-1">
              Simple HTML is supported (&lt;p&gt;, &lt;strong&gt;, &lt;ul&gt;, &lt;li&gt;).
            </p>
          </div>

          <div className="sm:w-1/3">
            <label className="label">
              Job status <span className="text-red-500">*</span>
            </label>
            <select
              className="input"
              value={status}
              onChange={(e) => setStatus(e.target.value as JobStatus)}
            >
              <option value="ACTIVE">Active</option>
              <option value="DRAFT">Draft</option>
              <option value="PAUSED">Paused</option>
            </select>
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={saving}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Creating…
                </>
              ) : (
                "Create job"
              )}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
