import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { uploadApplicantResume } from "@/lib/azure-storage";
import { parseResume, scoreRelevancy } from "@/lib/ai/resume";
import { apiError, notFound } from "@/lib/api";

const MAX_BYTES = 5 * 1024 * 1024;

export const maxDuration = 60;

/**
 * Uploads a resume PDF, extracts its fields, and — when a jobId is given —
 * scores it against that job.
 *
 * Returns the data for the "Create Applicant" form to pre-fill; nothing is
 * persisted as an applicant here, so the recruiter can still correct the
 * extraction before saving.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireOrg("RECRUITER");

    const form = await req.formData();
    const file = form.get("file");
    const jobId = form.get("jobId");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file was uploaded." }, { status: 400 });
    }
    if (file.type !== "application/pdf") {
      return NextResponse.json(
        { error: "Only PDF resumes are supported." },
        { status: 400 }
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Resume is larger than 5MB." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const base64 = buffer.toString("base64");

    const [resume, resumeUrl] = await Promise.all([
      parseResume(base64),
      uploadApplicantResume(buffer, file.name, ctx.orgId, file.type),
    ]);

    let relevancy: Awaited<ReturnType<typeof scoreRelevancy>> | null = null;

    if (typeof jobId === "string" && jobId) {
      const job = await prisma.job.findFirst({
        where: { id: jobId, orgId: ctx.orgId },
        select: {
          title: true,
          requiredSkills: true,
          minExperience: true,
          maxExperience: true,
          description: true,
        },
      });
      if (!job) return notFound("Job");

      relevancy = await scoreRelevancy({
        resume,
        jobTitle: job.title,
        requiredSkills: job.requiredSkills,
        minExperience: job.minExperience,
        maxExperience: job.maxExperience,
        description: job.description,
      });
    }

    return NextResponse.json({
      resume,
      resumeUrl,
      resumeFileName: file.name,
      relevancy,
    });
  } catch (err) {
    return apiError(err, "Failed to parse resume");
  }
}
