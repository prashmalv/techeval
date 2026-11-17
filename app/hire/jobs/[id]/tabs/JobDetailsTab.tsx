"use client";

import { format } from "date-fns";
import { JOB_LEVEL_CONFIG, JOB_TYPE_LABEL } from "@/types/interview";
import type { JobView } from "../types";

export default function JobDetailsTab({ job }: { job: JobView }) {
  const facts = [
    { label: "Industry", value: job.industry ?? "—" },
    { label: "Job level", value: `${JOB_LEVEL_CONFIG[job.level].label} (${JOB_LEVEL_CONFIG[job.level].yearsRange})` },
    { label: "Job type", value: JOB_TYPE_LABEL[job.type] },
    { label: "Experience", value: `${job.minExperience}–${job.maxExperience} years` },
    { label: "Openings", value: String(job.openings) },
    { label: "Created by", value: `${job.createdByName} · ${format(new Date(job.createdAt), "d MMM yyyy")}` },
  ];

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {facts.map((f) => (
          <div key={f.label} className="rounded-lg bg-slate-50 px-4 py-3">
            <div className="text-xs uppercase tracking-wide text-slate-400">{f.label}</div>
            <div className="text-sm text-slate-800 mt-1">{f.value}</div>
          </div>
        ))}
      </div>

      <div>
        <h3 className="text-sm font-semibold text-slate-700 mb-2.5">Required skills</h3>
        <div className="flex flex-wrap gap-2">
          {job.requiredSkills.map((skill) => (
            <span
              key={skill}
              className="rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700"
            >
              {skill}
            </span>
          ))}
          {job.requiredSkills.length === 0 && (
            <span className="text-sm text-slate-400">No skills listed.</span>
          )}
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-slate-700 mb-2.5">Job description</h3>
        <div
          className="prose prose-sm max-w-none text-slate-700 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:my-0.5 [&_p]:my-2 [&_strong]:text-slate-900"
          // Already run through sanitizeRichText on the server: tags are
          // allowlisted and every attribute is stripped.
          dangerouslySetInnerHTML={{ __html: job.description }}
        />
      </div>
    </div>
  );
}
