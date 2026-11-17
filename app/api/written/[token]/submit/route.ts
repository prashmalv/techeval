import { NextRequest, NextResponse } from "next/server";
import { resolveWrittenSession } from "@/lib/written/access";
import { finaliseWritten } from "@/lib/written/service";

export const maxDuration = 300;

/**
 * Submits the written round and produces the report. Idempotent: a double
 * submit (button + timer firing together) never double-charges.
 */
export async function POST(_req: NextRequest, { params }: { params: { token: string } }) {
  const result = await resolveWrittenSession(params.token, ["IN_PROGRESS"]);
  if (!result.ok) {
    if (result.reason === "ALREADY_COMPLETED") {
      return NextResponse.json({ ok: true, alreadyCompleted: true });
    }
    return NextResponse.json({ error: result.message }, { status: result.status });
  }

  try {
    await finaliseWritten(result.session.id);
  } catch (err) {
    console.error("Failed to finalise written round:", err);
    // The candidate is done either way; HR can re-run the evaluation.
    return NextResponse.json({ ok: true, evaluationPending: true });
  }

  return NextResponse.json({ ok: true });
}
