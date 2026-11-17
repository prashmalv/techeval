import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { apiError, notFound } from "@/lib/api";
import { ORG_ROLE_CONFIG, roleAtLeast } from "@/types/interview";

const patchSchema = z.object({
  role: z.enum(["OWNER", "ADMIN", "RECRUITER", "VIEWER"]).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
});

/** Refuses any change that would leave the org with no active owner. */
async function wouldOrphanOrg(
  orgId: string,
  membershipId: string,
  next: { role?: string; status?: string }
): Promise<boolean> {
  const owners = await prisma.membership.findMany({
    where: { orgId, role: "OWNER", status: "ACTIVE" },
    select: { id: true },
  });

  const isLastOwner = owners.length === 1 && owners[0].id === membershipId;
  if (!isLastOwner) return false;

  const losesOwnership = next.role !== undefined && next.role !== "OWNER";
  const goesInactive = next.status !== undefined && next.status !== "ACTIVE";
  return losesOwnership || goesInactive;
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("ADMIN");
    const data = patchSchema.parse(await req.json());

    const membership = await prisma.membership.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      include: { user: { select: { name: true } } },
    });
    if (!membership) return notFound("Team member");

    // You cannot promote someone above your own role, nor demote someone senior
    // to you.
    if (data.role && !roleAtLeast(ctx.role, data.role)) {
      return NextResponse.json(
        { error: `You cannot grant the ${ORG_ROLE_CONFIG[data.role].label} role.` },
        { status: 403 }
      );
    }
    if (!roleAtLeast(ctx.role, membership.role) && membership.userId !== ctx.userId) {
      return NextResponse.json(
        { error: `You cannot change a member whose role is ${ORG_ROLE_CONFIG[membership.role].label}.` },
        { status: 403 }
      );
    }

    if (await wouldOrphanOrg(ctx.orgId, membership.id, data)) {
      return NextResponse.json(
        {
          error:
            "This is the only owner of the organisation. Promote another member to Owner first.",
        },
        { status: 409 }
      );
    }

    const updated = await prisma.membership.update({
      where: { id: params.id },
      data,
    });

    return NextResponse.json({ membership: updated });
  } catch (err) {
    return apiError(err, "Failed to update team member");
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("ADMIN");

    const membership = await prisma.membership.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
    });
    if (!membership) return notFound("Team member");

    if (!roleAtLeast(ctx.role, membership.role) && membership.userId !== ctx.userId) {
      return NextResponse.json(
        { error: `You cannot remove a member whose role is ${ORG_ROLE_CONFIG[membership.role].label}.` },
        { status: 403 }
      );
    }

    if (await wouldOrphanOrg(ctx.orgId, membership.id, { status: "REMOVED" })) {
      return NextResponse.json(
        {
          error:
            "This is the only owner of the organisation. Promote another member to Owner first.",
        },
        { status: 409 }
      );
    }

    await prisma.membership.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, "Failed to remove team member");
  }
}
