"use server";

import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import type { ActionResult } from "@/lib/utils";

const giftSearchSchema = z.object({
  recipient: z.string().trim().min(1).max(40),
  relationship: z.string().trim().min(1).max(40),
  occasion: z.string().trim().min(1).max(40),
  maxBudget: z.number().finite().min(200).max(250000),
  jewelleryType: z.string().trim().max(40).optional(),
  style: z.string().trim().max(40).optional(),
  deliveryDaysWindow: z.number().int().min(1).max(60).optional(),
});

export type GiftRecommendation = {
  id: string;
  variantId: string;
  slug: string;
  name: string;
  brand: string;
  categoryName: string;
  price: number;
  compareAtPrice: number | null;
  image: string | null;
  availableStock: number;
  estimatedDispatchDays: number;
  giftMatchReason: string;
};

export async function findPersonalizedGifts(
  rawInput: z.infer<typeof giftSearchSchema>,
): Promise<ActionResult<{ items: GiftRecommendation[]; fitsTimeline: boolean }>> {
  const parsed = giftSearchSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid gift finder input",
    };
  }

  const session = await auth();
  const data = parsed.data;

  try {
    const products = await prisma.product.findMany({
      where: {
        status: "ACTIVE",
        approvalStatus: "APPROVED",
        seller: { verificationStatus: "APPROVED" },
        basePrice: { lte: data.maxBudget },
      },
      include: {
        category: { select: { name: true, slug: true } },
        seller: { select: { processingDays: true } },
        images: {
          where: { kind: { not: "VIDEO" } },
          orderBy: { sortOrder: "asc" },
          take: 1,
        },
        variants: {
          where: { isActive: true },
          orderBy: { price: "asc" },
        },
      },
      take: 100,
      orderBy: { createdAt: "desc" },
    });

    const typeWord = data.jewelleryType?.toLowerCase() || "";
    const styleWord = data.style?.toLowerCase() || "";
    const occWord = data.occasion.toLowerCase();

    const scored = products
      .map((p) => {
        const v = p.variants.find(
          (vr) => vr.stock - vr.reservedStock > 0 && Number(vr.price) <= data.maxBudget,
        );
        if (!v) return null;

        const dispatchDays = Math.max(1, p.seller.processingDays || 2);
        const estimatedTotalDays = dispatchDays + 3; // dispatch + standard transit
        const hay = `${p.name} ${p.shortDescription ?? ""} ${p.category.name}`.toLowerCase();

        let score = 10;
        if (typeWord && hay.includes(typeWord)) score += 35;
        if (styleWord && hay.includes(styleWord)) score += 20;
        if (hay.includes(occWord)) score += 15;
        if (
          data.deliveryDaysWindow &&
          estimatedTotalDays <= data.deliveryDaysWindow
        ) {
          score += 20;
        }

        const price = Number(v.price);
        return {
          score,
          item: {
            id: p.id,
            variantId: v.id,
            slug: p.slug,
            name: p.name,
            brand: p.brand,
            categoryName: p.category.name,
            price,
            compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : null,
            image: p.images[0]?.url || p.thumbnail || null,
            availableStock: v.stock - v.reservedStock,
            estimatedDispatchDays: estimatedTotalDays,
            giftMatchReason: `Curated for ${data.recipient} (${data.occasion}) within ₹${data.maxBudget.toLocaleString("en-IN")}. Ready for gift wrapping at checkout.`,
          } satisfies GiftRecommendation,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12)
      .map((x) => x.item);

    await safeSchemaQuery(
      () =>
        prisma.analyticsEvent.create({
          data: {
            userId: session?.user?.id ?? null,
            eventName: "GIFT_FINDER_COMPLETED",
            path: "/gift-finder",
            metadata: {
              occasion: data.occasion,
              recipient: data.recipient,
              maxBudget: data.maxBudget,
              resultsCount: scored.length,
            },
          },
        }),
      null,
    );

    const fitsTimeline =
      !data.deliveryDaysWindow ||
      scored.some((item) => item.estimatedDispatchDays <= data.deliveryDaysWindow!);

    return {
      success: true,
      data: {
        items: scored,
        fitsTimeline,
      },
    };
  } catch (error) {
    console.error("findPersonalizedGifts error:", error);
    return {
      success: false,
      error: "Could not load gift recommendations right now",
    };
  }
}
