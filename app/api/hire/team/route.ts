import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { sendTeamInvite } from "@/lib/email/interview";
import {
  generateToken,
  teamInviteUrl,
  DEFAULT_TEAM_INVITE_VALIDITY_DAYS,
} from "@/lib/tokens";
import { apiError } from "@/lib/api";
import { ORG_ROLE_CONFIG, roleAtLeast } from "@/types/interview";

const inviteSchema = z.object({
  email: z.string().email("Enter a valid email"),
  role: z.enum(["OWNER", "ADMIN", "RECRUITER", "VIEWER"]).default("RECRUITER"),
});

export async function GET() {
  try {
    const ctx = await requireOrg("VIEWER");

    const [members, invites] = await Promise.all([
      prisma.membership.findMany({
        where: { orgId: ctx.orgId },
        include: {
          user: { select: { id: true, name: true, email: true, phone: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.orgInvite.findMany({
        where: { orgId: ctx.orgId, acceptedAt: null, revokedAt: null },
        include: { invitedBy: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return NextResponse.json({ members, invites });
  } catch (err) {
    return apiError(err, "Failed to load team");
  }
}

/**
 * Invites a teammate into the org.
 *
 * A member cannot grant a role above their own — otherwise a Recruiter could
 * invite an Owner and escalate their way to billing access.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireOrg("ADMIN");
    const data = inviteSchema.parse(await req.json());
    const email = data.email.trim().toLowerCase();

    if (!roleAtLeast(ctx.role, data.role)) {
      return NextResponse.json(
        {
          error: `You cannot grant the ${ORG_ROLE_CONFIG[data.role].label} role because your own role is ${ORG_ROLE_CONFIG[ctx.role].label}.`,
        },
        { status: 403 }
      );
    }

    // Already a member? Nothing to invite.
    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) {
      const membership = await prisma.membership.findUnique({
        where: { orgId_userId: { orgId: ctx.orgId, userId: existingUser.id } },
      });
      if (membership) {
        return NextResponse.json(
          { error: "That person is already a member of this organisation." },
          { status: 409 }
        );
      }
    }

    const token = generateToken();
    const expiresAt = new Date(
      Date.now() + DEFAULT_TEAM_INVITE_VALIDITY_DAYS * 24 * 60 * 60 * 1000
    );

    // Re-inviting the same address replaces the previous pending invite.
    const invite = await prisma.orgInvite.upsert({
      where: { orgId_email: { orgId: ctx.orgId, email } },
      create: {
        orgId: ctx.orgId,
        email,
        role: data.role,
        token,
        invitedById: ctx.userId,
        expiresAt,
      },
      update: {
        role: data.role,
        token,
        invitedById: ctx.userId,
        expiresAt,
        acceptedAt: null,
        revokedAt: null,
      },
    });

    const result = await sendTeamInvite({
      to: email,
      orgName: ctx.orgName,
      inviterName: ctx.userName,
      roleLabel: ORG_ROLE_CONFIG[data.role].label,
      inviteUrl: teamInviteUrl(token),
      expiresAt,
    });

    return NextResponse.json(
      {
        invite: { id: invite.id, email, role: invite.role, expiresAt },
        inviteUrl: teamInviteUrl(token),
        emailSent: result.ok,
        emailError: result.error,
      },
      { status: 201 }
    );
  } catch (err) {
    return apiError(err, "Failed to invite team member");
  }
}
