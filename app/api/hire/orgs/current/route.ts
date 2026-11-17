import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { apiError } from "@/lib/api";

const patchSchema = z.object({
  name: z.string().min(2, "Organisation name is too short").max(120).optional(),
  billingEmail: z.string().email("Enter a valid email").optional().or(z.literal("")),
  gstin: z.string().max(20).optional().or(z.literal("")),
});

export async function GET() {
  try {
    const ctx = await requireOrg("VIEWER");

    const org = await prisma.organization.findUnique({
      where: { id: ctx.orgId },
      select: {
        id: true,
        name: true,
        slug: true,
        billingEmail: true,
        gstin: true,
        creditBalance: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ org, role: ctx.role });
  } catch (err) {
    return apiError(err, "Failed to load organisation");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireOrg("ADMIN");
    const data = patchSchema.parse(await req.json());

    const org = await prisma.organization.update({
      where: { id: ctx.orgId },
      data: {
        name: data.name?.trim(),
        // Empty string clears the field; undefined leaves it untouched.
        billingEmail: data.billingEmail === undefined ? undefined : data.billingEmail || null,
        gstin: data.gstin === undefined ? undefined : data.gstin || null,
      },
      select: { id: true, name: true, slug: true, billingEmail: true, gstin: true },
    });

    return NextResponse.json({ org });
  } catch (err) {
    return apiError(err, "Failed to update organisation");
  }
}
