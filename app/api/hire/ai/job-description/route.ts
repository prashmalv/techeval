import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/lib/org";
import { generateJobDescription } from "@/lib/ai/job-description";
import { apiError, cleanTags } from "@/lib/api";

const schema = z.object({
  title: z.string().min(2, "Enter a job title first").max(100),
  industry: z.string().max(80).optional().or(z.literal("")),
  level: z.enum(["INTERN", "JUNIOR", "MID", "SENIOR", "LEAD", "PRINCIPAL", "EXECUTIVE"]),
  type: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP"]),
  minExperience: z.coerce.number().min(0).max(50),
  maxExperience: z.coerce.number().min(0).max(50),
  requiredSkills: z.array(z.string()).default([]),
});

export async function POST(req: NextRequest) {
  try {
    await requireOrg("RECRUITER");
    const data = schema.parse(await req.json());

    const result = await generateJobDescription({
      ...data,
      industry: data.industry || undefined,
      requiredSkills: cleanTags(data.requiredSkills),
    });

    return NextResponse.json(result);
  } catch (err) {
    return apiError(err, "Failed to generate job description");
  }
}
