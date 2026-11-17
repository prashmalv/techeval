import { NextRequest, NextResponse } from "next/server";
import { requireOrg } from "@/lib/org";
import { parseJobDescription } from "@/lib/ai/job-description";
import { DocumentError, extractDocument } from "@/lib/documents";
import { sanitizeRichText } from "@/lib/sanitize";
import { apiError } from "@/lib/api";

export const maxDuration = 60;

/**
 * Reads an uploaded JD (PDF, DOCX or text) and returns the Create Job form's
 * fields. Nothing is saved — the recruiter reviews the result before creating
 * the job.
 */
export async function POST(req: NextRequest) {
  try {
    await requireOrg("RECRUITER");

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file was uploaded." }, { status: 400 });
    }

    const { text } = await extractDocument(
      Buffer.from(await file.arrayBuffer()),
      file.name,
      file.type
    );
    const parsed = await parseJobDescription(text);

    return NextResponse.json({ ...parsed, description: sanitizeRichText(parsed.description) });
  } catch (err) {
    if (err instanceof DocumentError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return apiError(err, "Failed to read the job description");
  }
}
