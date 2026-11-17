"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import type { NextRound } from "@/lib/next-round";

const AUTO_CONTINUE_SECONDS = 10;

/**
 * Shown when a round finishes: looks up the candidate's next round and moves
 * them on automatically after a short countdown, so one link covers them all.
 */
export default function NextRoundCta({ token, initial }: { token: string; initial?: NextRound | null }) {
  const [next, setNext] = useState<NextRound | null | undefined>(initial);
  const [seconds, setSeconds] = useState(AUTO_CONTINUE_SECONDS);

  useEffect(() => {
    if (initial !== undefined) return;
    // Retry briefly: the round may still be closing out on the server.
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const res = await fetch(`/api/live/${token}/next`, { cache: "no-store" });
        const body = await res.json();
        if (body.next || attempts >= 2) {
          setNext(body.next ?? null);
          return;
        }
      } catch {
        // fall through to retry
      }
      attempts += 1;
      timer = setTimeout(load, 2000);
    };
    void load();
    return () => clearTimeout(timer);
  }, [token, initial]);

  useEffect(() => {
    if (!next) return;
    if (seconds <= 0) {
      window.location.href = next.path;
      return;
    }
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [next, seconds]);

  if (next === undefined) {
    return (
      <p className="text-xs text-slate-400 mt-5 flex items-center justify-center gap-1.5">
        <Loader2 size={12} className="animate-spin" /> Checking for your next round…
      </p>
    );
  }
  if (!next) return null;

  return (
    <div className="mt-6 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-4 text-left">
      <div className="text-sm font-semibold text-indigo-900">Next: {next.roundName}</div>
      <p className="text-xs text-indigo-900/70 mt-1">
        {next.roundType === "WRITTEN"
          ? `Written case study · ${next.durationMinutes} minutes once you start. Your camera is not needed.`
          : `AI voice interview · about ${next.durationMinutes} minutes. Camera and microphone are needed.`}
      </p>
      <a href={next.path} className="btn-primary w-full justify-center mt-3 text-sm">
        Continue now <ArrowRight size={14} />
      </a>
      <p className="text-xs text-indigo-900/60 mt-2 text-center">Continuing automatically in {seconds}s…</p>
    </div>
  );
}
