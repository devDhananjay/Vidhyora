"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { isPlatformAdmin } from "@/lib/roles";
import type { ActionResult } from "@/lib/utils";

export type LookPiece = {
  productId: string;
  variantId: string;
  slug: string;
  name: string;
  categoryName: string;
  price: number;
  image: string | null;
  availableStock: number;
};

export type ShopLookView = {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  occasion: string;
  bundleDiscountPercent: number;
  pieces: LookPiece[];
  isDynamic: boolean;
};

export async function getShoppableLooks(): Promise<{
  looks: ShopLookView[];
  swapPool: LookPiece[];
}> {
  const products = await prisma.product.findMany({
    where: {
      status: "ACTIVE",
      approvalStatus: "APPROVED",
      seller: { verificationStatus: "APPROVED" },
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
        orderBy: { price: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });

  const pieceByProductId = new Map<string, LookPiece>();
  const allPieces: LookPiece[] = [];

  for (const product of products) {
    const v = product.variants.find((vr) => vr.stock - vr.reservedStock > 0);
    if (!v) continue;
    const piece: LookPiece = {
      productId: product.id,
      variantId: v.id,
      slug: product.slug,
      name: product.name,
      categoryName: product.category.name,
      price: Number(v.price),
      image: product.images[0]?.url || product.thumbnail || null,
      availableStock: v.stock - v.reservedStock,
    };
    pieceByProductId.set(product.id, piece);
    allPieces.push(piece);
  }

  const dbLooks = await safeSchemaQuery(
    () =>
      prisma.curatedLook.findMany({
        where: { isActive: true },
        orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }],
        take: 16,
      }),
    [],
  );

  const curatedViews: ShopLookView[] = [];
  for (const row of dbLooks) {
    const ids = Array.isArray(row.productIds)
      ? row.productIds.filter((id): id is string => typeof id === "string")
      : [];
    const pieces = ids
      .map((id) => pieceByProductId.get(id))
      .filter((p): p is LookPiece => Boolean(p));
    if (pieces.length < 2) continue;
    const eligibleForOffer = pieces.length === ids.length && new Set(ids).size === ids.length &&
      (!row.sellerId || ids.every((id) => products.some((product) => product.id === id && product.sellerId === row.sellerId)));

    curatedViews.push({
      id: row.id,
      slug: row.slug,
      title: row.title,
      subtitle: row.subtitle || "Curated jewellery set from active Vidyora sellers",
      occasion: row.occasion || "Curated",
      bundleDiscountPercent: eligibleForOffer ? Math.min(25, Number(row.bundleDiscountPercent)) : 0,
      pieces,
      isDynamic: false,
    });
  }

  if (curatedViews.length > 0) {
    return { looks: curatedViews, swapPool: allPieces.slice(0, 30) };
  }

  // Generate dynamic curated looks cleanly from live inventory when no admin looks exist yet
  const pickByTerms = (terms: string[], limit = 3): LookPiece[] => {
    const matched = allPieces.filter((p) =>
      terms.some((t) =>
        `${p.name} ${p.categoryName}`.toLowerCase().includes(t),
      ),
    );
    const chosen: LookPiece[] = [];
    const seenCat = new Set<string>();
    for (const item of matched) {
      if (chosen.length >= limit) break;
      if (seenCat.has(item.categoryName) && matched.length > limit) continue;
      chosen.push(item);
      seenCat.add(item.categoryName);
    }
    return chosen;
  };

  const templates: Array<{
    slug: string;
    title: string;
    subtitle: string;
    occasion: string;
    terms: string[];
  }> = [
    {
      slug: "minimal-office-edit",
      title: "Minimal Workwear Edit",
      subtitle: "Lightweight everyday necklace, studs & ring combo for 9-to-6 polish.",
      occasion: "Office Wear",
      terms: ["stud", "pendant", "chain", "ring", "minimal", "earring"],
    },
    {
      slug: "festive-golden-glow",
      title: "Festive Golden Glow Trio",
      subtitle: "Statement ethnic earrings paired with luminous necklaces & bangles.",
      occasion: "Festive & Wedding",
      terms: ["jhumka", "necklace", "bangle", "kundan", "choker", "gold"],
    },
    {
      slug: "evening-party-stack",
      title: "Evening Stack & Shine",
      subtitle: "Layered wristwear, statement rings and drop earrings built for night outs.",
      occasion: "Party Wear",
      terms: ["bracelet", "ring", "hoop", "drop", "pendant", "rose"],
    },
  ];

  const dynamicLooks: ShopLookView[] = [];
  for (const tpl of templates) {
    const picked = pickByTerms(tpl.terms, 3);
    const fallbackPieces =
      picked.length >= 2 ? picked : allPieces.slice(0, 3);
    if (fallbackPieces.length >= 2) {
      dynamicLooks.push({
        id: tpl.slug,
        slug: tpl.slug,
        title: tpl.title,
        subtitle: tpl.subtitle,
        occasion: tpl.occasion,
        bundleDiscountPercent: 0,
        pieces: fallbackPieces,
        isDynamic: true,
      });
    }
  }

  return { looks: dynamicLooks, swapPool: allPieces.slice(0, 30) };
}

const createLookSchema = z.object({
  title: z.string().trim().min(3).max(80),
  subtitle: z.string().trim().max(200).optional(),
  occasion: z.string().trim().max(40).optional(),
  productIds: z.array(z.string().min(1)).min(2).max(6),
  bundleDiscountPercent: z.number().min(0).max(25).default(0),
});

export async function createCuratedLook(
  rawInput: z.infer<typeof createLookSchema>,
): Promise<ActionResult<{ id: string; slug: string }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }

  const canCreate =
    session.user.role === "SELLER" || isPlatformAdmin(session.user.role);
  if (!canCreate) {
    return { success: false, error: "Seller or Admin access required" };
  }

  const parsed = createLookSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid look configuration",
    };
  }

  const baseSlug = parsed.data.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const slug = `${baseSlug || "vidyora-look"}-${Date.now().toString(36)}`;

  try {
    const created = await prisma.curatedLook.create({
      data: {
        slug,
        title: parsed.data.title,
        subtitle: parsed.data.subtitle || null,
        occasion: parsed.data.occasion || "Curated",
        productIds: parsed.data.productIds,
        bundleDiscountPercent: parsed.data.bundleDiscountPercent,
        sellerId: session.user.role === "SELLER" ? session.user.id : null,
        isActive: true,
        isFeatured: isPlatformAdmin(session.user.role),
      },
      select: { id: true, slug: true },
    });

    revalidatePath("/looks");
    return { success: true, data: created };
  } catch (error) {
    console.error("createCuratedLook error:", error);
    return { success: false, error: "Could not save curated look" };
  }
}
