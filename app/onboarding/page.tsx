import Link from "next/link";
import Image from "next/image";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { listOrgOptions } from "@/lib/org";
import CreateOrgForm from "./CreateOrgForm";

export default async function OnboardingPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const existing = await listOrgOptions(session.user.id);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg">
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

        <div className="card p-7">
          <h1 className="text-xl font-bold text-slate-900">
            {existing.length > 0 ? "Create a new organisation" : "Set up your organisation"}
          </h1>
          <p className="text-sm text-slate-500 mt-1.5">
            {existing.length > 0
              ? "Each organisation keeps its own jobs, applicants, interviews and credits."
              : "An organisation holds your jobs, applicants, interviews and credits. You can create more later."}
          </p>

          <CreateOrgForm defaultBillingEmail={session.user.email ?? ""} />
        </div>

        {existing.length > 0 && (
          <div className="text-center mt-5">
            <Link
              href="/hire/jobs"
              className="text-sm text-slate-500 hover:text-slate-700 inline-flex items-center gap-1.5"
            >
              <ArrowLeft size={14} /> Back to {existing[0].name}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
