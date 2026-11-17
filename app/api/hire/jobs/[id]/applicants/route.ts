import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { apiError, notFound, paginationSchema } from "@/lib/api";
import type { Prisma } from "@prisma/client";

const applicantSchema = z.object({
  name: z.string().min(2, "Applicant name is required").max(120),
  email: z.string().email("Enter a valid email"),
  countryCode: z.string().max(6).default("+91"),
  phone: z.string().max(20).optional().or(z.literal("")),
  resumeUrl: z.string().url().optional().or(z.literal("")),
  resumeFileName: z.string().max(200).optional().or(z.literal("")),
  /** Passed through from /api/hire/ai/parse-resume so we don't re-parse. */
  parsedResume: z.record(z.unknown()).optional(),
  relevancyScore: z.coerce.number().min(0).max(100).optional(),
  relevancyNotes: z.string().max(2000).optional(),
});

const bodySchema = z.object({
  applicants: z.array(applicantSchema).min(1, "Add at least one applicant").max(200),
});

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("VIEWER");
    const { searchParams } = new URL(req.url);
    const { page, limit } = paginationSchema.parse({
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });
    const q = searchParams.get("q")?.trim();

    const job = await prisma.job.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      select: { id: true },
    });
    if (!job) return notFound("Job");

    const where = {
      jobId: params.id,
      ...(q
        ? {
            applicant: {
              OR: [
                { name: { contains: q, mode: "insensitive" as const } },
                { email: { contains: q, mode: "insensitive" as const } },
              ],
            },
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.jobApplicant.findMany({
        where,
        include: {
          applicant: {
            include: { _count: { select: { interviews: true } } },
          },
        },
        orderBy: { appliedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.jobApplicant.count({ where }),
    ]);

    return NextResponse.json({ applicants: rows, total, page, limit });
  } catch (err) {
    return apiError(err, "Failed to load applicants");
  }
}

/**
 * Adds one or many applicants to a job.
 *
 * Applicants are org-level records keyed by email, so re-adding a known
 * candidate to a second job reuses their profile rather than duplicating it.
 * Per-applicant failures are reported individually — one bad row in a bulk
 * upload must not discard the rest.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const { applicants } = bodySchema.parse(await req.json());

    const job = await prisma.job.findFirst({
      where: { id: params.id, orgId: ctx.orgId },
      select: { id: true },
    });
    if (!job) return notFound("Job");

    const added: { id: string; name: string; email: string }[] = [];
    const skipped: { email: string; reason: string }[] = [];

    for (const input of applicants) {
      const email = input.email.trim().toLowerCase();

      try {
        const applicant = await prisma.applicant.upsert({
          where: { orgId_email: { orgId: ctx.orgId, email } },
          create: {
            orgId: ctx.orgId,
            name: input.name.trim(),
            email,
            countryCode: input.countryCode || "+91",
            phone: input.phone || null,
            resumeUrl: input.resumeUrl || null,
            resumeFileName: input.resumeFileName || null,
            parsedResume: (input.parsedResume as Prisma.InputJsonValue | undefined) ?? undefined,
          },
          update: {
            name: input.name.trim(),
            phone: input.phone || undefined,
            // Only overwrite an existing resume when a new one was supplied.
            resumeUrl: input.resumeUrl || undefined,
            resumeFileName: input.resumeFileName || undefined,
            parsedResume: (input.parsedResume as Prisma.InputJsonValue | undefined) ?? undefined,
          },
        });

        const link = await prisma.jobApplicant.findUnique({
          where: { jobId_applicantId: { jobId: params.id, applicantId: applicant.id } },
        });

        if (link) {
          skipped.push({ email, reason: "Already added to this job" });
          continue;
        }

        await prisma.jobApplicant.create({
          data: {
            jobId: params.id,
            applicantId: applicant.id,
            relevancyScore: input.relevancyScore ?? null,
            relevancyNotes: input.relevancyNotes ?? null,
          },
        });

        added.push({ id: applicant.id, name: applicant.name, email });
      } catch (rowErr) {
        skipped.push({
          email,
          reason: rowErr instanceof Error ? rowErr.message : "Could not be added",
        });
      }
    }

    return NextResponse.json({ added, skipped }, { status: added.length > 0 ? 201 : 200 });
  } catch (err) {
    return apiError(err, "Failed to add applicants");
  }
}
