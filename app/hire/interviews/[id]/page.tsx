import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { format } from "date-fns";
import { CalendarClock, ChevronLeft, Clock, FileBarChart, Monitor, ShieldAlert } from "lucide-react";
import { generateSasUrl } from "@/lib/azure-storage";
import prisma from "@/lib/prisma";
import { getOrgContext } from "@/lib/org";
import { interviewJoinUrl } from "@/lib/tokens";
import {
  INTERVIEW_STATUS_BADGE,
  PROCTOR_EVENT_CONFIG,
  RECOMMENDATION_BADGE,
  type QuestionAnalysis,
  type SkillScore,
  type WrittenAnswer,
  type WrittenQuestion,
  type WrittenTelemetry,
} from "@/types/interview";
import InterviewReportTabs from "./InterviewReportTabs";
import WrittenQuestionsPanel from "./WrittenQuestionsPanel";
import WrittenReport from "./WrittenReport";
import RetryEvaluationButton from "./RetryEvaluationButton";
import CopyField from "../../_components/CopyField";

export default async function InterviewDetailPage({ params }: { params: { id: string } }) {
  const ctx = await getOrgContext();
  if (!ctx) redirect("/onboarding");

  const interview = await prisma.interview.findFirst({
    where: { id: params.id, orgId: ctx.orgId },
    include: {
      applicant: true,
      job: { select: { id: true, title: true } },
      round: true,
      aiInterviewer: { select: { name: true, headline: true } },
      evaluation: true,
      messages: { orderBy: { sequence: "asc" } },
      proctorEvents: { orderBy: { occurredAt: "asc" } },
      written: true,
    },
  });

  if (!interview) notFound();

  // Interview artifacts live in a private container; hand the browser
  // short-lived signed links instead of raw blob URLs.
  await Promise.all(
    interview.proctorEvents.map(async (e) => {
      if (e.screenshotUrl) e.screenshotUrl = await generateSasUrl(e.screenshotUrl, 120);
    })
  );
  if (interview.videoUrl) interview.videoUrl = await generateSasUrl(interview.videoUrl, 120);

  const isWritten = interview.round.type === "WRITTEN";
  const candidateLink = await prisma.jobApplicant.findUnique({
    where: { jobId_applicantId: { jobId: interview.jobId, applicantId: interview.applicantId } },
    select: { id: true },
  });

  const referenceFace = interview.referenceFaceUrl
    ? await generateSasUrl(interview.referenceFaceUrl, 60)
    : null;
  const identityEvents = interview.proctorEvents.filter(
    (e) => e.type === "FACE_MISMATCH" || e.type === "MULTIPLE_VOICES" || e.type === "MULTIPLE_FACES"
  );

  const writtenQuestions = (interview.written?.questions ?? null) as unknown as WrittenQuestion[] | null;
  const writtenAnswers = await Promise.all(
    ((interview.written?.answers ?? []) as unknown as WrittenAnswer[]).map(async (a) => ({
      ...a,
      // Answer documents live in a private container; links are short-lived.
      fileLink: a.fileUrl ? await generateSasUrl(a.fileUrl, 60) : null,
    }))
  );

  const evaluation = interview.evaluation;
  const rec = evaluation ? RECOMMENDATION_BADGE[evaluation.recommendation] : null;

  // Group proctoring events by type for the evidence strip.
  const eventGroups = Object.entries(
    interview.proctorEvents.reduce<Record<string, typeof interview.proctorEvents>>((acc, ev) => {
      (acc[ev.type] ??= []).push(ev);
      return acc;
    }, {})
  );

  return (
    <div className="p-6 max-w-6xl mx-auto animate-fade-in">
      <div className="mb-5">
        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            href="/hire/interviews"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
            aria-label="Back to interviews"
          >
            <ChevronLeft size={20} />
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">{interview.applicant.name}</h1>
          <span className={`${INTERVIEW_STATUS_BADGE[interview.status]} text-xs`}>
            {interview.status.charAt(0) +
              interview.status.slice(1).toLowerCase().replace("_", " ")}
          </span>
        </div>

        <div className="ml-9 mt-1 text-sm text-slate-500">
          <Link href={`/hire/jobs/${interview.job.id}`} className="hover:text-indigo-600">
            {interview.job.title}
          </Link>
          {" · "}
          {interview.applicant.email}
        </div>

        <div className="ml-9 mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <CalendarClock size={13} />
            Scheduled: {format(interview.scheduledAt, "dd/MM/yyyy, h:mm a")}
          </span>
          {interview.endedAt && (
            <span className="flex items-center gap-1.5">
              <Clock size={13} />
              Completed: {format(interview.endedAt, "dd/MM/yyyy")},{" "}
              {Math.round((interview.durationSeconds ?? 0) / 60)} minutes
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <Monitor size={13} /> Round: {interview.round.name}
          </span>
          {interview.aiInterviewer && <span>Interviewer: {interview.aiInterviewer.name}</span>}
          {isWritten && <span>Written case study · {interview.round.questionCount} question(s)</span>}
          {candidateLink && (
            <Link
              href={`/hire/candidates/${candidateLink.id}`}
              className="flex items-center gap-1.5 font-semibold text-indigo-600 hover:text-indigo-700"
            >
              <FileBarChart size={13} /> Full candidate report (all rounds)
            </Link>
          )}
        </div>
      </div>

      {isWritten && (interview.status !== "COMPLETED" || !evaluation) && (
        <WrittenQuestionsPanel
          interviewId={interview.id}
          initialQuestions={writtenQuestions}
          editable={interview.status === "SCHEDULED"}
          status={interview.status}
        />
      )}

      {evaluation ? (
        <>
          <div className="card border-l-4 border-l-indigo-600 p-6 mb-6">
            <div className="mb-5">
              <div className="text-xs uppercase tracking-wide text-slate-400 mb-2">Summary</div>
              <p className="text-sm text-slate-700 leading-relaxed">{evaluation.summary}</p>
            </div>

            <div className="border-t border-slate-200 pt-4 mb-5">
              <div className="text-xs uppercase tracking-wide text-slate-400 mb-1.5">
                Recommendation
              </div>
              <div className="flex items-center gap-3">
                {rec && (
                  <span className={`text-base font-bold px-3 py-1 rounded-full ${rec.className}`}>
                    {rec.label}
                  </span>
                )}
                <span className="text-sm text-slate-500">
                  Overall score{" "}
                  <strong className="text-slate-900">
                    {evaluation.overallScore.toFixed(1)}/100
                  </strong>
                </span>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4">
              <div className="text-xs uppercase tracking-wide text-slate-400 mb-2">
                {isWritten ? "Browser monitoring" : "Proctoring analysis"}
              </div>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-sm text-slate-500">
                  {isWritten ? "AI use flagged:" : "Cheating detected:"}
                </span>
                <span
                  className={`text-sm font-bold ${
                    evaluation.cheatingDetected ? "text-red-600" : "text-emerald-600"
                  }`}
                >
                  {evaluation.cheatingDetected ? "Yes" : "No"}
                </span>
              </div>
              <div className="text-xs text-slate-400 mb-1">Evidence</div>
              <p className="text-sm text-slate-700 leading-relaxed">
                {evaluation.proctoringSummary}
              </p>
            </div>
          </div>

          {isWritten ? (
            <WrittenReport
              contentScore={evaluation.contentScore}
              overallScore={evaluation.overallScore}
              communicationScore={evaluation.communicationScore}
              aiUsageLikelihood={evaluation.aiUsageLikelihood}
              aiUsageAnalysis={evaluation.aiUsageAnalysis}
              aiUsageSignals={evaluation.aiUsageSignals}
              consistencyNotes={evaluation.consistencyNotes}
              suggestedCrossQuestions={evaluation.suggestedCrossQuestions}
              skillScores={evaluation.skillScores as unknown as SkillScore[]}
              questionAnalysis={evaluation.questionAnalysis as unknown as QuestionAnalysis[]}
              strengths={evaluation.strengths}
              areasForGrowth={evaluation.areasForGrowth}
              questions={writtenQuestions ?? []}
              answers={writtenAnswers}
              telemetry={(interview.written?.telemetry ?? {}) as unknown as Record<string, WrittenTelemetry>}
            />
          ) : (
          <InterviewReportTabs
            skillScores={evaluation.skillScores as unknown as SkillScore[]}
            questionAnalysis={evaluation.questionAnalysis as unknown as QuestionAnalysis[]}
            strengths={evaluation.strengths}
            areasForGrowth={evaluation.areasForGrowth}
            communicationScore={evaluation.communicationScore}
            messages={interview.messages.map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              spokenAt: m.spokenAt.toISOString(),
            }))}
            interviewerName={interview.aiInterviewer?.name ?? "Interviewer"}
            candidateName={interview.applicant.name}
          />
          )}
        </>
      ) : (
        <div className="card p-8 text-center mb-6">
          <ShieldAlert size={30} className="mx-auto text-slate-300 mb-3" />
          <p className="text-slate-600 font-medium">No evaluation report yet.</p>
          <p className="text-sm text-slate-400 mt-1 max-w-md mx-auto">
            {interview.status === "SCHEDULED"
              ? "The report is generated once the candidate completes the interview."
              : interview.status === "IN_PROGRESS"
                ? "This interview is running now. The report appears when it finishes."
                : interview.status === "COMPLETED"
                  ? "Report generation did not finish for this interview. Generate it now — the transcript and evidence are saved."
                  : "This interview did not produce a report."}
          </p>
          {interview.status === "COMPLETED" && !isWritten && (
            <RetryEvaluationButton interviewId={interview.id} />
          )}

          {interview.status === "SCHEDULED" && (
            <div className="mt-5 max-w-lg mx-auto text-left">
              <label className="label text-xs">Candidate join link</label>
              <CopyField
                value={interviewJoinUrl(interview.accessToken, interview.round.type)}
                hint={`Valid until ${format(interview.expiresAt, "d MMM yyyy, h:mm a")}`}
              />
            </div>
          )}
        </div>
      )}

      {!isWritten && (referenceFace || identityEvents.length > 0) && (
        <div className="card p-5 mb-6">
          <h2 className="text-sm font-semibold text-slate-800 mb-3">Identity &amp; voice checks</h2>
          <div className="flex flex-col sm:flex-row gap-5">
            <div className="shrink-0">
              {referenceFace ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={referenceFace}
                  alt="Reference photo taken at the start of the interview"
                  className="w-44 rounded-lg border border-slate-200"
                />
              ) : (
                <div className="w-44 aspect-video rounded-lg bg-slate-100 flex items-center justify-center text-xs text-slate-400">
                  No clear reference frame
                </div>
              )}
              <div className="text-xs text-slate-400 mt-1.5">Reference photo (start of interview)</div>
            </div>
            <div className="flex-1 min-w-0">
              {identityEvents.length === 0 ? (
                <p className="text-sm text-emerald-700">
                  Every analysed frame matched the reference photo, and no second voice was detected.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {identityEvents.map((e) => (
                    <li key={e.id} className="flex gap-3 text-sm">
                      <span className="text-xs text-slate-400 w-16 shrink-0 pt-0.5">
                        {format(e.occurredAt, "h:mm:ss a")}
                      </span>
                      <div className="min-w-0">
                        <span className="font-semibold text-red-700">
                          {PROCTOR_EVENT_CONFIG[e.type]?.label ?? e.type}
                        </span>
                        {e.detail && <p className="text-slate-700">{e.detail}</p>}
                        {e.screenshotUrl && (
                          <a href={e.screenshotUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-600 hover:underline">
                            View frame
                          </a>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {eventGroups.length > 0 && (
        <div className="card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-emerald-50/40 flex items-start gap-2.5">
            <ShieldAlert size={17} className="text-emerald-600 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-800">Interview evidences</h2>
              <p className="text-xs text-slate-500 mt-0.5">Recordings &amp; proctoring events</p>
            </div>
          </div>

          <div className="p-5">
            <div className="flex items-center justify-between mb-3.5">
              <div className="text-xs uppercase tracking-wide text-slate-400">
                Proctoring events
              </div>
              <div className="text-xs text-slate-400">
                {eventGroups.length} types · {interview.proctorEvents.length} captures
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {eventGroups.map(([type, events]) => {
                const config = PROCTOR_EVENT_CONFIG[type as keyof typeof PROCTOR_EVENT_CONFIG];
                const withShot = events.find((e) => e.screenshotUrl);

                return (
                  <div key={type} className="rounded-xl border border-slate-200 overflow-hidden">
                    <div className="relative aspect-video bg-slate-900">
                      {withShot?.screenshotUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={withShot.screenshotUrl}
                          alt={config?.label ?? type}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-600 text-xs">
                          No capture
                        </div>
                      )}
                      <span className="absolute bottom-2 left-2 rounded bg-red-600 px-1.5 py-0.5 text-xs font-medium text-white">
                        {format(events[0].occurredAt, "h:mm:ss a")}
                      </span>
                      {events.length > 1 && (
                        <span className="absolute top-2 right-2 rounded bg-slate-900/70 px-1.5 py-0.5 text-xs text-white">
                          {events.length}
                        </span>
                      )}
                    </div>

                    <div className="p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-semibold text-slate-900">
                          {config?.label ?? type}
                        </div>
                        <span className="text-xs text-slate-400 shrink-0">
                          {events.length} capture{events.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                        {config?.description ?? ""}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {interview.videoUrl && (
              <div className="mt-6">
                <div className="text-xs uppercase tracking-wide text-slate-400 mb-2.5">
                  Recording
                </div>
                <video
                  controls
                  src={interview.videoUrl}
                  className="w-full rounded-xl bg-slate-900 max-h-[480px]"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
