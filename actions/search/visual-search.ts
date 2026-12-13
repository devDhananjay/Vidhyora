"use server";

import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { assertAiRateLimit } from "@/lib/ai/rate-limit";
import { getRequestIp } from "@/lib/security/rate-limit";
import {
  embedJewelleryPhoto,
  visualDistance,
  VISUAL_EMBEDDING_VERSION,
} from "@/lib/search/visual-embedding";
import { matchesMagicBytes } from "@/lib/storage";
import type { ActionResult } from "@/lib/utils";

const searchInputSchema = z.object({
  consent: z.literal(true),
  imageBase64: z.string().min(32).max(7_500_000),
  imageMimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  categoryHint: z.string().trim().max(40).optional(),
  maxPrice: z.number().finite().min(100).max(500000).optional(),
});

type VisualSearchMatch = {
  id: string;
  slug: string;
  sku: string;
  name: string;
  categoryName: string;
  price: number;
  image: string;
};

export type VisualSearchOutput = {
  category: string | null;
  indexReady: boolean;
  matches: VisualSearchMatch[];
};

const MATCH_LIMIT = 12;
const BATCH_SIZE = 200;

export async function runVisualProductSearch(
  rawInput: z.infer<typeof searchInputSchema>,
): Promise<ActionResult<VisualSearchOutput>> {
  const session = await auth();
  try {
    assertAiRateLimit(`visual-search:${session?.user?.id || await getRequestIp()}`);
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Rate limit exceeded" };
  }

  const parsed = searchInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { success: false, error: "Confirm photo analysis consent and choose a valid photo. Any budget must be between ₹100 and ₹5,00,000." };
  }

  const { imageBase64, imageMimeType, categoryHint, maxPrice } = parsed.data;
  const enabled = await safeSchemaQuery(
    () => prisma.featureFlag.findUnique({ where: { key: "visual_search" }, select: { enabled: true } }), null,
  );
  if (enabled?.enabled === false) return { success: false, error: "Photo search is paused. Try searching by product name or material." };
  const eligible = {
    isActive: true, stock: { gt: prisma.productVariant.fields.reservedStock },
    ...(maxPrice == null ? {} : { price: { lte: maxPrice } }),
  };
  const image = Buffer.from(imageBase64.replace(/^data:[^;]+;base64,/, ""), "base64");
  if (image.length > 5 * 1024 * 1024 || !matchesMagicBytes(image, imageMimeType)) {
    return { success: false, error: "Choose a valid JPG, PNG or WebP photo under 5 MB." };
  }

  let queryVector: number[];
  try {
    queryVector = await embedJewelleryPhoto(image);
  } catch {
    return { success: false, error: "This photo could not be processed. Try a smaller JPG, PNG or WebP photo." };
  }

  try {
    const indexFilter = {
      version: VISUAL_EMBEDDING_VERSION,
      vector: { isEmpty: false },
    };
    const indexReady = await safeSchemaQuery(
      () => prisma.productVisualEmbedding.findFirst({ where: indexFilter, select: { productId: true } }),
      null,
    );
    if (!indexReady) {
      return { success: true, data: { category: categoryHint ?? null, indexReady: false, matches: [] } };
    }

    const ranked: { item: VisualSearchMatch; distance: number }[] = [];
    let lastId: string | undefined;
    while (true) {
      const batch = await prisma.productVisualEmbedding.findMany({
        where: {
          ...indexFilter,
          ...(lastId ? { productId: { gt: lastId } } : {}),
          product: {
            status: "ACTIVE",
            approvalStatus: "APPROVED",
            seller: { verificationStatus: "APPROVED" },
            variants: { some: eligible },
            ...(categoryHint ? { category: { name: { contains: categoryHint.replace(/s$/i, ""), mode: "insensitive" } } } : {}),
          },
        },
        orderBy: { productId: "asc" },
        take: BATCH_SIZE,
        select: {
          productId: true,
          sourceUrl: true,
          vector: true,
          product: {
            select: {
              name: true, slug: true, thumbnail: true,
              variants: { where: eligible, orderBy: [{ price: "asc" }, { sku: "asc" }], take: 1, select: { price: true, sku: true } },
              category: { select: { name: true } },
              images: {
                where: { kind: "IMAGE" },
                orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
                take: 1,
                select: { url: true },
              },
            },
          },
        },
      });

      for (const entry of batch) {
        const { product } = entry;
        const currentSource = product.thumbnail || product.images[0]?.url;
        const variant = product.variants[0];
        if (currentSource !== entry.sourceUrl || !variant) continue;
        const distance = visualDistance(queryVector, entry.vector);
        if (!Number.isFinite(distance) ||
            (ranked.length === MATCH_LIMIT && distance >= ranked[ranked.length - 1].distance)) continue;
        ranked.push({
          distance,
          item: {
            id: entry.productId,
            name: product.name,
            slug: product.slug,
            categoryName: product.category.name,
            price: Number(variant.price),
            sku: variant.sku,
            image: currentSource,
          },
        });
        ranked.sort((a, b) => a.distance - b.distance);
        if (ranked.length > MATCH_LIMIT) ranked.pop();
      }

      if (batch.length < BATCH_SIZE) break;
      lastId = batch[batch.length - 1].productId;
    }

    await safeSchemaQuery(
      () => prisma.analyticsEvent.create({
        data: {
          userId: null,
          eventName: "VISUAL_SEARCH_USED",
          path: "/visual-search",
          metadata: { categoryHint: categoryHint ?? null, matchCount: ranked.length },
        },
      }),
      null,
    );

    return {
      success: true,
      data: { category: categoryHint ?? null, indexReady: true, matches: ranked.map(({ item }) => item) },
    };
  } catch (error) {
    console.error("Visual search query failed:", error);
    return { success: false, error: "Photo search is temporarily unavailable. Try again shortly." };
  }
}
