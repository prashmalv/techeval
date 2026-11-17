"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2, Sparkles, TriangleAlert, Upload } from "lucide-react";
import { toast } from "sonner";
import Modal from "../../../_components/Modal";
import { cn } from "@/lib/cn";
import type { ParsedResume } from "@/types/interview";
import type { JobView } from "../types";

interface Props {
  open: boolean;
  onClose: () => void;
  job: JobView;
}

interface BulkRow {
  name: string;
  email: string;
  phone: string;
}

const MAX_BYTES = 5 * 1024 * 1024;

export default function AddApplicantModal({ open, onClose, job }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<"single" | "bulk">("single");
  const [saving, setSaving] = useState(false);
  const [parsing, setParsing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Single applicant
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [countryCode, setCountryCode] = useState("+91");
  const [phone, setPhone] = useState("");
  const [resumeUrl, setResumeUrl] = useState("");
  const [resumeFileName, setResumeFileName] = useState("");
  const [parsedResume, setParsedResume] = useState<ParsedResume | null>(null);
  const [relevancy, setRelevancy] = useState<{
    score: number;
    notes: string;
    matchedSkills: string[];
    missingSkills: string[];
  } | null>(null);

  // Bulk paste
  const [bulkText, setBulkText] = useState("");

  function reset() {
    setName("");
    setEmail("");
    setCountryCode("+91");
    setPhone("");
    setResumeUrl("");
    setResumeFileName("");
    setParsedResume(null);
    setRelevancy(null);
    setBulkText("");
    if (fileRef.current) fileRef.current.value = "";
  }

  async function handleFile(file: File) {
    if (file.type !== "application/pdf") {
      toast.error("Only PDF resumes are supported");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("Resume must be 5MB or smaller");
      return;
    }

    setParsing(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("jobId", job.id);

      const res = await fetch("/api/hire/ai/parse-resume", { method: "POST", body: form });
      const body = await res.json();

      if (!res.ok) {
        toast.error(body.error ?? "Could not read the resume");
        return;
      }

      const resume = body.resume as ParsedResume;
      setParsedResume(resume);
      setResumeUrl(body.resumeUrl);
      setResumeFileName(body.resumeFileName);
      setRelevancy(body.relevancy);

      // Only fill blanks — never overwrite what the recruiter already typed.
      if (resume.name && !name) setName(resume.name);
      if (resume.email && !email) setEmail(resume.email);
      if (resume.phone && !phone) setPhone(resume.phone);

      toast.success("Resume parsed — check the details before saving");
    } catch {
      toast.error("Network error while parsing the resume");
    } finally {
      setParsing(false);
    }
  }

  /** Accepts "Name, email, phone" per line — one row per applicant. */
  function parseBulk(text: string): { rows: BulkRow[]; errors: string[] } {
    const rows: BulkRow[] = [];
    const errors: string[] = [];

    text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((line, index) => {
        const parts = line.split(",").map((p) => p.trim());
        const [rowName, rowEmail, rowPhone = ""] = parts;

        if (!rowName || !rowEmail) {
          errors.push(`Line ${index + 1}: needs at least a name and an email`);
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rowEmail)) {
          errors.push(`Line ${index + 1}: "${rowEmail}" is not a valid email`);
          return;
        }

        rows.push({ name: rowName, email: rowEmail, phone: rowPhone });
      });

    return { rows, errors };
  }

  const bulkPreview = mode === "bulk" ? parseBulk(bulkText) : { rows: [], errors: [] };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();

    const applicants =
      mode === "single"
        ? [
            {
              name,
              email,
              countryCode,
              phone,
              resumeUrl,
              resumeFileName,
              parsedResume: parsedResume ?? undefined,
              relevancyScore: relevancy?.score,
              relevancyNotes: relevancy?.notes,
            },
          ]
        : bulkPreview.rows.map((r) => ({
            name: r.name,
            email: r.email,
            countryCode,
            phone: r.phone,
          }));

    if (applicants.length === 0) {
      toast.error("Nothing to add");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/hire/jobs/${job.id}/applicants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicants }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not add the applicants");
        return;
      }

      const added = body.added?.length ?? 0;
      const skipped = body.skipped ?? [];

      if (added > 0) toast.success(`Added ${added} applicant${added === 1 ? "" : "s"}`);
      if (skipped.length > 0) {
        toast.warning(
          `Skipped ${skipped.length}: ${skipped
            .slice(0, 3)
            .map((s: { email: string; reason: string }) => `${s.email} (${s.reason})`)
            .join(", ")}${skipped.length > 3 ? "…" : ""}`
        );
      }
      if (added === 0 && skipped.length === 0) toast.error("Nothing was added");

      if (added > 0) {
        onClose();
        reset();
        router.refresh();
      }
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && !parsing && onClose()}
      title="Add applicant"
      subtitle={`For ${job.title}`}
      size="max-w-2xl"
    >
      <div className="inline-flex w-full rounded-lg bg-slate-100 p-1 mb-5">
        {(["single", "bulk"] as const).map((m) => (
          <button
            key={m}
            onClick={() => setMode(m)}
            className={cn(
              "flex-1 rounded-md px-4 py-1.5 text-sm font-medium transition-colors",
              mode === m ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
            )}
          >
            {m === "single" ? "Single applicant" : "Bulk applicants"}
          </button>
        ))}
      </div>

      <form onSubmit={onSubmit} className="space-y-5">
        {mode === "single" ? (
          <>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
              <div className="text-sm font-semibold text-slate-700 mb-2.5">Parse resume</div>

              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={parsing}
                className="w-full rounded-lg border-2 border-dashed border-slate-300 bg-white px-4 py-7 text-center hover:border-indigo-400 hover:bg-indigo-50/40 transition-colors disabled:opacity-60"
              >
                {parsing ? (
                  <>
                    <Loader2 size={22} className="mx-auto text-indigo-500 animate-spin mb-2" />
                    <div className="text-sm font-medium text-slate-700">
                      Reading the resume and scoring the fit…
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">This takes a few seconds.</div>
                  </>
                ) : resumeFileName ? (
                  <>
                    <FileUp size={22} className="mx-auto text-emerald-500 mb-2" />
                    <div className="text-sm font-medium text-slate-700">{resumeFileName}</div>
                    <div className="text-xs text-slate-400 mt-0.5">Click to replace</div>
                  </>
                ) : (
                  <>
                    <Upload size={22} className="mx-auto text-slate-400 mb-2" />
                    <div className="text-sm font-medium text-indigo-600">
                      Drag and drop a file here or click to upload
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Max file size is 5MB. Supported file type is .pdf
                    </div>
                  </>
                )}
              </button>

              <input
                ref={fileRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFile(file);
                }}
              />

              {relevancy && (
                <div className="mt-3 rounded-lg bg-white border border-slate-200 px-3.5 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide flex items-center gap-1.5">
                      <Sparkles size={12} /> Resume relevancy
                    </span>
                    <span
                      className={`text-sm font-bold ${
                        relevancy.score >= 70
                          ? "text-emerald-600"
                          : relevancy.score >= 40
                            ? "text-amber-600"
                            : "text-red-600"
                      }`}
                    >
                      {relevancy.score}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1.5">{relevancy.notes}</p>

                  {relevancy.missingSkills.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      <span className="text-xs text-slate-400 mr-0.5">Missing:</span>
                      {relevancy.missingSkills.map((s) => (
                        <span
                          key={s}
                          className="rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-700"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="relative text-center">
              <span className="relative z-10 bg-white px-3 text-xs text-slate-400">or</span>
              <div className="absolute inset-x-0 top-1/2 h-px bg-slate-200" />
            </div>

            <div>
              <label className="label">
                Applicant name <span className="text-red-500">*</span>
              </label>
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mohan Kumar"
                required
                minLength={2}
                maxLength={120}
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label">
                  Applicant email <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="mohankumar@gmail.com"
                  required
                />
              </div>
              <div>
                <label className="label">Contact number</label>
                <div className="flex gap-2">
                  <select
                    className="input w-24 shrink-0"
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                  >
                    <option value="+91">+91</option>
                    <option value="+1">+1</option>
                    <option value="+44">+44</option>
                    <option value="+61">+61</option>
                    <option value="+65">+65</option>
                    <option value="+971">+971</option>
                  </select>
                  <input
                    className="input"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/[^\d\s-]/g, ""))}
                    placeholder="9876543210"
                    maxLength={20}
                  />
                </div>
                <p className="text-xs text-slate-400 mt-1">Recommend adding a WhatsApp number.</p>
              </div>
            </div>

            {parsedResume && parsedResume.skills.length > 0 && (
              <div>
                <label className="label">Skills found in the resume</label>
                <div className="flex flex-wrap gap-1.5">
                  {parsedResume.skills.slice(0, 20).map((s) => (
                    <span
                      key={s}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {parsedResume && (parsedResume.projects?.length ?? 0) > 0 && (
              <div>
                <label className="label">
                  Projects found in the resume
                  <span className="ml-1.5 font-normal text-slate-400">
                    — the interviewer will ask about these
                  </span>
                </label>
                <ul className="space-y-1.5">
                  {parsedResume.projects!.slice(0, 5).map((pr) => (
                    <li
                      key={pr.name}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                    >
                      <div className="text-xs font-semibold text-slate-800">{pr.name}</div>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                        {pr.description}
                      </p>
                      {pr.techUsed.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {pr.techUsed.slice(0, 8).map((t) => (
                            <span
                              key={t}
                              className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] text-indigo-700"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <>
            <div>
              <label className="label">
                Paste applicants <span className="text-red-500">*</span>
              </label>
              <textarea
                className="input font-mono text-xs"
                rows={9}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={"Mohan Kumar, mohankumar@gmail.com, 9876543210\nPriya Shah, priya@example.com, 9812345678"}
              />
              <p className="text-xs text-slate-400 mt-1">
                One applicant per line: name, email, phone (phone optional). Resumes can be added
                later per applicant.
              </p>
            </div>

            <div>
              <label className="label">Country code for all rows</label>
              <select
                className="input sm:w-32"
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
              >
                <option value="+91">+91</option>
                <option value="+1">+1</option>
                <option value="+44">+44</option>
                <option value="+61">+61</option>
                <option value="+65">+65</option>
                <option value="+971">+971</option>
              </select>
            </div>

            {bulkText.trim() && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3">
                <div className="text-sm text-slate-700">
                  <strong>{bulkPreview.rows.length}</strong> valid row
                  {bulkPreview.rows.length === 1 ? "" : "s"} ready to add
                </div>

                {bulkPreview.errors.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {bulkPreview.errors.slice(0, 5).map((err) => (
                      <p key={err} className="text-xs text-red-600 flex items-start gap-1.5">
                        <TriangleAlert size={12} className="shrink-0 mt-0.5" />
                        {err}
                      </p>
                    ))}
                    {bulkPreview.errors.length > 5 && (
                      <p className="text-xs text-red-600">
                        …and {bulkPreview.errors.length - 5} more
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving || parsing}
            className="btn-secondary"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={
              saving ||
              parsing ||
              (mode === "single" ? !name || !email : bulkPreview.rows.length === 0)
            }
            className="btn-primary"
          >
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Adding…
              </>
            ) : mode === "single" ? (
              "Add applicant"
            ) : (
              `Add ${bulkPreview.rows.length || ""} applicants`
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
