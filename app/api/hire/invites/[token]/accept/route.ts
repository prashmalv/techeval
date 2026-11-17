import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { ORG_COOKIE } from "@/lib/org";
import { apiError } from "@/lib/api";

/**
 * Accepts a team invitation.
 *
 * The invite is bound to the email it was sent to — the signed-in user's address
 * must match, otherwise anyone holding a forwarded link could join.
 */
export async function POST(_req: NextRequest, { params }: { params: { token: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.email) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const invite = await prisma.orgInvite.findUnique({
      where: { token: params.token },
      include: { org: { select: { id: true, name: true } } },
    });

    if (!invite) {
      return NextResponse.json({ error: "This invitation link is not valid." }, { status: 404 });
    }
    if (invite.revokedAt) {
      return NextResponse.json({ error: "This invitation has been revoked." }, { status: 410 });
    }
    if (invite.acceptedAt) {
      return NextResponse.json({ error: "This invitation has already been used." }, { status: 409 });
    }
    if (invite.expiresAt < new Date()) {
      return NextResponse.json(
        { error: "This invitation has expired. Ask your admin to send a new one." },
        { status: 410 }
      );
    }
    if (session.user.email.toLowerCase() !== invite.email.toLowerCase()) {
      return NextResponse.json(
        {
          error: `This invitation was sent to ${invite.email}. Sign in with that address to accept it.`,
        },
        { status: 403 }
      );
    }

    await prisma.$transaction(async (tx) => {
      // Idempotent on the membership: re-accepting must not fail on the unique key.
      await tx.membership.upsert({
        where: { orgId_userId: { orgId: invite.orgId, userId: session.user.id } },
        create: {
          orgId: invite.orgId,
          userId: session.user.id,
          role: invite.role,
          status: "ACTIVE",
        },
        update: { role: invite.role, status: "ACTIVE" },
      });

      await tx.orgInvite.update({
        where: { id: invite.id },
        data: { acceptedAt: new Date() },
      });
    });

    const res = NextResponse.json({ ok: true, orgId: invite.orgId, orgName: invite.org.name });
    // Drop the new member straight into the org they just joined.
    res.cookies.set(ORG_COOKIE, invite.orgId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
    return res;
  } catch (err) {
    return apiError(err, "Failed to accept the invitation");
  }
}
