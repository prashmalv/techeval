"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

export default function RetryEvaluationButton({ interviewId }: { interviewId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function retry() {
    setBusy(true);
    try {
      const res = await fetch(`/api/hire/interviews/${interviewId}/evaluate`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not generate the report");
        return;
      }
      toast.success("Report generated");
      router.refresh();
    } catch {
      toast.error("Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button onClick={retry} disabled={busy} className="btn-primary text-sm mt-4">
      {busy ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
      {busy ? "Generating report… (up to a minute)" : "Generate report now"}
    </button>
  );
}
