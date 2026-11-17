import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { resolveLiveSession } from "@/lib/live/session";
import { uploadInterviewArtifact } from "@/lib/azure-storage";

export const maxDuration = 300;

const MAX_RECORDING_BYTES = 200 * 1024 * 1024;

/**
 * Stores the session recording.
 *
 * Accepted while the interview is running or just after it completed — the
 * upload is fired as the candidate leaves, so it often lands after `/end`.
 */
export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  const result = await resolveLiveSession(params.token, ["IN_PROGRESS"]);

  // `/end` may already have flipped the status; look the interview up directly
  // so a completed session can still receive its recording.
  const interview = result.ok
    ? result.session
    : await prisma.interview.findUnique({
        where: { accessToken: params.token },
        select: { id: true, orgId: true, videoUrl: true, status: true },
      });

  if (!interview) {
    return NextResponse.json({ error: "Interview not found." }, { status: 404 });
  }
  if (interview.videoUrl) {
    return NextResponse.json({ ok: true, alreadyUploaded: true });
  }

  try {
    const form = await req.formData();
    const file = form.get("recording");

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "No recording was uploaded." }, { status: 400 });
    }
    if (file.size > MAX_RECORDING_BYTES) {
      return NextResponse.json({ error: "Recording is too large." }, { status: 413 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const extension = file.type.includes("mp4") ? "mp4" : "webm";

    const url = await uploadInterviewArtifact(
      buffer,
      `recording.${extension}`,
      interview.orgId,
      interview.id,
      file.type || "video/webm"
    );

    await prisma.interview.update({
      where: { id: interview.id },
      data: { videoUrl: url },
    });

    return NextResponse.json({ ok: true, url });
  } catch (err) {
    console.error("Recording upload failed:", err);
    return NextResponse.json({ error: "Could not store the recording." }, { status: 500 });
  }
}
