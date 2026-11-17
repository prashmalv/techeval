import { NextRequest, NextResponse } from "next/server";
import { resolveLiveSession } from "@/lib/live/session";

/**
 * Mints a short-lived Azure Speech token for the browser.
 *
 * The Speech subscription key never reaches the client — Azure issues a 10-minute
 * token which the SDK uses instead. The interview link gates the exchange, so a
 * random visitor cannot spend our Speech quota.
 */
export async function GET(_req: NextRequest, { params }: { params: { token: string } }) {
  const result = await resolveLiveSession(params.token);
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status });
  }

  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;

  if (!key || !region) {
    return NextResponse.json(
      {
        error:
          "Voice is not configured on this deployment. Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION.",
      },
      { status: 503 }
    );
  }

  try {
    const res = await fetch(
      `https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`,
      {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": key,
          "Content-Length": "0",
        },
        cache: "no-store",
      }
    );

    if (!res.ok) {
      console.error("Azure Speech token request failed:", res.status, await res.text());
      return NextResponse.json(
        { error: "Could not start the voice service. Please refresh and try again." },
        { status: 502 }
      );
    }

    const token = await res.text();

    return NextResponse.json(
      {
        token,
        region,
        voice: result.session.aiInterviewer?.voice ?? "en-IN-NeerjaNeural",
        locale: result.session.aiInterviewer?.locale ?? "en-IN",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("Azure Speech token error:", err);
    return NextResponse.json(
      { error: "Could not reach the voice service. Please check your connection." },
      { status: 502 }
    );
  }
}
