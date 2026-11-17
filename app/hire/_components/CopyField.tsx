"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";

/**
 * Falls back to a hidden textarea + execCommand when the async clipboard API is
 * unavailable — that happens on plain-HTTP origins and in some embedded
 * browsers, which is exactly where a recruiter might be copying a link.
 */
export async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to the legacy path.
  }

  try {
    const area = document.createElement("textarea");
    area.value = value;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function CopyButton({
  value,
  label = "Copy",
  className,
  disabled,
  title,
}: {
  value: string;
  label?: string;
  className?: string;
  disabled?: boolean;
  title?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    const ok = await copyText(value);
    if (!ok) {
      toast.error("Could not copy. Select the link and copy it manually.");
      return;
    }
    setCopied(true);
    toast.success("Interview link copied");
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={onCopy}
      disabled={disabled}
      title={title}
      className={cn("btn-secondary text-xs py-1.5 px-3 shrink-0", className)}
    >
      {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
      {label}
    </button>
  );
}

/** Read-only link box with a copy button beside it. */
export default function CopyField({
  value,
  hint,
  disabled,
}: {
  value: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <input
          readOnly
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          className="input text-xs py-1.5 font-mono bg-slate-50"
        />
        <CopyButton value={value} disabled={disabled} />
      </div>
      {hint && <p className="text-xs text-slate-400 mt-1.5">{hint}</p>}
    </div>
  );
}
