import Link from "next/link";
import { formatDistanceToNowStrict } from "date-fns";
import { Briefcase, Users, CalendarClock, CircleCheck, Search } from "lucide-react";
import prisma from "@/lib/prisma";
import { getOrgContext } from "@/lib/org";
import { redirect } from "next/navigation";
import { JOB_STATUS_BADGE, JOB_LEVEL_CONFIG } from "@/types/interview";
import type { JobStatus } from "@/types/interview";
import CreateJobButton from "./CreateJobButton";

interface Props {
  searchParams: { q?: string; status?: string; page?: string };
}

const PAGE_SIZE = 20;

export default async function JobsPage({ searchParams }: Props) {
  const ctx = await getOrgContext();
  if (!ctx) redirect("/onboarding");

  const page = Math.max(1, parseInt(searchParams.page || "1"));
  const q = searchParams.q?.trim();

  const where = {
    orgId: ctx.orgId,
    ...(searchParams.status ? { status: searchParams.status as JobStatus } : {}),
    ...(q ? { title: { contains: q, mode: "insensitive" as const } } : {}),
  };

  const [jobs, total, stats] = await Promise.all([
    prisma.job.findMany({
      where,
      include: { _count: { select: { applicants: true, interviews: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.job.count({ where }),
    Promise.all([
      prisma.job.count({ where: { orgId: ctx.orgId } }),
      prisma.applicant.count({ where: { orgId: ctx.orgId } }),
      prisma.interview.count({
        where: { orgId: ctx.orgId, status: { in: ["SCHEDULED", "IN_PROGRESS"] } },
      }),
      prisma.interview.count({ where: { orgId: ctx.orgId, status: "COMPLETED" } }),
    ]),
  ]);

  const [totalJobs, totalApplicants, scheduledInterviews, completedInterviews] = stats;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const statCards = [
    { icon: Briefcase, value: totalJobs, label: "Total Jobs", tint: "bg-emerald-50 text-emerald-600" },
    { icon: Users, value: totalApplicants, label: "Total Applicants", tint: "bg-blue-50 text-blue-600" },
    { icon: CalendarClock, value: scheduledInterviews, label: "Interviews Scheduled", tint: "bg-violet-50 text-violet-600" },
    { icon: CircleCheck, value: completedInterviews, label: "Interviews Completed", tint: "bg-green-50 text-green-600" },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto animate-fade-in">
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Job Openings</h1>
          <p className="text-slate-500 mt-1">Manage your job openings and hiring pipeline</p>
        </div>
        <CreateJobButton />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {statCards.map((card) => (
          <div key={card.label} className="card p-5 flex items-center gap-4">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${card.tint}`}>
              <card.icon size={20} />
            </div>
            <div>
              <div className="text-2xl font-bold text-slate-900 leading-none">{card.value}</div>
              <div className="text-xs text-slate-500 mt-1.5">{card.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="card p-4 mb-6">
        <form method="GET" className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-52">
            <label className="label text-xs">Search</label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                name="q"
                defaultValue={searchParams.q}
                placeholder="Job title…"
                className="input pl-8 text-sm py-2"
              />
            </div>
          </div>
          <div>
            <label className="label text-xs">Status</label>
            <select
              name="status"
              defaultValue={searchParams.status || ""}
              className="input text-sm py-2 pr-8"
            >
              <option value="">All statuses</option>
              {(["DRAFT", "ACTIVE", "PAUSED", "CLOSED"] as JobStatus[]).map((s) => (
                <option key={s} value={s}>
                  {s.charAt(0) + s.slice(1).toLowerCase()}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-primary text-sm py-2">
            Filter
          </button>
          <Link href="/hire/jobs" className="btn-secondary text-sm py-2">
            Reset
          </Link>
        </form>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                {["Position", "Status", "Openings", "Applicants", "Interviews", "Level", "Created", ""].map(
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
              {jobs.map((job) => (
                <tr key={job.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3.5">
                    <Link
                      href={`/hire/jobs/${job.id}`}
                      className="font-medium text-slate-900 hover:text-indigo-600"
                    >
                      {job.title}
                    </Link>
                    {job.industry && (
                      <div className="text-xs text-slate-400 mt-0.5">{job.industry}</div>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`${JOB_STATUS_BADGE[job.status]} text-xs`}>
                      {job.status.charAt(0) + job.status.slice(1).toLowerCase()}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-slate-700">{job.openings}</td>
                  <td className="px-4 py-3.5 text-slate-700">{job._count.applicants}</td>
                  <td className="px-4 py-3.5 text-slate-700">{job._count.interviews}</td>
                  <td className="px-4 py-3.5">
                    <span className="badge-gray text-xs">{JOB_LEVEL_CONFIG[job.level].label}</span>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-400">
                    {formatDistanceToNowStrict(job.createdAt, { addSuffix: true })}
                  </td>
                  <td className="px-4 py-3.5">
                    <Link
                      href={`/hire/jobs/${job.id}`}
                      className="text-indigo-600 hover:text-indigo-700 text-xs font-medium"
                    >
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {jobs.length === 0 && (
            <div className="py-16 text-center">
              <Briefcase size={32} className="mx-auto text-slate-300 mb-3" />
              <p className="text-slate-500 font-medium">
                {q || searchParams.status ? "No jobs match your filters." : "No jobs yet."}
              </p>
              {!q && !searchParams.status && (
                <p className="text-sm text-slate-400 mt-1">
                  Create a job to start adding applicants and scheduling AI interviews.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-5 text-sm text-slate-500">
          <span>
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
          </span>
          <div className="flex gap-2">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <Link
                key={p}
                href={`/hire/jobs?page=${p}${q ? `&q=${encodeURIComponent(q)}` : ""}${
                  searchParams.status ? `&status=${searchParams.status}` : ""
                }`}
                className={`w-9 h-9 rounded-lg flex items-center justify-center font-medium transition-colors ${
                  p === page
                    ? "bg-indigo-600 text-white"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                {p}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
