import { cache } from "react";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { seasonalSchema } from "@/lib/catalog/seasonal";

export const availableSeasonalProducts = {
  status: "ACTIVE", approvalStatus: "APPROVED", seller: { verificationStatus: "APPROVED" },
  variants: { some: { isActive: true, stock: { gt: prisma.productVariant.fields.reservedStock } } },
} as const;

export const getSeasonalCollections = cache(async () => {
  const now = new Date();
  const rows = await safeSchemaQuery(() => prisma.scheduledCampaign.findMany({
    where: { isActive: true, startsAt: { lte: now }, seasonalCollection: { path: ["slug"], string_contains: "" } },
    orderBy: [{ startsAt: "desc" }, { id: "desc" }],
    select: { seasonalCollection: true, endsAt: true, couponCode: true },
  }), []);
  const bySlug = new Map<string, {
    data: ReturnType<typeof seasonalSchema.parse>; couponCode: string | null; live: boolean;
  }>();
  for (const row of rows) {
    const parsed = seasonalSchema.safeParse(row.seasonalCollection);
    if (!parsed.success || bySlug.has(parsed.data.slug)) continue;
    bySlug.set(parsed.data.slug, { data: parsed.data, couponCode: row.couponCode, live: row.endsAt > now });
  }
  const slugs = [...new Set([...bySlug.values()].flatMap(({ data }) => data.productSlugs))];
  if (!slugs.length) return [];
  const products = await prisma.product.findMany({
    where: { ...availableSeasonalProducts, slug: { in: slugs } },
    select: { slug: true, name: true, thumbnail: true, variants: {
      where: availableSeasonalProducts.variants.some,
      orderBy: [{ price: "asc" }, { sku: "asc" }], take: 1,
      select: { sku: true, price: true },
    } },
  });
  const byProduct = new Map(products.map((product) => [product.slug, product]));
  return [...bySlug.values()].flatMap((entry) => {
    const assortment = entry.data.productSlugs.flatMap((slug) => {
      const product = byProduct.get(slug);
      return product?.variants.length ? [product] : [];
    });
    return assortment.length >= 2 ? [{ ...entry, products: assortment }] : [];
  });
});
