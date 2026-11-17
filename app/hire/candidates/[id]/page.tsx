import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { format } from "date-fns";
import { ChevronLeft, ExternalLink, FileText, Mic, ShieldAlert } from "lucide-react";
import prisma from "@/lib/prisma";
import { generateSasUrl } from "@/lib/azure-storage";
import { getOrgContext } from "@/lib/org";
import {
  HR_DECISION_CONFIG,
  INTERVIEW_STATUS_BADGE,
  JOB_LEVEL_CONFIG,
  RECOMMENDATION_BADGE,
  ROUND_TYPE_CONFIG,
  roleAtLeast,
  type ParsedResume,
} from "@/types/interview";
import { aiUsageBand } from "../../interviews/[id]/WrittenReport";
import DecisionForm, { PrintButton } from "./DecisionForm";

/**
 * One page per candidate per job: every round's outcome side by side, the
 * authenticity picture, what the senior interviewer should probe, and HR's
 * decision. Printable as the hand-off document for the next round.
 */
export default async function CandidateReportPage({ params }: { params: { id: string } }) {
  const ctx = await getOrgContext();
  if (!ctx) redirect("/onboarding");

  const link = await prisma.jobApplicant.findFirst({
    where: { id: params.id, job: { orgId: ctx.orgId } },
    include: { applicant: true, job: true },
  });
  if (!link) notFound();

  const interviews = await prisma.interview.findMany({
    where: { jobId: link.jobId, applicantId: link.applicantId },
    include: {
      round: true,
      evaluation: true,
      _count: { select: { proctorEvents: true } },
    },
    orderBy: [{ round: { sequence: "asc" } }, { createdAt: "asc" }],
  });

  const referenceUrl = interviews.find((i) => i.referenceFaceUrl)?.referenceFaceUrl;
  const referenceFace = referenceUrl ? await generateSasUrl(referenceUrl, 60) : null;
  const identityFlags = await prisma.proctoringEvent.count({
    where: { interview: { jobId: link.jobId, applicantId: link.applicantId }, type: { in: ["FACE_MISMATCH", "MULTIPLE_VOICES"] } },
  });

  const resume = (link.applicant.parsedResume as ParsedResume | null) ?? null;
  const decision = HR_DECISION_CONFIG[link.hrDecision];
  const evaluated = interviews.filter((i) => i.evaluation);
  const avgScore =
    evaluated.length > 0
      ? evaluated.reduce((sum, i) => sum + (i.evaluation?.overallScore ?? 0), 0) / evaluated.length
      : null;
  const crossQuestions = interviews.flatMap((i) => i.evaluation?.suggestedCrossQuestions ?? []);
  const probeAreas = interviews.flatMap((i) => i.evaluation?.areasForGrowth ?? []).slice(0, 8);

  return (
    <div className="p-6 max-w-5xl mx-auto animate-fade-in print:p-0">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <Link
              href={`/hire/jobs/${link.jobId}?tab=applicants`}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 print:hidden"
              aria-label="Back to job"
            >
              <ChevronLeft size={20} />
            </Link>
            <h1 className="text-2xl font-bold text-slate-900">{link.applicant.name}</h1>
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${decision.className}`}>
              {decision.label}
            </span>
          </div>
          <div className="ml-9 mt-1 text-sm text-slate-500 print:ml-0">
            {link.job.title} · {JOB_LEVEL_CONFIG[link.job.level].label} · {link.applicant.email}
            {link.applicant.phone ? ` · ${link.applicant.countryCode} ${link.applicant.phone}` : ""}
          </div>
          <div className="ml-9 mt-1 text-xs text-slate-400 print:ml-0">
            Candidate evaluation report · generated {format(new Date(), "d MMM yyyy, h:mm a")} · {ctx.orgName}
          </div>
        </div>
        <div className="flex items-start gap-3">
          {referenceFace && (
            <div className="text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={referenceFace} alt="Candidate at the start of the AI interview" className="w-24 h-24 object-cover rounded-lg border border-slate-200" />
              <div className="text-[10px] text-slate-400 mt-1">Identity photo</div>
            </div>
          )}
          <PrintButton />
        </div>
      </div>

      {/* Snapshot */}
      <div className="grid sm:grid-cols-3 gap-4 mb-6">
        <div className="card p-5">
          <div className="text-xs uppercase tracking-wide text-slate-400">Average round score</div>
          <div className="text-3xl font-bold text-slate-900 mt-1">
            {avgScore !== null ? avgScore.toFixed(0) : "—"}
            <span className="text-base text-slate-400">/100</span>
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {evaluated.length} of {interviews.length} round(s) evaluated
          </div>
        </div>
        <div className="card p-5">
          <div className="text-xs uppercase tracking-wide text-slate-400">Resume match</div>
          <div className="text-3xl font-bold text-slate-900 mt-1">
            {link.relevancyScore !== null ? `${link.relevancyScore.toFixed(0)}%` : "—"}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {resume?.totalExperienceYears !== undefined ? `${resume.totalExperienceYears} yrs experience` : ""}
            {resume?.currentTitle ? ` · ${resume.currentTitle}` : ""}
          </div>
        </div>
        <div className="card p-5">
          <div className="text-xs uppercase tracking-wide text-slate-400">Integrity flags</div>
          <div className="text-3xl font-bold text-slate-900 mt-1">
            {interviews.filter((i) => i.evaluation?.cheatingDetected).length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            round(s) flagged for cheating or AI use · {identityFlags} identity/voice event(s)
          </div>
        </div>
      </div>

      {/* Rounds */}
      <div className="space-y-4 mb-6">
        {interviews.length === 0 && (
          <div className="card p-6 text-sm text-slate-500">No rounds have been scheduled for this candidate yet.</div>
        )}
        {interviews.map((i, idx) => {
          const e = i.evaluation;
          const rec = e ? RECOMMENDATION_BADGE[e.recommendation] : null;
          const written = i.round.type === "WRITTEN";
          const Icon = written ? FileText : Mic;
          const band = e?.aiUsageLikelihood != null ? aiUsageBand(e.aiUsageLikelihood) : null;

          return (
            <div key={i.id} className="card p-6 break-inside-avoid">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <Icon size={17} />
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900">
                      Round {idx + 1}: {i.round.name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {ROUND_TYPE_CONFIG[i.round.type].label}
                      {i.endedAt ? ` · completed ${format(i.endedAt, "d MMM yyyy")}` : ""}
                      {i.durationSeconds ? ` · ${Math.round(i.durationSeconds / 60)} min` : ""}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`${INTERVIEW_STATUS_BADGE[i.status]} text-xs`}>
                    {i.status.charAt(0) + i.status.slice(1).toLowerCase().replace("_", " ")}
                  </span>
                  {e && (
                    <span className="text-lg font-bold text-slate-900">
                      {e.overallScore.toFixed(0)}
                      <span className="text-xs text-slate-400">/100</span>
                    </span>
                  )}
                  {rec && (
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${rec.className}`}>
                      {rec.label}
                    </span>
                  )}
                </div>
              </div>

              {e ? (
                <div className="mt-4 space-y-3 text-sm">
                  <p className="text-slate-700 leading-relaxed">{e.summary}</p>

                  {written && band && (
                    <div className="rounded-lg bg-slate-50 px-4 py-3">
                      <div className="flex items-center gap-2 text-sm">
                        <ShieldAlert size={15} className="text-slate-500" />
                        <span className="font-medium text-slate-700">AI usage likelihood:</span>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${band.tone}`}>
                          {e.aiUsageLikelihood?.toFixed(0)}% · {band.label}
                        </span>
                        <span className="text-xs text-slate-400">
                          answer quality {e.contentScore?.toFixed(0) ?? "—"}/100 before adjustment
                        </span>
                      </div>
                      {e.consistencyNotes && <p className="text-xs text-slate-600 mt-2">{e.consistencyNotes}</p>}
                    </div>
                  )}

                  {!written && e.cheatingDetected && (
                    <p className="text-xs text-red-700">Proctoring: {e.proctoringSummary}</p>
                  )}

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-1">Strengths</div>
                      <ul className="list-disc pl-5 text-slate-700 space-y-0.5">
                        {e.strengths.slice(0, 4).map((s, k) => (
                          <li key={k}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-1">Concerns</div>
                      <ul className="list-disc pl-5 text-slate-700 space-y-0.5">
                        {e.areasForGrowth.slice(0, 4).map((s, k) => (
                          <li key={k}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <Link
                    href={`/hire/interviews/${i.id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 print:hidden"
                  >
                    Detailed round report <ExternalLink size={12} />
                  </Link>
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-400">
                  {i.status === "SCHEDULED"
                    ? `Waiting for the candidate · open until ${format(i.expiresAt, "d MMM, h:mm a")}`
                    : i.status === "IN_PROGRESS"
                      ? "In progress now."
                      : "No report for this round."}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {(crossQuestions.length > 0 || probeAreas.length > 0) && (
        <div className="card p-6 mb-6 border-l-4 border-l-violet-500 break-inside-avoid">
          <h2 className="text-base font-semibold text-slate-900 mb-3">For the senior interviewer</h2>
          {crossQuestions.length > 0 && (
            <>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-1">
                Verify the written answers
              </div>
              <ol className="list-decimal pl-5 text-sm text-slate-700 space-y-1 mb-4">
                {crossQuestions.map((q, k) => (
                  <li key={k}>{q}</li>
                ))}
              </ol>
            </>
          )}
          {probeAreas.length > 0 && (
            <>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-1">Areas to probe</div>
              <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
                {probeAreas.map((q, k) => (
                  <li key={k}>{q}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      <div className="card p-6 break-inside-avoid">
        <h2 className="text-base font-semibold text-slate-900">HR decision</h2>
        <p className="text-xs text-slate-500 mt-0.5 mb-4">
          {link.decidedAt && link.decidedByName
            ? `Last set by ${link.decidedByName} on ${format(link.decidedAt, "d MMM yyyy, h:mm a")}.`
            : "Recommend the candidate for the senior round, hold, or close them out."}
        </p>
        <DecisionForm
          candidateId={link.id}
          initialDecision={link.hrDecision}
          initialNotes={link.hrNotes ?? ""}
          canEdit={roleAtLeast(ctx.role, "RECRUITER")}
        />
      </div>
    </div>
  );
}
