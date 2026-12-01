/**
 * Creates (or refreshes) the shared partner demo login.
 *
 * The partner gets their own organisation, so demos never expose real
 * candidates from the owner's org. Idempotent: safe to re-run, e.g. to reset
 * the password.
 *
 *   PARTNER_EMAIL=partners@rightleft.ai PARTNER_PASSWORD='…' npx tsx prisma/partner-demo.ts
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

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
      data: { name: "RLAI Partner Demo", slug, createdById: user.id, billingEmail: email, unlimitedCredits: true },
    }));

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
    if (exists) continue;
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
  console.log(`✅ ${email} → owner of "${org.name}" (${count} AI interviewers, unlimited credits)`);
}

main()
  .catch((err) => {
    console.error("❌", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
