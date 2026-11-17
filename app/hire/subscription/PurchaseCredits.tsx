"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Minus, Percent, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  CREDIT_PACKS,
  MINUTES_PER_CREDIT,
  VOLUME_TIERS,
  buildOrderSummary,
  volumeDiscountPct,
} from "@/types/interview";

export default function PurchaseCredits() {
  const router = useRouter();
  const [packId, setPackId] = useState(CREDIT_PACKS[0].id);
  const [quantity, setQuantity] = useState(1);
  const [buying, setBuying] = useState(false);

  const pack = CREDIT_PACKS.find((p) => p.id === packId) ?? CREDIT_PACKS[0];
  const summary = useMemo(() => buildOrderSummary(pack, quantity), [pack, quantity]);
  const currentTierDiscount = volumeDiscountPct(quantity);

  async function buy() {
    setBuying(true);
    try {
      const res = await fetch("/api/hire/credits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId, quantity }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not complete the purchase");
        return;
      }

      toast.success(
        `${summary.creditsTotal} credits added. New balance: ${body.balance.toFixed(2)}`
      );
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBuying(false);
    }
  }

  return (
    <div className="card p-6">
      <h2 className="text-lg font-bold text-slate-900">Purchase credits</h2>
      <p className="text-sm text-slate-500 mt-1">
        1 credit = {MINUTES_PER_CREDIT} minutes of interview time.
      </p>

      <div className="grid lg:grid-cols-2 gap-6 mt-5">
        <div>
          <h3 className="text-sm font-semibold text-slate-700">Your pack</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Choose a pack and how many you want, then review the order summary.
          </p>

          <div className="space-y-2.5">
            {CREDIT_PACKS.map((p) => {
              const selected = p.id === packId;
              return (
                <button
                  key={p.id}
                  onClick={() => setPackId(p.id)}
                  className={`w-full rounded-xl border-2 px-4 py-3.5 text-left transition-colors ${
                    selected
                      ? "border-indigo-500 bg-indigo-50/40"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {p.credits} credits per pack
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-bold text-indigo-600">
                        ₹{p.priceInr.toLocaleString("en-IN")}
                      </div>
                      <div className="text-xs text-slate-400">INR</div>
                    </div>
                  </div>

                  {selected && (
                    <div
                      className="flex items-center gap-2 mt-3 pt-3 border-t border-indigo-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="text-xs text-slate-500 mr-auto">Quantity</span>
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        disabled={quantity <= 1}
                        className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                        aria-label="Decrease quantity"
                      >
                        <Minus size={13} />
                      </button>
                      <input
                        type="number"
                        value={quantity}
                        onChange={(e) =>
                          setQuantity(Math.min(100, Math.max(1, Number(e.target.value) || 1)))
                        }
                        min={1}
                        max={100}
                        className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-center text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.min(100, q + 1))}
                        disabled={quantity >= 100}
                        className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                        aria-label="Increase quantity"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-start gap-2.5">
              <Percent size={15} className="text-slate-400 mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-slate-700">Available volume offers</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pre-GST discount by pack quantity.{" "}
                  <span className="text-emerald-700 font-medium">Current</span> matches quantity.
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {VOLUME_TIERS.map((tier) => {
                const isCurrent = tier.discountPct === currentTierDiscount;
                return (
                  <div
                    key={tier.label}
                    className={`flex items-center justify-between px-4 py-2.5 text-sm ${
                      isCurrent ? "bg-emerald-50/60" : ""
                    }`}
                  >
                    <span className="text-slate-700">
                      {tier.label}
                      {isCurrent && (
                        <span className="text-xs font-semibold text-emerald-700 ml-2">CURRENT</span>
                      )}
                    </span>
                    <span
                      className={`font-semibold ${
                        tier.discountPct > 0 ? "text-emerald-700" : "text-slate-400"
                      }`}
                    >
                      {tier.discountPct > 0 ? `${tier.discountPct}% off` : "No discount"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 mt-4 p-4">
            <div className="text-xs uppercase tracking-wide text-slate-400 mb-3">Order summary</div>

            <dl className="space-y-1.5 text-sm">
              <Row label="Plan" value={summary.packName} />
              <Row label="Quantity" value={String(summary.quantity)} />
              <Row label="Credits (total)" value={String(summary.creditsTotal)} />
              {summary.discountPct > 0 && (
                <Row
                  label={`Volume discount (${summary.discountPct}%)`}
                  value={`−₹${(pack.priceInr * quantity - summary.subtotalInr).toFixed(2)}`}
                  tone="text-emerald-700"
                />
              )}
              <div className="border-t border-slate-200 pt-1.5 mt-1.5 space-y-1.5">
                <Row label="Subtotal (excl. GST)" value={`₹${summary.subtotalInr.toFixed(2)}`} />
                <Row label="CGST (9%)" value={`₹${summary.cgstInr.toFixed(2)}`} />
                <Row label="SGST (9%)" value={`₹${summary.sgstInr.toFixed(2)}`} />
              </div>
              <div className="border-t border-slate-300 pt-2 mt-2">
                <div className="flex items-center justify-between">
                  <dt className="font-bold text-slate-900">Total (incl. GST)</dt>
                  <dd className="font-bold text-indigo-600 text-lg">
                    ₹{summary.totalInr.toFixed(2)}{" "}
                    <span className="text-xs font-normal text-slate-400">INR</span>
                  </dd>
                </div>
              </div>
            </dl>

            <button onClick={buy} disabled={buying} className="btn-primary w-full mt-4">
              {buying ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Processing…
                </>
              ) : (
                `Buy ${summary.creditsTotal} credits`
              )}
            </button>

            <p className="text-xs text-slate-400 mt-2.5 text-center">
              No payment gateway is connected yet, so this books the order and issues the credits
              immediately.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  tone = "text-slate-900",
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-slate-500">{label}</dt>
      <dd className={tone}>{value}</dd>
    </div>
  );
}
