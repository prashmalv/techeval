"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MailCheck } from "lucide-react";
import { toast } from "sonner";

export default function VerifyEmailCard({ email }: { email: string }) {
  const router = useRouter();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    try {
      const res = await fetch("/api/candidate/verify-email", { method: "POST" });
      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not send the code");
        return;
      }
      if (body.alreadyVerified) {
        router.refresh();
        return;
      }
      setSent(true);
      toast.success(`Code sent to ${email}`);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/candidate/verify-email", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Verification failed");
        return;
      }
      toast.success("Email verified");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-5 border-l-4 border-l-indigo-500">
      <div className="flex items-start gap-3">
        <MailCheck size={22} className="text-indigo-600 shrink-0 mt-0.5" />
        <div className="flex-1">
          <h3 className="font-semibold text-slate-900">You have interview rounds waiting</h3>
          <p className="text-sm text-slate-500 mt-1">
            To protect your interviews, confirm you own <strong>{email}</strong>. We will email you a
            6-digit code.
          </p>

          {!sent ? (
            <button onClick={send} disabled={busy} className="btn-primary text-sm mt-3">
              {busy ? <Loader2 size={15} className="animate-spin" /> : null} Send verification code
            </button>
          ) : (
            <form onSubmit={verify} className="flex flex-wrap items-center gap-2 mt-3">
              <input
                className="input w-40 font-mono tracking-widest text-center"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                autoFocus
              />
              <button type="submit" disabled={busy || code.length !== 6} className="btn-primary text-sm">
                {busy ? <Loader2 size={15} className="animate-spin" /> : null} Verify
              </button>
              <button type="button" onClick={send} disabled={busy} className="text-xs text-indigo-600 hover:underline">
                Resend code
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
