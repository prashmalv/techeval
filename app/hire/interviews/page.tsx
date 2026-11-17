import Link from "next/link";
import { redirect } from "next/navigation";
import { Search } from "lucide-react";
import prisma from "@/lib/prisma";
import { getOrgContext } from "@/lib/org";
import { interviewJoinUrl } from "@/lib/tokens";
import InterviewsTab from "../jobs/[id]/tabs/InterviewsTab";
import type { InterviewStatus } from "@/types/interview";

interface Props {
  searchParams: { q?: string; status?: string; jobId?: string; page?: string };
}

const PAGE_SIZE = 25;

export default async function InterviewsPage({ searchParams }: Props) {
  const ctx = await getOrgContext();
  if (!ctx) redirect("/onboarding");

  const page = Math.max(1, parseInt(searchParams.page || "1"));
  const q = searchParams.q?.trim();

  const where = {
    orgId: ctx.orgId,
    ...(searchParams.status ? { status: searchParams.status as InterviewStatus } : {}),
    ...(searchParams.jobId ? { jobId: searchParams.jobId } : {}),
    ...(q
      ? {
          applicant: {
            OR: [
              { name: { contains: q, mode: "insensitive" as const } },
              { email: { contains: q, mode: "insensitive" as const } },
            ],
          },
        }
      : {}),
  };

  const [interviews, total, jobs] = await Promise.all([
    prisma.interview.findMany({
      where,
      include: {
        applicant: { select: { name: true, email: true } },
        job: { select: { id: true, title: true } },
        round: { select: { name: true, type: true } },
        evaluation: { select: { recommendation: true, overallScore: true } },
        inviteLogs: {
          orderBy: { sentAt: "desc" },
          select: { id: true, toAddress: true, status: true, error: true, sentAt: true },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.interview.count({ where }),
    prisma.job.findMany({
      where: { orgId: ctx.orgId },
      select: { id: true, title: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const statuses: InterviewStatus[] = [
    "SCHEDULED",
    "IN_PROGRESS",
    "COMPLETED",
    "EXPIRED",
    "CANCELLED",
    "NO_SHOW",
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Interviews</h1>
        <p className="text-slate-500 mt-1">View and manage candidate interviews</p>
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
                placeholder="Applicant name or email…"
                className="input pl-8 text-sm py-2"
              />
            </div>
          </div>
          <div>
            <label className="label text-xs">Job</label>
            <select
              name="jobId"
              defaultValue={searchParams.jobId || ""}
              className="input text-sm py-2 pr-8 max-w-52"
            >
              <option value="">All jobs</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label text-xs">Status</label>
            <select
              name="status"
              defaultValue={searchParams.status || ""}
              className="input text-sm py-2 pr-8"
            >
              <option value="">All statuses</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {s.charAt(0) + s.slice(1).toLowerCase().replace("_", " ")}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-primary text-sm py-2">
            Filter
          </button>
          <Link href="/hire/interviews" className="btn-secondary text-sm py-2">
            Reset
          </Link>
        </form>
      </div>

      <div className="card p-5">
        <InterviewsTab
          interviews={interviews.map((i) => ({
            id: i.id,
            status: i.status,
            scheduledAt: i.scheduledAt.toISOString(),
            expiresAt: i.expiresAt.toISOString(),
            joinUrl: interviewJoinUrl(i.accessToken, i.round.type),
            applicantName: i.applicant.name,
            applicantEmail: i.applicant.email,
            roundName: `${i.job.title} · ${i.round.name}`,
            roundType: i.round.type,
            recommendation: i.evaluation?.recommendation ?? null,
            overallScore: i.evaluation?.overallScore ?? null,
            inviteLogs: i.inviteLogs.map((l) => ({
              id: l.id,
              toAddress: l.toAddress,
              status: l.status,
              error: l.error,
              sentAt: l.sentAt.toISOString(),
            })),
          }))}
        />
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-5 text-sm text-slate-500">
          <span>
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
          </span>
          <div className="flex gap-2">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => {
              const params = new URLSearchParams();
              params.set("page", String(p));
              if (q) params.set("q", q);
              if (searchParams.status) params.set("status", searchParams.status);
              if (searchParams.jobId) params.set("jobId", searchParams.jobId);

              return (
                <Link
                  key={p}
                  href={`/hire/interviews?${params.toString()}`}
                  className={`w-9 h-9 rounded-lg flex items-center justify-center font-medium transition-colors ${
                    p === page
                      ? "bg-indigo-600 text-white"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {p}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
