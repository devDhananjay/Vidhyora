"use server";

import { randomBytes, randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { activeVariantQuantity, lockCart } from "@/lib/cart/cart-lines";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { assertAiRateLimit } from "@/lib/ai/rate-limit";
import {
  generateStylistLook,
  type StylistAnalysisResult,
} from "@/lib/ai/stylist-engine";
import { getOrCreateCartSession } from "@/lib/cart/cart-session";
import type { ActionResult } from "@/lib/utils";

const generateSchema = z.object({
  outfitColor: z.string().trim().max(40).optional(),
  outfitCategory: z.string().trim().max(60).optional(),
  occasion: z.string().trim().max(40).optional(),
  budget: z.number().finite().min(100).max(500000).optional(),
  preferredMetal: z.string().trim().max(40).optional(),
  jewelleryTypes: z.array(z.string().trim().max(40)).max(6).optional(),
  stylePreference: z.string().trim().max(60).optional(),
  imageBase64: z.string().max(7_500_000).optional(),
  imageMimeType: z
    .enum(["image/jpeg", "image/png", "image/webp"])
    .optional(),
  consentGiven: z.boolean().default(false),
});

export type SavedStylistLookSummary = {
  id: string;
  shareCode: string;
  title: string;
  occasion: string | null;
  outfitColor: string | null;
  outfitCategory: string | null;
  preferredMetal: string | null;
  aiSummary: string | null;
  totalPrice: number;
  productIds: string[];
  createdAt: string;
};

export async function createStylistRecommendation(
  rawInput: z.infer<typeof generateSchema>,
): Promise<
  ActionResult<
    StylistAnalysisResult & {
      lookId: string | null;
      shareCode: string | null;
    }
  >
> {
  const session = await auth();
  const rateKey = session?.user?.id || "guest-stylist";

  try {
    assertAiRateLimit(`stylist:${rateKey}`);
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Rate limit exceeded",
    };
  }

  const parsed = generateSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid styling input",
    };
  }

  if (parsed.data.imageBase64 && !parsed.data.consentGiven) {
    return {
      success: false,
      error: "Please confirm photo analysis consent before uploading an outfit photo.",
    };
  }

  try {
    const result = await generateStylistLook({
      outfitColor: parsed.data.outfitColor,
      outfitCategory: parsed.data.outfitCategory,
      occasion: parsed.data.occasion,
      budget: parsed.data.budget,
      preferredMetal: parsed.data.preferredMetal,
      jewelleryTypes: parsed.data.jewelleryTypes,
      stylePreference: parsed.data.stylePreference,
      imageBase64: parsed.data.imageBase64,
      imageMimeType: parsed.data.imageMimeType,
    });

    await safeSchemaQuery(
      () =>
        prisma.analyticsEvent.create({
          data: {
            userId: session?.user?.id ?? null,
            eventName: "AI_STYLIST_USED",
            path: "/ai-stylist",
            metadata: {
              occasion: parsed.data.occasion ?? null,
              outfitColor: result.detectedOutfitColor,
              piecesCount: result.pieces.length,
              usedAiVision: result.usedAiVision,
            },
          },
        }),
      null,
    );

    const shareCode = randomBytes(5).toString("hex");
    const saved = await safeSchemaQuery(
      () =>
        prisma.stylistLook.create({
          data: {
            userId: session?.user?.id ?? null,
            shareCode,
            title: `${result.detectedOutfitColor} ${result.detectedOutfitCategory} Look`,
            occasion: parsed.data.occasion ?? null,
            budget: parsed.data.budget ?? null,
            outfitColor: result.detectedOutfitColor,
            outfitCategory: result.detectedOutfitCategory,
            preferredMetal: result.recommendedMetal,
            styleTags: parsed.data.stylePreference
              ? [parsed.data.stylePreference]
              : [],
            aiSummary: result.styleSummary,
            productIds: result.pieces.map((p) => p.productId),
            totalPrice: result.totalPrice,
            consentGiven: parsed.data.consentGiven,
            // Never retain uploaded customer outfit photos permanently by default
            outfitImageUrl: null,
          },
          select: { id: true, shareCode: true },
        }),
      null,
    );

    revalidatePath("/ai-stylist");

    return {
      success: true,
      data: {
        ...result,
        lookId: saved?.id ?? null,
        shareCode: saved?.shareCode ?? null,
      },
    };
  } catch (error) {
    console.error("createStylistRecommendation error:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Could not generate look right now",
    };
  }
}

