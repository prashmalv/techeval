import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { apiError, cleanTags, paginationSchema } from "@/lib/api";
import { sanitizeRichText } from "@/lib/sanitize";

const jobSchema = z.object({
  title: z.string().min(2, "Job title is required").max(100),
  industry: z.string().max(80).optional().or(z.literal("")),
  level: z.enum(["INTERN", "JUNIOR", "MID", "SENIOR", "LEAD", "PRINCIPAL", "EXECUTIVE"]),
  type: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP"]),
  minExperience: z.coerce.number().min(0).max(50),
  maxExperience: z.coerce.number().min(0).max(50),
  requiredSkills: z.array(z.string()).min(1, "Add at least one required skill"),
  description: z.string().min(20, "Job description is too short").max(10000),
  openings: z.coerce.number().int().min(1).max(999),
  status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "CLOSED"]).default("ACTIVE"),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireOrg("VIEWER");
    const { searchParams } = new URL(req.url);
    const { page, limit } = paginationSchema.parse({
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });

    const q = searchParams.get("q")?.trim();
    const status = searchParams.get("status");

    const where = {
      orgId: ctx.orgId,
      ...(status ? { status: status as never } : {}),
      ...(q ? { title: { contains: q, mode: "insensitive" as const } } : {}),
    };

    const [jobs, total] = await Promise.all([
      prisma.job.findMany({
        where,
        include: {
          _count: { select: { applicants: true, interviews: true, rounds: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.job.count({ where }),
    ]);

    return NextResponse.json({ jobs, total, page, limit });
  } catch (err) {
    return apiError(err, "Failed to load jobs");
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireOrg("RECRUITER");
    const data = jobSchema.parse(await req.json());

    if (data.maxExperience < data.minExperience) {
      return NextResponse.json(
        { error: "Max experience cannot be less than min experience." },
        { status: 400 }
      );
    }

    const job = await prisma.job.create({
      data: {
        orgId: ctx.orgId,
        title: data.title.trim(),
        industry: data.industry || null,
        level: data.level,
        type: data.type,
        minExperience: data.minExperience,
        maxExperience: data.maxExperience,
        requiredSkills: cleanTags(data.requiredSkills),
        description: sanitizeRichText(data.description),
        openings: data.openings,
        status: data.status,
        createdById: ctx.userId,
      },
    });

    return NextResponse.json({ job }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to create job");
  }
}
