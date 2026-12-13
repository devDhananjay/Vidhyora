"use server";

import { z } from "zod";
import prisma from "@/lib/prisma";
import { buildProductWhere } from "@/lib/products/product-query";
import { catalogueMaterialWhere, giftMaterials, jewelleryStyleTerms } from "@/lib/products/catalogue-preferences";
import { getRequestIp, rateLimit } from "@/lib/security/rate-limit";
import type { ActionResult } from "@/lib/utils";

const giftSearchSchema = z.object({
  recipient: z.string().trim().min(1).max(40),
  relationship: z.string().trim().min(1).max(40),
  occasion: z.string().trim().min(1).max(40),
  maxBudget: z.number().finite().min(200).max(250000),
  jewelleryType: z.string().trim().max(40).optional(),
  style: z.string().trim().max(40).optional(),
  material: z.enum(giftMaterials).optional(),
  deliveryDaysWindow: z.number().int().min(1).max(60).optional(),
});

export type GiftRecommendation = {
  id: string;
  variantId: string;
  sku: string;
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

  if (!rateLimit(`gift-finder:${await getRequestIp()}`, 25, 60_000).ok) {
    return { success: false, error: "Please wait before searching for more gifts." };
  }
  const data = parsed.data;

  try {
    const variantWhere = {
      isActive: true, price: { lte: data.maxBudget }, stock: { gt: prisma.productVariant.fields.reservedStock },
    };
    const products = await prisma.product.findMany({
      where: {
        AND: [
          buildProductWhere({ item: data.jewelleryType?.toLowerCase() }),
          catalogueMaterialWhere(data.material),
          { variants: { some: variantWhere } },
        ],
      },
      select: {
        id: true, slug: true, name: true, brand: true, shortDescription: true, thumbnail: true,
        category: { select: { name: true } },
        seller: { select: { processingDays: true } },
        images: { where: { kind: { not: "VIDEO" } }, orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } },
        variants: { where: variantWhere, orderBy: [{ price: "asc" }, { sku: "asc" }], take: 1 },
      },
      take: 100,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
    const style = data.style;
    const stylePattern = style && Object.hasOwn(jewelleryStyleTerms, style)
      ? jewelleryStyleTerms[style as keyof typeof jewelleryStyleTerms] : undefined;

    const scored = products.flatMap((p) => {
        const v = p.variants[0];
        if (!v) return [];
        const dispatchDays = Math.max(1, p.seller.processingDays || 2);
        if (data.deliveryDaysWindow && dispatchDays > data.deliveryDaysWindow) return [];
        const hay = `${p.name} ${p.shortDescription ?? ""} ${p.category.name}`.toLowerCase();
        let score = 0;
        if (stylePattern?.test(hay)) score += 20;
        if (hay.includes(data.occasion.toLowerCase())) score += 15;
        if (hay.includes(data.recipient.toLowerCase())) score += 5;
        if (hay.includes(data.relationship.toLowerCase())) score += 5;
        const price = Number(v.price);
        return [{
          score,
          item: {
            id: p.id,
            variantId: v.id,
            sku: v.sku,
            slug: p.slug,
            name: p.name,
            brand: p.brand,
            categoryName: p.category.name,
            price,
            compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : null,
            image: p.images[0]?.url || p.thumbnail || null,
            availableStock: v.stock - v.reservedStock,
            estimatedDispatchDays: dispatchDays,
            giftMatchReason: `${p.category.name} under ₹${data.maxBudget.toLocaleString("en-IN")}. Gift packaging available.`,
          } satisfies GiftRecommendation,
        }];
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 12)
      .map((x) => x.item);

    const fitsTimeline = !data.deliveryDaysWindow || scored.length > 0;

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
