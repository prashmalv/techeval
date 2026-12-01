/**
 * Creates (or refreshes) the shared partner demo login.
 *
 * The partner gets their own organisation, so demos never expose real
 * candidates from the owner's org. Idempotent: safe to re-run, e.g. to reset
 * the password.
 *
 *   PARTNER_EMAIL=partners@rightleft.ai PARTNER_PASSWORD='…' npx tsx prisma/partner-demo.ts
 *
 * The demo org gets a capped allowance (PARTNER_CREDITS, default 9 ≈ USD 10 at
 * the Basic pack rate of ₹99/credit), not unlimited credits, so partner demos
 * cannot run up Azure costs. Re-running tops the balance back up to that amount.
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

/** USD 10 ≈ ₹880 ≈ 9 credits (₹99 each) ≈ 2 h of AI interviews. */
const PARTNER_CREDITS = Number(process.env.PARTNER_CREDITS) || 9;

async function main() {
  const email = (process.env.PARTNER_EMAIL || "partners@rightleft.ai").toLowerCase();
  const password = process.env.PARTNER_PASSWORD;
  if (!password) throw new Error("Set PARTNER_PASSWORD");

  const passwordHash = await hash(password, 12);
  const user = await prisma.user.upsert({
    where: { email },
    // CANDIDATE role on purpose: an ADMIN role would also open /admin, which
    // shows the owner's real applications.
    create: { email, name: "RLAI Partner", password: passwordHash, role: "CANDIDATE" },
    update: { password: passwordHash },
  });

  const slug = "rlai-partner-demo";
  const org =
    (await prisma.organization.findUnique({ where: { slug } })) ??
    (await prisma.organization.create({
      data: { name: "RLAI Partner Demo", slug, createdById: user.id, billingEmail: email },
    }));

  // Capped allowance: switch off unlimited and top the balance up to the cap.
  const current = await prisma.organization.update({
    where: { id: org.id },
    data: { unlimitedCredits: false },
    select: { creditBalance: true },
  });
  const topUp = Math.round((PARTNER_CREDITS - current.creditBalance) * 100) / 100;
  if (topUp !== 0) {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.organization.update({
        where: { id: org.id },
        data: { creditBalance: { increment: topUp } },
        select: { creditBalance: true },
      });
      await tx.creditLedger.create({
        data: {
          orgId: org.id,
          delta: topUp,
          balanceAfter: updated.creditBalance,
          reason: "ADJUSTMENT",
          note: `Partner demo allowance set to ${PARTNER_CREDITS} credits (~USD 10)`,
        },
      });
    });
  }

  await prisma.membership.upsert({
    where: { orgId_userId: { orgId: org.id, userId: user.id } },
    create: { orgId: org.id, userId: user.id, role: "OWNER", status: "ACTIVE" },
    update: { role: "OWNER", status: "ACTIVE" },
  });

  // Same interviewer personas as the owner's org, so demos look the same.
  const source = await prisma.organization.findUnique({
    where: { slug: "rlai" },
    include: { aiInterviewers: { where: { isActive: true } } },
  });
  for (const i of source?.aiInterviewers ?? []) {
    const exists = await prisma.aIInterviewer.findFirst({ where: { orgId: org.id, name: i.name } });
    if (exists) {
      // Keep portraits in step with the owner's org.
      if (exists.avatarUrl !== i.avatarUrl) {
        await prisma.aIInterviewer.update({ where: { id: exists.id }, data: { avatarUrl: i.avatarUrl } });
      }
      continue;
    }
    await prisma.aIInterviewer.create({
      data: {
        orgId: org.id,
        createdById: user.id,
        name: i.name,
        headline: i.headline,
        style: i.style,
        avatarUrl: i.avatarUrl,
        voice: i.voice,
        locale: i.locale,
        persona: i.persona,
        greeting: i.greeting,
      },
    });
  }

  const count = await prisma.aIInterviewer.count({ where: { orgId: org.id } });
  const { creditBalance } = await prisma.organization.findUniqueOrThrow({
    where: { id: org.id },
    select: { creditBalance: true },
  });
  console.log(`✅ ${email} → owner of "${org.name}" (${count} AI interviewers, ${creditBalance} credits)`);
}

main()
  .catch((err) => {
    console.error("❌", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
