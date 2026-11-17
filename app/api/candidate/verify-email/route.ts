import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { randomInt, createHash, timingSafeEqual } from "crypto";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { authOptions } from "@/lib/auth";
import { sendEmailOtp } from "@/lib/email/interview";

const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

function hashCode(userId: string, code: string): string {
  return createHash("sha256").update(`${userId}:${code}:${process.env.NEXTAUTH_SECRET ?? ""}`).digest("hex");
}

/**
 * Email ownership check for the candidate portal.
 *
 * Registration does not verify email, so without this anyone could sign up with
 * a candidate's address and open their interview rounds.
 */
export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.user.id } });
  if (user.emailVerifiedAt) return NextResponse.json({ ok: true, alreadyVerified: true });

  // expiresAt - TTL = when the last code was sent.
  if (user.emailOtpExpiresAt && Date.now() < user.emailOtpExpiresAt.getTime() - OTP_TTL_MS + RESEND_COOLDOWN_MS) {
    return NextResponse.json({ error: "Please wait a minute before requesting another code." }, { status: 429 });
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailOtpHash: hashCode(user.id, code),
      emailOtpExpiresAt: new Date(Date.now() + OTP_TTL_MS),
      emailOtpAttempts: 0,
    },
  });

  const sent = await sendEmailOtp({ to: user.email, name: user.name, code });
  if (!sent.ok) {
    console.error("OTP email failed:", sent.error);
    return NextResponse.json({ error: "We could not send the email. Please try again shortly." }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}

const verifySchema = z.object({ code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") });

export async function PUT(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  const parsed = verifySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.errors[0].message }, { status: 400 });

  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.user.id } });
  if (user.emailVerifiedAt) return NextResponse.json({ ok: true });

  if (!user.emailOtpHash || !user.emailOtpExpiresAt || user.emailOtpExpiresAt < new Date()) {
    return NextResponse.json({ error: "This code has expired. Request a new one." }, { status: 400 });
  }
  if (user.emailOtpAttempts >= MAX_ATTEMPTS) {
    return NextResponse.json({ error: "Too many attempts. Request a new code." }, { status: 429 });
  }

  const expected = Buffer.from(user.emailOtpHash, "hex");
  const actual = Buffer.from(hashCode(user.id, parsed.data.code), "hex");

  if (!timingSafeEqual(expected, actual)) {
    await prisma.user.update({ where: { id: user.id }, data: { emailOtpAttempts: { increment: 1 } } });
    return NextResponse.json({ error: "That code is not right." }, { status: 400 });
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { emailVerifiedAt: new Date(), emailOtpHash: null, emailOtpExpiresAt: null, emailOtpAttempts: 0 },
  });

  return NextResponse.json({ ok: true });
}
