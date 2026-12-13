import { buildProductWhere } from "@/lib/products/product-query";
import prisma from "@/lib/prisma";
import { getSiteUrl } from "@/lib/site-url";
import { makeMerchantItems } from "./feed";

export function merchantFeedEnabled() {
  return process.env.GOOGLE_MERCHANT_FEED_ENABLED === "true" && process.env.SITE_INDEXING !== "disabled";
}

export async function* merchantCatalogue() {
  let cursor: string | undefined;
  const origin = getSiteUrl();
  while (true) {
    const batch = await prisma.product.findMany({
      where: { ...buildProductWhere({}), category: { isActive: true } },
      orderBy: { id: "asc" },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: 100,
      select: {
        id: true, slug: true, name: true, description: true, brand: true,
        thumbnail: true, compareAtPrice: true, attributes: true,
        category: { select: { name: true } },
        images: {
          orderBy: { sortOrder: "asc" },
          select: { url: true, kind: true, variantId: true },
        },
        variants: {
          where: { isActive: true },
          select: { id: true, sku: true, price: true, compareAtPrice: true, stock: true, reservedStock: true, attributes: true },
          orderBy: { id: "asc" },
        },
      },
    });
    if (!batch.length) return;
    for (const product of batch) {
      const result = makeMerchantItems({
        ...product, compareAtPrice: Number(product.compareAtPrice) || null,
        variants: product.variants.map((variant) => ({
          ...variant, price: Number(variant.price), compareAtPrice: Number(variant.compareAtPrice) || null,
        })),
      }, origin);
      yield { product: { id: product.id, name: product.name }, ...result };
    }
    if (batch.length < 100) return;
    cursor = batch.at(-1)?.id;
  }
}
