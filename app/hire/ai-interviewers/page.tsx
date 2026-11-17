import { redirect } from "next/navigation";
import { UserCircle2 } from "lucide-react";
import prisma from "@/lib/prisma";
import { getOrgContext } from "@/lib/org";
import InterviewerGrid from "./InterviewerGrid";

export default async function AIInterviewersPage() {
  const ctx = await getOrgContext();
  if (!ctx) redirect("/onboarding");

  const interviewers = await prisma.aIInterviewer.findMany({
    where: { orgId: ctx.orgId },
    include: {
      createdBy: { select: { name: true } },
      _count: { select: { rounds: true, interviews: true } },
    },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
  });

  return (
    <div className="p-6 max-w-7xl mx-auto animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">AI Interviewers</h1>
        <p className="text-slate-500 mt-1">
          Create and manage the AI personas that run your interviews
        </p>
      </div>

      {interviewers.length === 0 ? (
        <div className="card py-16 text-center">
          <UserCircle2 size={34} className="mx-auto text-slate-300 mb-3" />
          <p className="text-slate-600 font-medium">No AI interviewers yet.</p>
          <p className="text-sm text-slate-400 mt-1 mb-5 max-w-md mx-auto">
            An interviewer defines the voice, tone and questioning style used in a round. Create one
            before scheduling interviews.
          </p>
          <div className="flex justify-center">
            <InterviewerGrid interviewers={[]} emptyStateOnly />
          </div>
        </div>
      ) : (
        <InterviewerGrid
          interviewers={interviewers.map((i) => ({
            id: i.id,
            name: i.name,
            headline: i.headline,
            style: i.style,
            avatarUrl: i.avatarUrl,
            voice: i.voice,
            locale: i.locale,
            persona: i.persona,
            greeting: i.greeting,
            isActive: i.isActive,
            createdByName: i.createdBy.name,
            roundCount: i._count.rounds,
            interviewCount: i._count.interviews,
          }))}
        />
      )}
    </div>
  );
}
