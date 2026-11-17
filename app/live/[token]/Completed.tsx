"use client";

import Image from "next/image";
import { CheckCircle2 } from "lucide-react";
import NextRoundCta from "@/app/_components/NextRoundCta";

export default function Completed({
  token,
  candidateName,
  orgName,
}: {
  token: string;
  candidateName: string;
  orgName: string;
}) {
  const firstName = candidateName.split(" ")[0];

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

        <div className="card p-8 text-center">
          <div className="w-14 h-14 rounded-full bg-emerald-50 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 size={28} className="text-emerald-500" />
          </div>

          <h1 className="text-xl font-bold text-slate-900">Thank you, {firstName}!</h1>
          <p className="text-sm text-slate-500 mt-2.5 leading-relaxed">
            Your interview has been submitted to {orgName}. Their hiring team will review it and get
            back to you about next steps.
          </p>

          <NextRoundCta token={token} />

          <p className="text-xs text-slate-400 mt-5 pt-5 border-t border-slate-100">
            If no further round is shown, you can close this window now.
          </p>
        </div>
      </div>
    </div>
  );
}
