"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { HR_DECISION_CONFIG, type HrDecision } from "@/types/interview";

interface Props {
  candidateId: string;
  initialDecision: HrDecision;
  initialNotes: string;
  canEdit: boolean;
}

export function PrintButton() {
  return (
    <button onClick={() => window.print()} className="btn-secondary text-sm py-2 print:hidden">
      <Printer size={15} /> Download / print PDF
    </button>
  );
}

export default function DecisionForm({ candidateId, initialDecision, initialNotes, canEdit }: Props) {
  const router = useRouter();
  const [decision, setDecision] = useState<HrDecision>(initialDecision);
  const [notes, setNotes] = useState(initialNotes);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const res = await fetch(`/api/hire/candidates/${candidateId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hrDecision: decision, hrNotes: notes }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not save");
        return;
      }
      toast.success("Decision saved");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid sm:grid-cols-4 gap-2">
        {(Object.keys(HR_DECISION_CONFIG) as HrDecision[]).map((d) => (
          <button
            key={d}
            type="button"
            disabled={!canEdit}
            onClick={() => setDecision(d)}
            className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
              decision === d
                ? `${HR_DECISION_CONFIG[d].className} border-transparent ring-2 ring-offset-1 ring-indigo-400`
                : "border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {HR_DECISION_CONFIG[d].label}
          </button>
        ))}
      </div>
      <textarea
        className="input text-sm"
        rows={3}
        value={notes}
        disabled={!canEdit}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Notes for the senior interviewer: what to focus on, concerns to verify…"
        maxLength={4000}
      />
      {canEdit && (
        <div className="flex justify-end print:hidden">
          <button onClick={save} disabled={saving} className="btn-primary text-sm">
            {saving ? <Loader2 size={15} className="animate-spin" /> : null} Save decision
          </button>
        </div>
      )}
    </div>
  );
}
