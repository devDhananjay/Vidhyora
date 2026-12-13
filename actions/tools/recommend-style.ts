"use server";

import type { Prisma } from "@prisma/client";
import { merchantVariantUrl } from "@/lib/merchant/variant-url";
import prisma from "@/lib/prisma";
import { buildProductWhere } from "@/lib/products/product-query";
import { getRequestIp, rateLimit } from "@/lib/security/rate-limit";
import { describeQuizStyle, styleQuizSchema } from "@/lib/tools/style-quiz";

type Recommendation = {
  profile: ReturnType<typeof describeQuizStyle>;
  products: Array<{ name: string; price: number; url: string }>;
};

export async function recommendStyle(input: unknown): Promise<
  { error: string; profile?: never; products?: never } | (Recommendation & { error?: never })
> {
  const parsed = styleQuizSchema.safeParse(input);
  if (!parsed.success) return { error: "Choose an answer for each question." } as const;
  if (!rateLimit(`style-quiz:${await getRequestIp()}`, 25, 60_000).ok) {
    return { error: "Please wait a moment before trying again." } as const;
  }

  const answers = parsed.data;
  const stockFilter = {
    isActive: true,
    stock: { gt: prisma.productVariant.fields.reservedStock },
    price: { lte: Number(answers.budget) },
  } satisfies Prisma.ProductVariantWhereInput;
  const colourFilter: Prisma.ProductWhereInput = answers.colour === "Any" ? {} : {
    OR: [
      ...["materialColour", "colour", "color"].map((key) => ({
        attributes: { path: [key], equals: answers.colour },
      })),
      { description: { contains: `${answers.colour} tone`, mode: "insensitive" } },
      { name: { contains: `${answers.colour} finish`, mode: "insensitive" } },
    ],
  };
  const materialFilter: Prisma.ProductWhereInput = answers.material === "Any" ? {} : {
    OR: ["metal", "material", "baseMetal"].flatMap((key) => {
      const materials = answers.material === "Sterling Silver"
        ? ["Sterling Silver", "925 Sterling Silver"]
        : ["Stainless Steel", "316L Stainless Steel", "304 Stainless Steel"];
      return materials.map((material) => ({ attributes: { path: [key], equals: material } }));
    }),
  };

  const catalogueFilter = buildProductWhere({
    item: answers.jewelleryType,
    ...(answers.occasion !== "Daily" ? { occasion: answers.occasion.toLowerCase() } : {}),
  });
  const candidates = await prisma.product.findMany({
    where: { AND: [catalogueFilter, colourFilter, materialFilter, { variants: { some: stockFilter } }] },
    select: {
      slug: true, name: true, shortDescription: true,
      variants: {
        where: stockFilter, orderBy: [{ price: "asc" }, { sku: "asc" }],
        select: { sku: true, price: true }, take: 1,
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: 30,
  });

  const styleTerms = {
    Minimal: /minimal|dainty|small|sleek/i,
    Classic: /classic|timeless|pearl|simple/i,
    Statement: /statement|bold|chunky|oversize/i,
  }[answers.style];
  const matchesStyle = (item: (typeof candidates)[number]) =>
    Number(styleTerms.test(`${item.name} ${item.shortDescription ?? ""}`));

  const products = candidates.sort((a, b) => matchesStyle(b) - matchesStyle(a)).flatMap((product) => {
    const variant = product.variants[0];
    return variant ? [{
      name: product.name, url: merchantVariantUrl(product.slug, variant.sku), price: Number(variant.price),
    }] : [];
  }).slice(0, 6);
  return { profile: describeQuizStyle(answers), products };
}
