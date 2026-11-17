import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { generateOrgSlug, listOrgOptions, ORG_COOKIE } from "@/lib/org";
import { recordCredits } from "@/lib/credits";
import { apiError } from "@/lib/api";

const createSchema = z.object({
  name: z.string().min(2, "Organisation name is too short").max(120),
  billingEmail: z.string().email().optional().or(z.literal("")),
  gstin: z.string().max(20).optional().or(z.literal("")),
});

/** Free credits so a new org can run a couple of interviews before buying. */
const SIGNUP_BONUS_CREDITS = 4;

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ orgs: await listOrgOptions(session.user.id) });
  } catch (err) {
    return apiError(err, "Failed to load organisations");
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const data = createSchema.parse(await req.json());
    const slug = await generateOrgSlug(data.name);

    const org = await prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: {
          name: data.name.trim(),
          slug,
          createdById: session.user.id,
          billingEmail: data.billingEmail || session.user.email || null,
          gstin: data.gstin || null,
        },
      });

      // The creator always owns the org they just made.
      await tx.membership.create({
        data: {
          orgId: created.id,
          userId: session.user.id,
          role: "OWNER",
          status: "ACTIVE",
        },
      });

      await recordCredits({
        orgId: created.id,
        delta: SIGNUP_BONUS_CREDITS,
        reason: "SIGNUP_BONUS",
        note: "Welcome credits",
        tx,
      });

      return created;
    });

    const res = NextResponse.json({ org: { id: org.id, name: org.name, slug: org.slug } }, { status: 201 });
    // Switch the caller straight into the org they just created.
    res.cookies.set(ORG_COOKIE, org.id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
    return res;
  } catch (err) {
    return apiError(err, "Failed to create organisation");
  }
}
