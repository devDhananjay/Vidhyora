import { z } from "zod";
import { bundleDiscountPaise } from "./line-pricing";

export const comboTypes = ["earrings", "rings", "necklaces", "bracelets", "pendants"] as const;
type ComboType = (typeof comboTypes)[number];

const aliases: Record<string, ComboType> = {
  earring: "earrings", studs: "earrings", hoops: "earrings", drops: "earrings",
  jhumkas: "earrings", ring: "rings", necklace: "necklaces",
  chains: "necklaces", choker: "necklaces", bracelet: "bracelets", pendant: "pendants",
};

export const comboCategorySlugs = [...comboTypes, ...Object.keys(aliases)];

export function comboTypeOf(category: { slug: string; parent?: { slug: string } | null }) {
  for (const slug of [category.slug, category.parent?.slug]) {
    if (!slug) continue;
    if (Object.hasOwn(aliases, slug)) return aliases[slug];
    if (comboTypes.includes(slug as ComboType)) return slug as ComboType;
  }
  return null;
}

export const comboInputSchema = z.object({
  items: z.array(z.object({
    productId: z.string().min(1).max(80),
    variantId: z.string().min(1).max(80),
  })).min(2).max(5).refine(
    (items) => new Set(items.map((item) => item.productId)).size === items.length,
    "Choose different products for your combo.",
  ),
  giftPackaging: z.boolean(),
  quotedDiscountPercent: z.number().int().min(0).max(25),
  quotedSubtotalPaise: z.number().int().nonnegative().max(1_000_000_000_000_000),
});

export function previewCombo(prices: number[], discountPercent: number) {
  const subtotalPaise = prices.reduce((total, price) => total + Math.round(price * 100), 0);
  const discountPaise = prices.length >= 2 ? bundleDiscountPaise(subtotalPaise, discountPercent) : 0;
  return { subtotalPaise, discountPaise, totalPaise: subtotalPaise - discountPaise };
}
