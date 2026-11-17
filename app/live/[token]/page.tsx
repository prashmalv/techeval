import Image from "next/image";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { AlertCircle, CalendarClock, CheckCircle2, Clock } from "lucide-react";
import { resolveLiveSession } from "@/lib/live/session";
import { buildInterviewerContext } from "@/lib/live/context";
import LiveClient from "./LiveClient";
import { resolveAvatar } from "@/lib/avatars";
import { findNextRound } from "@/lib/next-round";
import NextRoundCta from "@/app/_components/NextRoundCta";

export const dynamic = "force-dynamic";

const DENIAL_ICON = {
  ALREADY_COMPLETED: CheckCircle2,
  TOO_EARLY: CalendarClock,
} as const;

export default async function LiveInterviewPage({ params }: { params: { token: string } }) {
  const result = await resolveLiveSession(params.token);

  if (!result.ok) {
    const Icon =
      DENIAL_ICON[result.reason as keyof typeof DENIAL_ICON] ?? AlertCircle;
    const positive = result.reason === "ALREADY_COMPLETED";

    return (
      <Shell>
        <div className="card p-8 text-center">
          <Icon
            size={34}
            className={`mx-auto mb-4 ${positive ? "text-emerald-500" : "text-amber-500"}`}
          />
          <h1 className="text-lg font-bold text-slate-900">
            {positive ? "Interview complete" : "This interview is not available"}
          </h1>
          <p className="text-sm text-slate-500 mt-2 max-w-sm mx-auto leading-relaxed">
            {result.message}
          </p>
          {positive && <NextRoundCta token={params.token} initial={await findNextRound(params.token)} />}
        </div>
      </Shell>
    );
  }

  const session = result.session;
  if (session.round.type === "WRITTEN") redirect(`/written/${params.token}`);
  const ctx = buildInterviewerContext(session);

  return (
    <LiveClient
      token={params.token}
      alreadyStarted={session.status === "IN_PROGRESS"}
      candidateName={session.applicant.name}
      orgName={session.org.name}
      jobTitle={session.job.title}
      roundName={session.round.name}
      durationMinutes={session.round.durationMinutes}
      scheduledAt={session.scheduledAt.toISOString()}
      interviewerName={ctx.interviewerName}
      interviewerHeadline={ctx.interviewerHeadline}
      interviewerAvatarUrl={resolveAvatar(
        session.aiInterviewer?.avatarUrl,
        session.aiInterviewer?.voice ?? "en-IN-NeerjaNeural",
        ctx.interviewerName
      )}
      formattedSlot={format(session.scheduledAt, "EEEE, d MMMM yyyy 'at' h:mm a")}
    />
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-2.5 mb-8">
          <Image
            src="/rlai-logo.png"
            alt="RLAI"
            width={72}
            height={37}
            className="object-contain"
            unoptimized
          />
          <div>
            <div className="text-base font-bold text-slate-900 leading-none">AI Interviewer</div>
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
