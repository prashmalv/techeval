import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, Building2, Clock, Layers, Users, CalendarClock, CircleCheck } from "lucide-react";
import prisma from "@/lib/prisma";
import { getOrgContext } from "@/lib/org";
import { sanitizeRichText } from "@/lib/sanitize";
import { interviewJoinUrl } from "@/lib/tokens";
import { generateSasUrl } from "@/lib/azure-storage";
import {
  JOB_STATUS_BADGE,
  JOB_LEVEL_CONFIG,
  JOB_TYPE_LABEL,
} from "@/types/interview";
import JobTabs from "./JobTabs";

interface Props {
  params: { id: string };
  searchParams: { tab?: string };
}

export default async function JobDetailPage({ params, searchParams }: Props) {
  const ctx = await getOrgContext();
  if (!ctx) redirect("/onboarding");

  const job = await prisma.job.findFirst({
    where: { id: params.id, orgId: ctx.orgId },
    include: {
      createdBy: { select: { name: true } },
      rounds: {
        orderBy: [{ isArchived: "asc" }, { sequence: "asc" }],
        include: {
          aiInterviewer: { select: { id: true, name: true, headline: true } },
          _count: { select: { interviews: true } },
        },
      },
      applicants: {
        include: {
          applicant: { include: { _count: { select: { interviews: true } } } },
        },
        orderBy: { appliedAt: "desc" },
      },
      interviews: {
        include: {
          applicant: { select: { id: true, name: true, email: true } },
          round: { select: { id: true, name: true, type: true } },
          evaluation: { select: { recommendation: true, overallScore: true } },
          inviteLogs: {
            orderBy: { sentAt: "desc" },
            select: { id: true, toAddress: true, status: true, error: true, sentAt: true },
          },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!job) notFound();

  const interviewers = await prisma.aIInterviewer.findMany({
    where: { orgId: ctx.orgId, isActive: true },
    select: { id: true, name: true, headline: true, style: true },
    orderBy: { name: "asc" },
  });

  const signedResumes = new Map<string, string>();
  await Promise.all(
    job.applicants.map(async (ja) => {
      const url = ja.applicant.resumeUrl;
      if (url) signedResumes.set(url, await generateSasUrl(url, 120));
    })
  );

  const activeRounds = job.rounds.filter((r) => !r.isArchived);
  const scheduledCount = job.interviews.filter(
    (i) => i.status === "SCHEDULED" || i.status === "IN_PROGRESS"
  ).length;
  const completedCount = job.interviews.filter((i) => i.status === "COMPLETED").length;

  const statCards = [
    { icon: Layers, value: activeRounds.length, label: "Total Rounds", tint: "bg-amber-50 text-amber-600" },
    { icon: Users, value: job.applicants.length, label: "Total Applicants", tint: "bg-blue-50 text-blue-600" },
    { icon: CalendarClock, value: scheduledCount, label: "Interviews Scheduled", tint: "bg-violet-50 text-violet-600" },
    { icon: CircleCheck, value: completedCount, label: "Interviews Completed", tint: "bg-green-50 text-green-600" },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto animate-fade-in">
      <div className="mb-5">
        <div className="flex items-center gap-2.5">
          <Link
            href="/hire/jobs"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
            aria-label="Back to jobs"
          >
            <ChevronLeft size={20} />
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">{job.title}</h1>
          <span className={`${JOB_STATUS_BADGE[job.status]} text-xs`}>
            {job.status.charAt(0) + job.status.slice(1).toLowerCase()}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4 mt-2 ml-9 text-sm text-slate-500">
          {job.industry && (
            <span className="flex items-center gap-1.5">
              <Building2 size={14} /> {job.industry}
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <Clock size={14} /> {JOB_TYPE_LABEL[job.type]}
          </span>
          <span>
            {JOB_LEVEL_CONFIG[job.level].label} · {job.minExperience}–{job.maxExperience} yrs
          </span>
          <span>
            {job.openings} opening{job.openings === 1 ? "" : "s"}
          </span>
        </div>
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

      <JobTabs
        job={{
          id: job.id,
          title: job.title,
          industry: job.industry,
          level: job.level,
          type: job.type,
          minExperience: job.minExperience,
          maxExperience: job.maxExperience,
          requiredSkills: job.requiredSkills,
          // Belt-and-braces: rows written before the sanitizer landed are
          // cleaned on the way out too.
          description: sanitizeRichText(job.description),
          openings: job.openings,
          status: job.status,
          createdByName: job.createdBy.name,
          createdAt: job.createdAt.toISOString(),
        }}
        rounds={job.rounds.map((r) => ({
          id: r.id,
          name: r.name,
          type: r.type,
          questionCount: r.questionCount,
          sequence: r.sequence,
          durationMinutes: r.durationMinutes,
          mustHaveSkills: r.mustHaveSkills,
          goodToHaveSkills: r.goodToHaveSkills,
          questionGuidance: r.questionGuidance,
          isArchived: r.isArchived,
          aiInterviewer: r.aiInterviewer,
          interviewCount: r._count.interviews,
          createdAt: r.createdAt.toISOString(),
        }))}
        applicants={job.applicants.map((ja) => ({
          linkId: ja.id,
          applicantId: ja.applicantId,
          name: ja.applicant.name,
          email: ja.applicant.email,
          countryCode: ja.applicant.countryCode,
          phone: ja.applicant.phone,
          resumeUrl: ja.applicant.resumeUrl ? signedResumes.get(ja.applicant.resumeUrl) ?? null : null,
          relevancyScore: ja.relevancyScore,
          relevancyNotes: ja.relevancyNotes,
          interviewCount: ja.applicant._count.interviews,
          hrDecision: ja.hrDecision,
          appliedAt: ja.appliedAt.toISOString(),
        }))}
        interviews={job.interviews.map((i) => ({
          id: i.id,
          status: i.status,
          scheduledAt: i.scheduledAt.toISOString(),
          expiresAt: i.expiresAt.toISOString(),
          joinUrl: interviewJoinUrl(i.accessToken, i.round.type),
          applicantName: i.applicant.name,
          applicantEmail: i.applicant.email,
          roundName: i.round.name,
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
        interviewers={interviewers}
        initialTab={searchParams.tab}
        creditBalance={ctx.creditBalance}
        unlimitedCredits={ctx.unlimitedCredits}
      />
    </div>
  );
}
