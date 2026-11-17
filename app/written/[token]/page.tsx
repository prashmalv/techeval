import Image from "next/image";
import { redirect } from "next/navigation";
import { AlertCircle, CalendarClock, CheckCircle2, Clock } from "lucide-react";
import { resolveLiveSession } from "@/lib/live/session";
import { pastDeadline, SUBMIT_GRACE_SECONDS, writtenDeadline } from "@/lib/written/access";
import { finaliseWritten } from "@/lib/written/service";
import WrittenClient from "./WrittenClient";
import { findNextRound } from "@/lib/next-round";
import NextRoundCta from "@/app/_components/NextRoundCta";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const DENIAL_ICON = {
  ALREADY_COMPLETED: CheckCircle2,
  TOO_EARLY: CalendarClock,
} as const;

export default async function WrittenRoundPage({ params }: { params: { token: string } }) {
  const result = await resolveLiveSession(params.token);

  if (!result.ok) {
    const Icon = DENIAL_ICON[result.reason as keyof typeof DENIAL_ICON] ?? AlertCircle;
    const positive = result.reason === "ALREADY_COMPLETED";
    return (
      <Shell>
        <div className="card p-8 text-center">
          <Icon size={34} className={`mx-auto mb-4 ${positive ? "text-emerald-500" : "text-amber-500"}`} />
          <h1 className="text-lg font-bold text-slate-900">
            {positive ? "Round complete" : "This round is not available"}
          </h1>
          <p className="text-sm text-slate-500 mt-2 max-w-sm mx-auto leading-relaxed">
            {result.reason === "ALREADY_COMPLETED"
              ? "You have already submitted this round. Thank you!"
              : result.message}
          </p>
          {positive && <NextRoundCta token={params.token} initial={await findNextRound(params.token)} />}
        </div>
      </Shell>
    );
  }

  const session = result.session;
  if (session.round.type !== "WRITTEN") redirect(`/live/${params.token}`);

  // The candidate left without submitting and time has run out: submit what was saved.
  if (session.status === "IN_PROGRESS" && pastDeadline(session, SUBMIT_GRACE_SECONDS)) {
    await finaliseWritten(session.id).catch((err) => console.error("Auto-submit failed:", err));
    return (
      <Shell>
        <div className="card p-8 text-center">
          <CheckCircle2 size={34} className="mx-auto mb-4 text-emerald-500" />
          <h1 className="text-lg font-bold text-slate-900">Time is up</h1>
          <p className="text-sm text-slate-500 mt-2 max-w-sm mx-auto leading-relaxed">
            The time for this round has ended and your saved answers have been submitted.
          </p>
        </div>
      </Shell>
    );
  }

  return (
    <WrittenClient
      token={params.token}
      alreadyStarted={session.status === "IN_PROGRESS"}
      candidateName={session.applicant.name}
      orgName={session.org.name}
      jobTitle={session.job.title}
      roundName={session.round.name}
      durationMinutes={session.round.durationMinutes}
      questionCount={session.round.questionCount}
      deadline={writtenDeadline(session)?.toISOString() ?? null}
    />
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-2.5 mb-8">
          <Image src="/rlai-logo.png" alt="RLAI" width={72} height={37} className="object-contain" unoptimized />
          <div>
            <div className="text-base font-bold text-slate-900 leading-none">Written case study</div>
            <div className="text-xs text-slate-400 mt-0.5">by RLAI TechEval</div>
          </div>
        </div>
        {children}
        <p className="text-center text-xs text-slate-400 mt-6 flex items-center justify-center gap-1.5">
          <Clock size={12} /> Need help? Reply to your invitation email.
        </p>
      </div>
    </div>
  );
}
