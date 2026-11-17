import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { getOrgContext } from "@/lib/org";
import TeamTable from "./TeamTable";

export default async function TeamPage() {
  const ctx = await getOrgContext();
  if (!ctx) redirect("/onboarding");

  const [members, invites] = await Promise.all([
    prisma.membership.findMany({
      where: { orgId: ctx.orgId },
      include: { user: { select: { id: true, name: true, email: true, phone: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.orgInvite.findMany({
      where: { orgId: ctx.orgId, acceptedAt: null, revokedAt: null },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <div className="p-6 max-w-6xl mx-auto animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">User Management</h1>
        <p className="text-slate-500 mt-1">Invite and manage team members and their access</p>
      </div>

      <TeamTable
        members={members.map((m) => ({
          id: m.id,
          userId: m.userId,
          name: m.user.name,
          email: m.user.email,
          phone: m.user.phone,
          role: m.role,
          status: m.status,
        }))}
        invites={invites.map((i) => ({
          id: i.id,
          email: i.email,
          role: i.role,
          expiresAt: i.expiresAt.toISOString(),
        }))}
        currentUserId={ctx.userId}
        currentRole={ctx.role}
      />
    </div>
  );
}
