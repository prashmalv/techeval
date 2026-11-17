import { redirect } from "next/navigation";
import { format } from "date-fns";
import prisma from "@/lib/prisma";
import { getOrgContext } from "@/lib/org";
import { ORG_ROLE_CONFIG, roleAtLeast } from "@/types/interview";
import OrgSettingsForm from "./OrgSettingsForm";

export default async function SettingsPage() {
  const ctx = await getOrgContext();
  if (!ctx) redirect("/onboarding");

  const org = await prisma.organization.findUnique({
    where: { id: ctx.orgId },
    include: {
      createdBy: { select: { name: true, email: true } },
      _count: {
        select: { jobs: true, applicants: true, interviews: true, memberships: true },
      },
    },
  });
  if (!org) redirect("/onboarding");

  const canEdit = roleAtLeast(ctx.role, "ADMIN");

  const facts = [
    { label: "Organisation ID", value: org.slug },
    { label: "Created by", value: `${org.createdBy.name} · ${format(org.createdAt, "d MMM yyyy")}` },
    { label: "Your role", value: ORG_ROLE_CONFIG[ctx.role].label },
    { label: "Team members", value: String(org._count.memberships) },
    { label: "Jobs", value: String(org._count.jobs) },
    { label: "Applicants", value: String(org._count.applicants) },
    { label: "Interviews", value: String(org._count.interviews) },
    {
      label: "Credit balance",
      value: org.unlimitedCredits ? "Unlimited (platform owner)" : org.creditBalance.toFixed(2),
    },
  ];

  return (
    <div className="p-6 max-w-4xl mx-auto animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
        <p className="text-slate-500 mt-1">Organisation details and billing information</p>
      </div>

      <div className="card p-6 mb-6">
        <h2 className="text-sm font-semibold text-slate-700 mb-4">Overview</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {facts.map((f) => (
            <div key={f.label} className="rounded-lg bg-slate-50 px-4 py-3">
              <div className="text-xs uppercase tracking-wide text-slate-400">{f.label}</div>
              <div className="text-sm text-slate-800 mt-1 break-words">{f.value}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="card p-6">
        <h2 className="text-sm font-semibold text-slate-700">Organisation details</h2>
        <p className="text-xs text-slate-500 mt-0.5 mb-4">
          {canEdit
            ? "Used on invoices and in candidate invitation emails."
            : "Only Admins and Owners can change these."}
        </p>

        <OrgSettingsForm
          initial={{
            name: org.name,
            billingEmail: org.billingEmail ?? "",
            gstin: org.gstin ?? "",
          }}
          canEdit={canEdit}
        />
      </div>
    </div>
  );
}
