import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { resolveLiveSession } from "@/lib/live/session";
import { downloadBlob, uploadInterviewArtifact } from "@/lib/azure-storage";
import { analyseFrame } from "@/lib/ai/proctor";
import { PROCTOR_EVENT_CONFIG } from "@/types/interview";
import type { ProctorEventType } from "@/types/interview";

export const maxDuration = 60;

const MAX_FRAME_BYTES = 2 * 1024 * 1024;

/**
 * Reference photos by interview, so each frame check does not re-download it.
 * Per-instance only; a miss just falls back to blob storage.
 */
const referenceCache = new Map<string, string>();

async function loadReference(interviewId: string, url: string | null): Promise<string | null> {
  if (!url) return null;
  const cached = referenceCache.get(interviewId);
  if (cached) return cached;
  try {
    const base64 = (await downloadBlob(url)).toString("base64");
    if (referenceCache.size > 200) referenceCache.clear();
    referenceCache.set(interviewId, base64);
    return base64;
  } catch (err) {
    console.error("Could not load reference face:", err);
    return null;
  }
}

/** Client-detectable events the browser reports directly, without a frame. */
const CLIENT_EVENT_TYPES: ProctorEventType[] = [
  "TAB_SWITCH",
  "WINDOW_BLUR",
  "FULLSCREEN_EXIT",
  "COPY_PASTE",
  "NO_AUDIO",
  "MULTIPLE_VOICES",
];

/**
 * Records proctoring signals during a live interview.
 *
 * Two shapes:
 *  - JSON `{ type, detail }` for events the browser detects itself.
 *  - multipart with a `frame` file for periodic webcam checks, which get sent
 *    to the vision model and stored as evidence.
 *
 * Never fails the interview: a proctoring problem must not stop a candidate
 * from finishing their round, so errors return 200 with `recorded: false`.
 */
export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  const result = await resolveLiveSession(params.token, ["IN_PROGRESS"]);
  if (!result.ok) {
    return NextResponse.json({ recorded: false, reason: result.reason }, { status: 200 });
  }

  const session = result.session;
  const contentType = req.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("application/json")) {
      const body = await req.json();
      const type = body?.type as ProctorEventType;

      if (!CLIENT_EVENT_TYPES.includes(type)) {
        return NextResponse.json({ recorded: false, reason: "UNKNOWN_TYPE" }, { status: 200 });
      }

      await prisma.proctoringEvent.create({
        data: {
          interviewId: session.id,
          type,
          severity: PROCTOR_EVENT_CONFIG[type]?.severity ?? 1,
          detail: typeof body.detail === "string" ? body.detail.slice(0, 500) : null,
        },
      });

      return NextResponse.json({ recorded: true });
    }

    const form = await req.formData();
    const frame = form.get("frame");
    const periodic = form.get("periodic") === "true";

    if (!(frame instanceof File) || frame.size === 0 || frame.size > MAX_FRAME_BYTES) {
      return NextResponse.json({ recorded: false, reason: "BAD_FRAME" }, { status: 200 });
    }

    const buffer = Buffer.from(await frame.arrayBuffer());
    const reference = await loadReference(session.id, session.referenceFaceUrl);
    const analysis = await analyseFrame({
      imageBase64: buffer.toString("base64"),
      referenceBase64: reference,
    });

    // The first clear, single-person frame becomes the identity reference.
    const becomesReference =
      !session.referenceFaceUrl && analysis.faceCount === 1 && analysis.faceClearlyVisible;

    // Work out which events this frame justifies. A frame can raise more than
    // one — e.g. two faces AND a phone in shot.
    const events: { type: ProctorEventType; detail: string }[] = [];

    if (analysis.faceCount === 0) {
      events.push({ type: "NO_FACE", detail: analysis.observation });
    } else if (analysis.faceCount > 1) {
      events.push({
        type: "MULTIPLE_FACES",
        detail: `${analysis.faceCount} people visible. ${analysis.observation}`,
      });
    } else if (!analysis.faceClearlyVisible) {
      events.push({ type: "FACE_NOT_CLEAR", detail: analysis.observation });
    }

    if (analysis.suspiciousDevice) {
      events.push({
        type: "MULTIPLE_FACES",
        detail: `Possible second device in shot. ${analysis.observation}`,
      });
    }
    // Identity: only a clear single face that clearly differs counts — lighting
    // or angle changes come back UNSURE and are ignored.
    if (
      reference &&
      analysis.identityMatch === "DIFFERENT" &&
      analysis.faceCount >= 1 &&
      analysis.faceClearlyVisible
    ) {
      events.push({
        type: "FACE_MISMATCH",
        detail: `Person on camera does not match the reference photo. ${analysis.observation}`,
      });
    }

    if (analysis.readingMaterial) {
      events.push({
        type: "FACE_NOT_CLEAR",
        detail: `Printed material visible. ${analysis.observation}`,
      });
    }

    // Store the frame when it is evidence of something, or on the periodic
    // heartbeat so the report always has a few normal frames for context.
    const worthKeeping = events.length > 0 || periodic || becomesReference;
    let screenshotUrl: string | null = null;

    if (worthKeeping) {
      try {
        screenshotUrl = await uploadInterviewArtifact(
          buffer,
          `frame-${Date.now()}.jpg`,
          session.orgId,
          session.id,
          "image/jpeg"
        );
      } catch (err) {
        // Blob storage being down must not lose the finding itself.
        console.error("Proctoring frame upload failed:", err);
      }
    }

    if (becomesReference && screenshotUrl) {
      // Only the first writer wins, so a parallel frame cannot replace it.
      await prisma.interview.updateMany({
        where: { id: session.id, referenceFaceUrl: null },
        data: { referenceFaceUrl: screenshotUrl },
      });
    }

    if (events.length === 0) {
      if (periodic) {
        await prisma.proctoringEvent.create({
          data: {
            interviewId: session.id,
            type: "PERIODIC_SCREENSHOT",
            severity: 1,
            detail: analysis.observation,
            screenshotUrl,
          },
        });
      }
      return NextResponse.json({ recorded: true, warnings: [] });
    }

    await prisma.proctoringEvent.createMany({
      data: events.map((e) => ({
        interviewId: session.id,
        type: e.type,
        severity: PROCTOR_EVENT_CONFIG[e.type]?.severity ?? 2,
        detail: e.detail.slice(0, 500),
        screenshotUrl,
      })),
    });

    // The client shows these to nudge the candidate back into frame.
    return NextResponse.json({
      recorded: true,
      warnings: events.map((e) => ({
        type: e.type,
        message: PROCTOR_EVENT_CONFIG[e.type]?.description ?? "",
      })),
    });
  } catch (err) {
    console.error("Proctoring error:", err);
    return NextResponse.json({ recorded: false, reason: "ERROR" }, { status: 200 });
  }
}
