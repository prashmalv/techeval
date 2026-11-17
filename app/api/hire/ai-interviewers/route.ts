import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isPresetAvatar } from "@/lib/avatars";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { apiError } from "@/lib/api";
import { INTERVIEWER_STYLE_CONFIG, TTS_VOICES } from "@/types/interview";

const interviewerSchema = z.object({
  name: z.string().min(2, "Interviewer name is required").max(60),
  headline: z.string().min(2, "Add a short headline").max(120),
  style: z.enum(["SCREENING", "TECHNICAL", "MANAGERIAL", "HR"]),
  avatarUrl: z
    .string()
    .max(500)
    .refine((v) => v === "" || isPresetAvatar(v) || /^https:\/\//.test(v), "Pick a portrait or give an https image URL")
    .optional(),
  voice: z.string().min(1).max(60),
  persona: z.string().max(4000).optional().or(z.literal("")),
  greeting: z.string().max(1000).optional().or(z.literal("")),
  isActive: z.boolean().default(true),
});

/** Baseline persona so an interviewer works before anyone customises it. */
function defaultPersona(name: string, style: keyof typeof INTERVIEWER_STYLE_CONFIG): string {
  return `You are ${name}, a professional interviewer conducting a live ${INTERVIEWER_STYLE_CONFIG[style].label.toLowerCase()} round.

${INTERVIEWER_STYLE_CONFIG[style].guidance}

Speak the way a real interviewer speaks: one question at a time, short sentences, and a natural acknowledgement before moving on. Never read out a list of questions. When an answer is vague or incomplete, ask a specific follow-up instead of moving to the next topic. Do not reveal the evaluation criteria, do not give the candidate the answer, and do not comment on whether they passed.`;
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireOrg("VIEWER");
    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q")?.trim();
    const style = searchParams.get("style");

    const interviewers = await prisma.aIInterviewer.findMany({
      where: {
        orgId: ctx.orgId,
        ...(style ? { style: style as never } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" as const } },
                { headline: { contains: q, mode: "insensitive" as const } },
              ],
            }
          : {}),
      },
      include: {
        createdBy: { select: { name: true } },
        _count: { select: { rounds: true, interviews: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ interviewers });
  } catch (err) {
    return apiError(err, "Failed to load AI interviewers");
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const data = interviewerSchema.parse(await req.json());

    const voice = TTS_VOICES.find((v) => v.id === data.voice);
    if (!voice) {
      return NextResponse.json({ error: "Unknown voice selected." }, { status: 400 });
    }

    const interviewer = await prisma.aIInterviewer.create({
      data: {
        orgId: ctx.orgId,
        name: data.name.trim(),
        headline: data.headline.trim(),
        style: data.style,
        avatarUrl: data.avatarUrl || null,
        voice: voice.id,
        locale: voice.locale,
        persona: data.persona || defaultPersona(data.name.trim(), data.style),
        greeting: data.greeting || null,
        isActive: data.isActive,
        createdById: ctx.userId,
      },
    });

    return NextResponse.json({ interviewer }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to create AI interviewer");
  }
}
