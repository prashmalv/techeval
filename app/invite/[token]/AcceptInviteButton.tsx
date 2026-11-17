"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function AcceptInviteButton({
  token,
  orgName,
}: {
  token: string;
  orgName: string;
}) {
  const [accepting, setAccepting] = useState(false);

  async function accept() {
    setAccepting(true);
    try {
      const res = await fetch(`/api/hire/invites/${token}/accept`, { method: "POST" });
      const body = await res.json();

      if (!res.ok) {
        toast.error(body.error ?? "Could not accept the invitation");
        setAccepting(false);
        return;
      }

      toast.success(`You have joined ${orgName}`);
      // Full navigation so the active-org cookie set by the API is picked up.
      window.location.href = "/hire/jobs";
    } catch {
      toast.error("Network error. Please try again.");
      setAccepting(false);
    }
  }

  return (
    <button onClick={accept} disabled={accepting} className="btn-primary w-full mt-6">
      {accepting ? (
        <>
          <Loader2 size={16} className="animate-spin" /> Joining…
        </>
      ) : (
        `Join ${orgName}`
      )}
    </button>
  );
}
