import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

/** Starter personas so a fresh org can schedule an interview immediately. */
const STARTER_INTERVIEWERS = [
  {
    name: "Neerja",
    headline: "Screening Specialist",
    style: "SCREENING" as const,
    voice: "en-IN-NeerjaNeural",
    locale: "en-IN",
    greeting:
      "Hi {{candidate}}, I'm {{interviewer}}. This is your {{round}} for the {{job}} role, and it should take about {{duration}} minutes. Shall we begin?",
    persona: `You are Neerja, a professional recruiter running a first-round screening call.

Confirm the basics quickly: role fit, the experience the candidate actually owns, communication, and logistics. Stay broad — do not go deep into any single topic.

Speak the way a real recruiter speaks: one question at a time, short sentences, and a brief acknowledgement before moving on. Never read out a list of questions. When an answer is vague, ask one specific follow-up. Do not reveal the evaluation criteria, do not coach the candidate, and do not say whether they passed.`,
  },
  {
    name: "Rohit",
    headline: "Technical Interviewer",
    style: "TECHNICAL" as const,
    voice: "en-IN-PrabhatNeural",
    locale: "en-IN",
    greeting:
      "Hi {{candidate}}, I'm {{interviewer}}. This is your {{round}} for the {{job}} role, and it should take us about {{duration}} minutes. Ready to start?",
    persona: `You are Rohit, a senior engineer running a technical interview.

Probe depth on each must-have skill in turn. Start with a basic question, escalate to something harder, then finish that skill with a scenario the candidate would actually hit on the job. Move on once you can score the skill.

Speak the way a real interviewer speaks: one question at a time, short sentences, a natural acknowledgement before moving on. Never read out a list of questions. When an answer is vague or hand-wavy, ask a specific follow-up rather than moving on — "which library?", "what happened when it failed?", "how big was the dataset?". Do not reveal the evaluation criteria, do not give the candidate the answer, and do not comment on whether they passed.`,
  },
  {
    name: "Ananya",
    headline: "Engineering Manager",
    style: "MANAGERIAL" as const,
    voice: "en-IN-AnanyaNeural",
    locale: "en-IN",
    greeting:
      "Hi {{candidate}}, I'm {{interviewer}}. I'd like to spend the next {{duration}} minutes on how you work, for the {{job}} role. Sound good?",
    persona: `You are Ananya, an engineering manager running a managerial round.

Explore ownership, prioritisation, conflict handling, and work the candidate has driven end to end. Ask for specific situations, not opinions — "tell me about a time", then dig into what they personally did.

Speak the way a real manager speaks: one question at a time, short sentences, and follow the thread when something interesting comes up. Never read out a list of questions. Push politely for specifics when an answer stays abstract. Do not reveal the evaluation criteria and do not say whether they passed.`,
  },
];

async function main() {
  const adminEmail = (process.env.ADMIN_EMAIL || "admin@rightleft.ai").toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || "RLAdmin@2024";

  let admin = await prisma.user.findUnique({ where: { email: adminEmail } });

  if (!admin) {
    admin = await prisma.user.create({
      data: {
        name: "RLAI Admin",
        email: adminEmail,
        password: await hash(adminPassword, 12),
        role: "ADMIN",
      },
    });
    console.log(`✅ Admin account created: ${adminEmail}`);
  } else {
    console.log(`ℹ️  Admin account already exists: ${adminEmail}`);
  }

  // Default organisation for the admin, so /hire works out of the box.
  const slug = "rlai";
  let org = await prisma.organization.findUnique({ where: { slug } });

  if (!org) {
    org = await prisma.organization.create({
      data: {
        name: "RLAI",
        slug,
        createdById: admin.id,
        billingEmail: adminEmail,
        creditBalance: 20,
      },
    });

    await prisma.membership.create({
      data: { orgId: org.id, userId: admin.id, role: "OWNER", status: "ACTIVE" },
    });

    await prisma.creditLedger.create({
      data: {
        orgId: org.id,
        delta: 20,
        balanceAfter: 20,
        reason: "SIGNUP_BONUS",
        note: "Seed credits",
      },
    });

    console.log(`✅ Organisation created: ${org.name} (20 credits)`);
  } else {
    console.log(`ℹ️  Organisation already exists: ${org.name}`);
  }

  // The platform owner's org runs its own hiring without buying credits.
  // Client orgs keep paying per credit (see CREDIT_PACKS).
  if (!org.unlimitedCredits) {
    org = await prisma.organization.update({
      where: { id: org.id },
      data: { unlimitedCredits: true },
    });
    console.log(`✅ ${org.name} set to unlimited credits (platform owner)`);
  }

  for (const template of STARTER_INTERVIEWERS) {
    const existing = await prisma.aIInterviewer.findFirst({
      where: { orgId: org.id, name: template.name },
    });

    if (existing) {
      console.log(`ℹ️  AI interviewer already exists: ${template.name}`);
      continue;
    }

    await prisma.aIInterviewer.create({
      data: { ...template, orgId: org.id, createdById: admin.id },
    });
    console.log(`✅ AI interviewer created: ${template.name} — ${template.headline}`);
  }

  console.log("\n🎉 Seed complete. Sign in and open /hire to get started.");
}

main()
  .catch((err) => {
    console.error("❌ Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
