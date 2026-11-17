import { NextResponse } from "next/server";
import { z } from "zod";
import { OrgAccessError } from "@/lib/org";

/**
 * Turns the errors our route handlers actually throw into JSON responses,
 * so each handler's catch block is one line.
 */
export function apiError(err: unknown, fallback: string): NextResponse {
  if (err instanceof OrgAccessError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (err instanceof z.ZodError) {
    const issue = err.errors[0];
    const field = issue.path.join(".");
    return NextResponse.json(
      { error: field ? `${field}: ${issue.message}` : issue.message },
      { status: 400 }
    );
  }
  console.error(`${fallback}:`, err);
  return NextResponse.json(
    { error: err instanceof Error ? err.message : fallback },
    { status: 500 }
  );
}

export function notFound(what: string): NextResponse {
  return NextResponse.json({ error: `${what} not found.` }, { status: 404 });
}

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** Trims, drops blanks, and de-duplicates a skills/tags array case-insensitively. */
export function cleanTags(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = raw.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}
