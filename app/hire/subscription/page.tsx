import { redirect } from "next/navigation";
import { format } from "date-fns";
import { FileSpreadsheet, Receipt, Wallet } from "lucide-react";
import prisma from "@/lib/prisma";
import { getOrgContext } from "@/lib/org";
import { MINUTES_PER_CREDIT, WRITTEN_ROUND_CREDITS, roleAtLeast } from "@/types/interview";
import PurchaseCredits from "./PurchaseCredits";

export default async function SubscriptionPage() {
  const ctx = await getOrgContext();
  if (!ctx) redirect("/onboarding");

  const [ledger, purchases] = await Promise.all([
    prisma.creditLedger.findMany({
      where: { orgId: ctx.orgId },
      include: {
        interview: {
          select: {
            applicant: { select: { name: true } },
            job: { select: { title: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    prisma.creditPurchase.findMany({
      where: { orgId: ctx.orgId },
      include: { createdBy: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);

  const canBuy = roleAtLeast(ctx.role, "ADMIN");

  return (
    <div className="p-6 max-w-6xl mx-auto animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Subscription</h1>
        <p className="text-slate-500 mt-1">View your plan, usage, and payment details</p>
      </div>

      <div className="card p-6 mb-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
            <Wallet size={22} className="text-emerald-600" />
          </div>
          <div>
            <div className="text-xs uppercase tracking-wide text-slate-400">Available credits</div>
            <div className="text-4xl font-bold text-slate-900 mt-1">
              {ctx.unlimitedCredits ? "Unlimited" : ctx.creditBalance.toFixed(2)}
            </div>
            {ctx.unlimitedCredits && (
              <p className="text-sm text-emerald-700 mt-2 max-w-xl">
                This is the platform owner&apos;s organisation. Interviews are never blocked or
                charged here; usage is still logged in the ledger for reference.
              </p>
            )}
            <p className="text-sm text-slate-500 mt-2 max-w-xl">
              Credits power AI interviews. 1 credit = {MINUTES_PER_CREDIT} minutes of AI voice
              interview time, deducted when a session runs. A written case-study round costs{" "}
              {WRITTEN_ROUND_CREDITS} credit per candidate. That is about{" "}
              <strong className="text-slate-700">
                {Math.floor((ctx.creditBalance * MINUTES_PER_CREDIT) / 15)}
              </strong>{" "}
              screening rounds of 15 minutes.
            </p>
          </div>
        </div>
      </div>

      {canBuy ? (
        <PurchaseCredits />
      ) : (
        <div className="card p-5 mb-6 text-sm text-slate-500">
          Only Admins and Owners can buy credits. Ask an admin in your organisation to top up.
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6 mt-6">
        <div className="card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
            <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
              <FileSpreadsheet size={15} /> Credit logs
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">Usage history</p>
          </div>

          {ledger.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-400">
              No credit activity yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto scrollbar-thin">
              {ledger.map((entry) => (
                <div key={entry.id} className="px-5 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm text-slate-800">
                      {entry.reason === "INTERVIEW_USAGE" && entry.interview
                        ? `Interview — ${entry.interview.applicant.name} (${entry.interview.job.title})`
                        : entry.note ??
                          entry.reason.charAt(0) + entry.reason.slice(1).toLowerCase().replace(/_/g, " ")}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {format(entry.createdAt, "d MMM yyyy, h:mm a")} · balance{" "}
                      {entry.balanceAfter.toFixed(2)}
                    </div>
                  </div>
                  <span
                    className={`text-sm font-semibold shrink-0 ${
                      entry.delta >= 0 ? "text-emerald-600" : "text-slate-600"
                    }`}
                  >
                    {entry.delta >= 0 ? "+" : ""}
                    {entry.delta.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
            <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
              <Receipt size={15} /> Purchase history
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">Past purchases &amp; receipts</p>
          </div>

          {purchases.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-400">
              No purchases yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto scrollbar-thin">
              {purchases.map((p) => (
                <div key={p.id} className="px-5 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm text-slate-800">
                        {p.quantity} × {p.packName}
                        <span className="text-slate-400 font-normal">
                          {" "}
                          ({p.creditsAdded} credits)
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {p.invoiceNo} · {format(p.createdAt, "d MMM yyyy")} · {p.createdBy.name}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold text-slate-900">
                        ₹{p.totalInr.toFixed(2)}
                      </div>
                      {p.discountPct > 0 && (
                        <div className="text-xs text-emerald-600">{p.discountPct}% off</div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
