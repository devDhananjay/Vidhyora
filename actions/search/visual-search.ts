"use server";

import sharp from "sharp";
import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { assertAiRateLimit } from "@/lib/ai/rate-limit";
import { matchesMagicBytes } from "@/lib/storage";
import type { ActionResult } from "@/lib/utils";

const searchInputSchema = z.object({
  imageBase64: z.string().min(32).max(7_500_000),
  imageMimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  categoryHint: z.string().trim().max(40).optional(),
  maxPrice: z.number().finite().min(100).max(500000).optional(),
});

export type VisualSearchMatch = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  categoryName: string;
  price: number;
  compareAtPrice: number | null;
  image: string | null;
  metalLabel: string;
  similarityReason: string;
  inStock: boolean;
};

export type VisualSearchOutput = {
  detectedTone: string;
  detectedCategoryHint: string | null;
  matches: VisualSearchMatch[];
};

async function detectImageTone(base64: string, mimeType: string) {
  const clean = base64.replace(/^data:[^;]+;base64,/, "");
  const buffer = Buffer.from(clean, "base64");
  if (buffer.length > 5 * 1024 * 1024) {
    throw new Error("Image exceeds 5 MB upload limit");
  }
  if (!matchesMagicBytes(buffer, mimeType)) {
    throw new Error("File signature does not match declared image type");
  }

  const { dominant } = await sharp(buffer)
    .resize(64, 64, { fit: "cover" })
    .removeAlpha()
    .stats();

  const { r, g, b } = dominant;
  if (r > 175 && g > 125 && b < 115) return "Gold";
  if (r > 165 && g > 105 && b >= 115 && r > b + 15) return "Rose Gold";
  if (r < 85 && g < 85 && b < 85) return "Oxidised";
  if (Math.abs(r - g) < 22 && Math.abs(g - b) < 22 && r >= 130) {
    return "Silver / White Gold";
  }
  return r > b + 20 ? "Gold" : "Stainless Steel";
}

export async function runVisualProductSearch(
  rawInput: z.infer<typeof searchInputSchema>,
): Promise<ActionResult<VisualSearchOutput>> {
  const session = await auth();
  try {
    assertAiRateLimit(`visual-search:${session?.user?.id || "guest"}`);
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Rate limit exceeded",
    };
  }

  const parsed = searchInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid image upload",
    };
  }

  try {
    const detectedTone = await detectImageTone(
      parsed.data.imageBase64,
      parsed.data.imageMimeType,
    );

    const hint = parsed.data.categoryHint?.trim() || null;

    const products = await prisma.product.findMany({
      where: {
        status: "ACTIVE",
        approvalStatus: "APPROVED",
        seller: { verificationStatus: "APPROVED" },
        ...(parsed.data.maxPrice
          ? { basePrice: { lte: parsed.data.maxPrice } }
          : {}),
      },
      include: {
        category: { select: { name: true, slug: true } },
        images: {
          where: { kind: { not: "VIDEO" } },
          orderBy: { sortOrder: "asc" },
          take: 1,
        },
        variants: {
          where: { isActive: true },
          select: { stock: true, reservedStock: true, price: true },
        },
      },
      take: 150,
      orderBy: { createdAt: "desc" },
    });

    const toneWord = detectedTone.toLowerCase().split(" ")[0];
    const hintWord = hint?.toLowerCase() ?? "";

    const scored = products
      .map((p) => {
        const avail = p.variants.reduce(
          (sum, v) => sum + Math.max(0, v.stock - v.reservedStock),
          0,
        );
        if (avail <= 0) return null;

        const attrs =
          p.attributes && typeof p.attributes === "object"
            ? (p.attributes as Record<string, unknown>)
            : {};
        const metalLabel =
          (typeof attrs.metal === "string" && attrs.metal) ||
          (typeof attrs.finish === "string" && attrs.finish) ||
          "Stainless Steel";

        const hay = `${p.name} ${p.shortDescription ?? ""} ${p.category.name} ${metalLabel} ${JSON.stringify(attrs)}`.toLowerCase();
        let score = 5;
        const reasons: string[] = [];

        if (hay.includes(toneWord)) {
          score += 30;
          reasons.push(`${detectedTone} tone`);
        }
        if (hintWord && hay.includes(hintWord)) {
          score += 40;
          reasons.push(`${hint} silhouette`);
        }

        return {
          score,
          item: {
            id: p.id,
            slug: p.slug,
            name: p.name,
            brand: p.brand,
            categoryName: p.category.name,
            price: Number(p.basePrice),
            compareAtPrice: p.compareAtPrice ? Number(p.compareAtPrice) : null,
            image: p.images[0]?.url || p.thumbnail || null,
            metalLabel,
            similarityReason:
              reasons.length > 0
                ? `Visually similar (${reasons.join(" · ")})`
                : `Visually inspired in ${p.category.name}`,
            inStock: avail > 0,
          } satisfies VisualSearchMatch,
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
            eventName: "VISUAL_SEARCH_USED",
            path: "/visual-search",
            metadata: {
              detectedTone,
              categoryHint: hint,
              matchCount: scored.length,
            },
          },
        }),
      null,
    );

    return {
      success: true,
      data: {
        detectedTone,
        detectedCategoryHint: hint,
        matches: scored,
      },
    };
  } catch (error) {
    console.error("runVisualProductSearch error:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Visual search failed. Please try another photo.",
    };
  }
}
