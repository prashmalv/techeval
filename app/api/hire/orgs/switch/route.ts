import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { ORG_COOKIE } from "@/lib/org";
import { apiError } from "@/lib/api";

const schema = z.object({ orgId: z.string().min(1) });

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { orgId } = schema.parse(await req.json());

    // Only switch into orgs the caller is actually a member of.
    const membership = await prisma.membership.findUnique({
      where: { orgId_userId: { orgId, userId: session.user.id } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "You do not have access to that organisation." },
        { status: 403 }
      );
    }

    const res = NextResponse.json({ ok: true });
    res.cookies.set(ORG_COOKIE, orgId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
    return res;
  } catch (err) {
    return apiError(err, "Failed to switch organisation");
  }
}
