import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isPresetAvatar } from "@/lib/avatars";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { apiError, notFound } from "@/lib/api";
import { TTS_VOICES } from "@/types/interview";

const patchSchema = z.object({
  name: z.string().min(2).max(60).optional(),
  headline: z.string().min(2).max(120).optional(),
  style: z.enum(["SCREENING", "TECHNICAL", "MANAGERIAL", "HR"]).optional(),
  avatarUrl: z
    .string()
    .max(500)
    .refine((v) => v === "" || isPresetAvatar(v) || /^https:\/\//.test(v), "Pick a portrait or give an https image URL")
    .nullable()
    .optional(),
  voice: z.string().min(1).max(60).optional(),
  persona: z.string().max(4000).optional(),
  greeting: z.string().max(1000).nullable().optional(),
  isActive: z.boolean().optional(),
});

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("VIEWER");

    const interviewer = await prisma.aIInterviewer.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      include: {
        createdBy: { select: { name: true } },
        _count: { select: { rounds: true, interviews: true } },
      },
    });
    if (!interviewer) return notFound("AI interviewer");

    return NextResponse.json({ interviewer });
  } catch (err) {
    return apiError(err, "Failed to load AI interviewer");
  }
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const data = patchSchema.parse(await req.json());

    if (!(await prisma.aIInterviewer.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      select: { id: true },
    }))) {
      return notFound("AI interviewer");
    }

    // Locale follows the voice, so they can never drift apart.
    let locale: string | undefined;
    if (data.voice) {
      const voice = TTS_VOICES.find((v) => v.id === data.voice);
      if (!voice) {
        return NextResponse.json({ error: "Unknown voice selected." }, { status: 400 });
      }
      locale = voice.locale;
    }

    const interviewer = await prisma.aIInterviewer.update({
      where: { id: params.id },
      data: {
        ...data,
        name: data.name?.trim(),
        headline: data.headline?.trim(),
        locale,
      },
    });

    return NextResponse.json({ interviewer });
  } catch (err) {
    return apiError(err, "Failed to update AI interviewer");
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("ADMIN");

    const interviewer = await prisma.aIInterviewer.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      include: { _count: { select: { rounds: true, interviews: true } } },
    });
    if (!interviewer) return notFound("AI interviewer");

    // Past interviews reference the interviewer that ran them — deactivate so
    // completed reports keep their attribution.
    if (interviewer._count.interviews > 0 || interviewer._count.rounds > 0) {
      const deactivated = await prisma.aIInterviewer.update({
        where: { id: params.id },
        data: { isActive: false },
      });
      return NextResponse.json({
        interviewer: deactivated,
        deactivatedInsteadOfDeleted: true,
        message: `This interviewer is used by ${interviewer._count.rounds} round(s) and ${interviewer._count.interviews} interview(s), so it was deactivated rather than deleted.`,
      });
    }

    await prisma.aIInterviewer.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, "Failed to delete AI interviewer");
  }
}
