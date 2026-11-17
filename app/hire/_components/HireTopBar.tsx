"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, ChevronDown, Plus, Wallet } from "lucide-react";
import { toast } from "sonner";
import type { OrgOption } from "@/lib/org";

interface Props {
  orgs: OrgOption[];
  activeOrgId: string;
  creditBalance: number;
  unlimitedCredits?: boolean;
  userName: string;
}

export default function HireTopBar({ orgs, activeOrgId, creditBalance, unlimitedCredits, userName }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const active = orgs.find((o) => o.id === activeOrgId);

  const initials =
    userName
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "U";

  async function switchOrg(orgId: string) {
    if (orgId === activeOrgId) {
      setOpen(false);
      return;
    }

    const res = await fetch("/api/hire/orgs/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orgId }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      toast.error(body.error ?? "Could not switch organisation");
      return;
    }

    setOpen(false);
    startTransition(() => router.refresh());
  }

  return (
    <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-end gap-3 print:hidden">
      <div
        className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-sm"
        title="1 credit = 15 minutes of interview time"
      >
        <Wallet size={14} className="text-emerald-600" />
        <span className="font-semibold text-emerald-700">{unlimitedCredits ? "Unlimited" : creditBalance.toFixed(2)}</span>
        <span className="text-emerald-600/70 text-xs">credits</span>
      </div>

      <div className="relative">
        <button
          onClick={() => setOpen((v) => !v)}
          disabled={pending}
          className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <Building2 size={15} className="text-slate-400" />
          <span className="max-w-[180px] truncate">{active?.name ?? "Select organisation"}</span>
          <ChevronDown size={15} className="text-slate-400" />
        </button>

        {open && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
            <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white shadow-lg z-20 py-2">
              <div className="px-3.5 py-1.5 text-xs font-medium text-slate-400">
                Switch organisation
              </div>

              {orgs.map((org) => (
                <button
                  key={org.id}
                  onClick={() => switchOrg(org.id)}
                  className="w-full text-left px-3.5 py-2 hover:bg-slate-50 flex items-start gap-2"
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-slate-900 truncate">{org.name}</div>
                    <div className="text-xs text-slate-400 truncate">
                      Created by: {org.createdByName}
                    </div>
                  </div>
                  {org.id === activeOrgId && (
                    <Check size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  )}
                </button>
              ))}

              <div className="border-t border-slate-100 mt-1.5 pt-1.5">
                <a
                  href="/onboarding"
                  className="flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-indigo-600 hover:bg-indigo-50"
                >
                  <Plus size={15} /> Create new organisation
                </a>
              </div>
            </div>
          </>
        )}
      </div>

      <div
        className="w-9 h-9 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-semibold text-xs shrink-0"
        title={userName}
      >
        {initials}
      </div>
    </header>
  );
}
