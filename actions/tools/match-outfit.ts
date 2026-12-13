"use server";

import prisma from "@/lib/prisma";
import { buildProductWhere } from "@/lib/products/product-query";
import { catalogueFinishWhere, jewelleryStyleTerms } from "@/lib/products/catalogue-preferences";
import { outfitSchema, suggestOutfitFinish } from "@/lib/tools/outfit-matcher";
import { merchantVariantUrl } from "@/lib/merchant/variant-url";
import { getRequestIp, rateLimit } from "@/lib/security/rate-limit";

type OutfitMatch = {
  finish: string;
  products: Array<{ name: string; url: string; price: number }>;
};

export async function matchOutfit(input: unknown): Promise<OutfitMatch | { error: string }> {
  const parsed = outfitSchema.safeParse(input);
  if (!parsed.success) return { error: "Choose each outfit preference before searching." };
  if (!rateLimit(`match-outfit:${await getRequestIp()}`, 25, 60_000).ok) {
    return { error: "Please wait before requesting more recommendations." };
  }
  const answers = parsed.data;
  const finish = suggestOutfitFinish(answers);
  const variantWhere = {
    isActive: true, stock: { gt: prisma.productVariant.fields.reservedStock }, price: { lte: Number(answers.budget) },
  };
  const items = answers.outfit === "Lehenga" || answers.outfit === "Saree"
    ? "earrings,necklaces,bangles" : "earrings,pendants,bracelets,necklaces";
  const products = await prisma.product.findMany({
    where: { AND: [
      buildProductWhere({ item: items, occasion: answers.occasion === "Daily" ? undefined : answers.occasion.toLowerCase() }),
      catalogueFinishWhere(finish),
      { variants: { some: variantWhere } },
    ] },
    select: {
      slug: true, name: true, shortDescription: true,
      variants: { where: variantWhere, orderBy: [{ price: "asc" }, { sku: "asc" }], take: 1, select: { sku: true, price: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: 30,
  });

  const pattern = jewelleryStyleTerms[answers.style];
  const rank = (product: (typeof products)[number]) => Number(pattern.test(`${product.name} ${product.shortDescription ?? ""}`));
  return {
    finish,
    products: products.sort((a, b) => rank(b) - rank(a)).flatMap((product) => {
      const variant = product.variants[0];
      return variant ? [{ name: product.name, url: merchantVariantUrl(product.slug, variant.sku), price: Number(variant.price) }] : [];
    }).slice(0, 8),
  };
}
