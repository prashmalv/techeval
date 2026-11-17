import { redirect } from "next/navigation";
import { getOrgContext, listOrgOptions } from "@/lib/org";
import HireSidebar from "./_components/HireSidebar";
import HireTopBar from "./_components/HireTopBar";

export default async function HireLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getOrgContext();

  // Signed in but with no organisation yet — send them to onboarding.
  // Onboarding lives outside /hire so this redirect cannot loop.
  if (!ctx) redirect("/onboarding");

  const orgs = await listOrgOptions(ctx.userId);

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <HireSidebar />
      <div className="flex-1 md:ml-60 print:!ml-0 min-h-screen flex flex-col">
        <HireTopBar
          orgs={orgs}
          activeOrgId={ctx.orgId}
          creditBalance={ctx.creditBalance}
          unlimitedCredits={ctx.unlimitedCredits}
          userName={ctx.userName}
        />
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