export async function getMyStylistLooks(): Promise<SavedStylistLookSummary[]> {
  const session = await auth();
  if (!session?.user?.id) return [];

  return safeSchemaQuery(async () => {
    const rows = await prisma.stylistLook.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
      take: 12,
    });

    return rows.map((r) => ({
      id: r.id,
      shareCode: r.shareCode,
      title: r.title,
      occasion: r.occasion,
      outfitColor: r.outfitColor,
      outfitCategory: r.outfitCategory,
      preferredMetal: r.preferredMetal,
      aiSummary: r.aiSummary,
      totalPrice: Number(r.totalPrice),
      productIds: Array.isArray(r.productIds)
        ? r.productIds.filter((id): id is string => typeof id === "string")
        : [],
      createdAt: r.createdAt.toISOString(),
    }));
  }, []);
}

export async function deleteStylistLook(
  lookId: string,
): Promise<ActionResult<{ deleted: boolean }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }

  try {
    await prisma.stylistLook.deleteMany({
      where: { id: lookId, userId: session.user.id },
    });
    revalidatePath("/ai-stylist");
    return { success: true, data: { deleted: true } };
  } catch (error) {
    console.error("deleteStylistLook error:", error);
    return { success: false, error: "Failed to delete look" };
  }
}

const bundleInput = z.array(z.object({
  productId: z.string().min(1).max(80),
  variantId: z.string().min(1).max(80),
})).min(1).max(10);

export async function addStylistBundleToCart(
  items: Array<{ productId: string; variantId: string }>,
  lookId?: string,
): Promise<ActionResult<{ addedCount: number }>> {
  const parsed = bundleInput.safeParse(items);
  if (!parsed.success || (lookId != null && (typeof lookId !== "string" || lookId.length > 80))) {
    return { success: false, error: "No valid items selected" };
  }

  try {
    const { cartId } = await getOrCreateCartSession();
    return await prisma.$transaction(async (tx) => {
      await lockCart(tx, cartId);
      const selections = parsed.data;
      const variants = await tx.productVariant.findMany({
        where: { id: { in: selections.map(({ variantId }) => variantId) } },
        include: { product: { select: {
          sellerId: true,
          status: true,
          approvalStatus: true,
          seller: { select: { verificationStatus: true } },
        } } },
      });
      const byId = new Map(variants.map((variant) => [variant.id, variant]));
      const unitsByVariant = new Map<string, number>();

      for (const selection of selections) {
        const variant = byId.get(selection.variantId);
        if (!variant?.isActive || variant.productId !== selection.productId ||
            variant.product.status !== "ACTIVE" || variant.product.approvalStatus !== "APPROVED" ||
            variant.product.seller.verificationStatus !== "APPROVED") {
          return { success: false, error: "One of these pieces is no longer available" } as const;
        }
        unitsByVariant.set(variant.id, (unitsByVariant.get(variant.id) ?? 0) + 1);
      }

      const look = lookId ? await tx.curatedLook.findUnique({ where: { id: lookId } }) : null;
      const expected = new Set(Array.isArray(look?.productIds) ? look.productIds : []);
      const canApplyOffer = look?.isActive && expected.size >= 2 && expected.size === selections.length &&
        new Set(selections.map(({ productId }) => productId)).size === expected.size &&
        selections.every(({ productId }) => expected.has(productId)) &&
        (!look.sellerId || variants.every((variant) => variant.product.sellerId === look.sellerId));
      if (lookId && !canApplyOffer) {
        return { success: false, error: "This set offer changed. Refresh the look before adding it." } as const;
      }
      const percent = canApplyOffer ? Math.min(25, Number(look.bundleDiscountPercent)) : 0;
      const lineKey = percent > 0 ? `bundle:${randomUUID()}` : "";
      const writes: Array<() => Promise<unknown>> = [];

      for (const [variantId, count] of unitsByVariant) {
        const variant = byId.get(variantId)!;
        const key = { cartId, variantId, lineKey };
        const existing = lineKey ? null : await tx.cartItem.findUnique({
          where: { cartId_variantId_lineKey: key },
        });
        const others = await activeVariantQuantity(tx, cartId, variantId, existing?.id);
        const quantity = count + (existing?.quantity ?? 0);
        if (others + quantity > variant.stock - variant.reservedStock) {
          return { success: false, error: "One of these pieces has insufficient stock for the complete look" } as const;
        }
        writes.push(() => tx.cartItem.upsert({
          where: { cartId_variantId_lineKey: key },
          create: {
            ...key, productId: variant.productId, quantity,
            bundlePercent: percent || null, bundleSize: percent ? selections.length : null,
          },
          update: { quantity, savedForLater: false },
        }));
      }
      for (const write of writes) await write();
      return { success: true, data: { addedCount: selections.length } } as const;
    }).then((result) => {
      if (result.success) {
        revalidatePath("/cart");
        revalidatePath("/checkout");
      }
      return result;
    });
  } catch (error) {
    console.error("addStylistBundleToCart error:", error);
    return { success: false, error: "Could not add complete look to bag" };
  }
}
