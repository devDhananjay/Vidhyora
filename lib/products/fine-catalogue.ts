import { cache } from "react";
import prisma from "@/lib/prisma";
import { buildProductWhere } from "@/lib/products/product-query";
import type { VERIFIED_FINE_TYPES } from "@/lib/products/jewellery-qa";

export const hasReviewedFineProducts = cache(async (
  type: keyof typeof VERIFIED_FINE_TYPES,
  category?: string,
) => Boolean(await prisma.product.findFirst({
  where: buildProductWhere({ type, category }),
  select: { id: true },
})));
