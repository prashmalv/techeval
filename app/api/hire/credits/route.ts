import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireOrg } from "@/lib/org";
import { recordCredits } from "@/lib/credits";
import { apiError, paginationSchema } from "@/lib/api";
import { CREDIT_PACKS, buildOrderSummary } from "@/types/interview";

const purchaseSchema = z.object({
  packId: z.string().min(1),
  quantity: z.coerce.number().int().min(1).max(100),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireOrg("VIEWER");
    const { searchParams } = new URL(req.url);
    const { page, limit } = paginationSchema.parse({
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });

    const [ledger, ledgerTotal, purchases] = await Promise.all([
      prisma.creditLedger.findMany({
        where: { orgId: ctx.orgId },
        include: {
          interview: {
            select: {
              id: true,
              applicant: { select: { name: true } },
              job: { select: { title: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.creditLedger.count({ where: { orgId: ctx.orgId } }),
      prisma.creditPurchase.findMany({
        where: { orgId: ctx.orgId },
        include: { createdBy: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);

    return NextResponse.json({
      balance: ctx.creditBalance,
      ledger,
      ledgerTotal,
      purchases,
      page,
      limit,
    });
  } catch (err) {
    return apiError(err, "Failed to load credits");
  }
}

/**
 * Records a credit purchase and tops up the balance.
 *
 * There is no payment gateway wired in yet, so this books the order and issues
 * the credits directly. When a gateway lands, the credit grant moves behind the
 * payment-success webhook and this endpoint only creates the pending order.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireOrg("ADMIN");
    const { packId, quantity } = purchaseSchema.parse(await req.json());

    const pack = CREDIT_PACKS.find((p) => p.id === packId);
    if (!pack) {
      return NextResponse.json({ error: "Unknown credit pack." }, { status: 400 });
    }

    const summary = buildOrderSummary(pack, quantity);

    const result = await prisma.$transaction(async (tx) => {
      const count = await tx.creditPurchase.count({ where: { orgId: ctx.orgId } });

      const purchase = await tx.creditPurchase.create({
        data: {
          orgId: ctx.orgId,
          packName: summary.packName,
          packCredits: summary.packCredits,
          quantity: summary.quantity,
          unitPriceInr: summary.unitPriceInr,
          discountPct: summary.discountPct,
          subtotalInr: summary.subtotalInr,
          cgstInr: summary.cgstInr,
          sgstInr: summary.sgstInr,
          totalInr: summary.totalInr,
          creditsAdded: summary.creditsTotal,
          invoiceNo: `${ctx.orgSlug.toUpperCase().slice(0, 8)}-${String(count + 1).padStart(5, "0")}`,
          createdById: ctx.userId,
        },
      });

      const balance = await recordCredits({
        orgId: ctx.orgId,
        delta: summary.creditsTotal,
        reason: "PURCHASE",
        note: `${summary.quantity} × ${summary.packName} (${summary.packCredits} credits each)`,
        tx,
      });

      return { purchase, balance };
    });

    return NextResponse.json(
      { purchase: result.purchase, balance: result.balance, summary },
      { status: 201 }
    );
  } catch (err) {
    return apiError(err, "Failed to purchase credits");
  }
}
