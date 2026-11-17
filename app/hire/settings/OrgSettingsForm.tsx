"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

interface Props {
  initial: { name: string; billingEmail: string; gstin: string };
  canEdit: boolean;
}

export default function OrgSettingsForm({ initial, canEdit }: Props) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [billingEmail, setBillingEmail] = useState(initial.billingEmail);
  const [gstin, setGstin] = useState(initial.gstin);
  const [saving, setSaving] = useState(false);

  const dirty =
    name !== initial.name ||
    billingEmail !== initial.billingEmail ||
    gstin !== initial.gstin;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    try {
      const res = await fetch("/api/hire/orgs/current", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, billingEmail, gstin }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not save the changes");
        return;
      }

      toast.success("Settings saved");
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label className="label">
          Organisation name <span className="text-red-500">*</span>
        </label>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={!canEdit}
          required
          minLength={2}
          maxLength={120}
        />
        <p className="text-xs text-slate-400 mt-1">
          Candidates see this name in their interview invitation.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className="label">Billing email</label>
          <input
            type="email"
            className="input"
            value={billingEmail}
            onChange={(e) => setBillingEmail(e.target.value)}
            disabled={!canEdit}
            placeholder="accounts@company.com"
          />
        </div>
        <div>
          <label className="label">GSTIN</label>
          <input
            className="input font-mono text-sm"
            value={gstin}
            onChange={(e) => setGstin(e.target.value.toUpperCase())}
            disabled={!canEdit}
            placeholder="22AAAAA0000A1Z5"
            maxLength={20}
          />
        </div>
      </div>

      {canEdit && (
        <div className="flex justify-end border-t border-slate-200 pt-4">
          <button type="submit" disabled={saving || !dirty} className="btn-primary">
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Saving…
              </>
            ) : (
              "Save changes"
            )}
          </button>
        </div>
      )}
    </form>
  );
}
