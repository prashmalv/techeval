import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

/**
 * Where to send someone straight after signing in.
 *
 * Membership decides it, not the user's role: an invited teammate is a
 * CANDIDATE-role user but belongs in the hiring console, while a genuine job
 * applicant belongs in their own dashboard.
 */
export async function GET() {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return NextResponse.json({ path: "/login" });
  }

  const membership = await prisma.membership.findFirst({
    where: { userId: session.user.id, status: "ACTIVE" },
    select: { id: true },
  });

  if (membership) {
    return NextResponse.json({ path: "/hire" });
  }

  // An admin with no organisation yet gets the onboarding flow rather than
  // being dropped into a candidate dashboard that means nothing to them.
  if (session.user.role === "ADMIN") {
    return NextResponse.json({ path: "/onboarding" });
  }

  return NextResponse.json({ path: "/candidate/dashboard" });
}
