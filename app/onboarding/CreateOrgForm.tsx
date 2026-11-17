"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function CreateOrgForm({ defaultBillingEmail }: { defaultBillingEmail: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [billingEmail, setBillingEmail] = useState(defaultBillingEmail);
  const [gstin, setGstin] = useState("");
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    try {
      const res = await fetch("/api/hire/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, billingEmail, gstin }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not create the organisation");
        return;
      }

      toast.success(`${body.org.name} is ready`);
      // Full navigation so the new org cookie is picked up by the server layout.
      window.location.href = "/hire/jobs";
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <div>
        <label className="label">
          Organisation name <span className="text-red-500">*</span>
        </label>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Uneecops Technologies"
          required
          minLength={2}
          maxLength={120}
        />
      </div>

      <div>
        <label className="label">Billing email</label>
        <input
          type="email"
          className="input"
          value={billingEmail}
          onChange={(e) => setBillingEmail(e.target.value)}
          placeholder="accounts@company.com"
        />
        <p className="text-xs text-slate-400 mt-1">Invoices for credit purchases go here.</p>
      </div>

      <div>
        <label className="label">GSTIN (optional)</label>
        <input
          className="input font-mono text-sm"
          value={gstin}
          onChange={(e) => setGstin(e.target.value.toUpperCase())}
          placeholder="22AAAAA0000A1Z5"
          maxLength={20}
        />
      </div>

      <button type="submit" disabled={saving || name.trim().length < 2} className="btn-primary w-full">
        {saving ? (
          <>
            <Loader2 size={16} className="animate-spin" /> Creating…
          </>
        ) : (
          "Create organisation"
        )}
      </button>

      <p className="text-xs text-center text-slate-400">
        You will get 4 free credits (1 hour of interview time) to try it out.
      </p>
    </form>
  );
}
