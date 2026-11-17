import { NextRequest, NextResponse } from "next/server";
import { findNextRound } from "@/lib/next-round";

/** The candidate's next round after this one, if any. The token holder is that candidate. */
export async function GET(_req: NextRequest, { params }: { params: { token: string } }) {
  if (!params.token || params.token.length < 20) return NextResponse.json({ next: null });
  return NextResponse.json({ next: await findNextRound(params.token) });
}
