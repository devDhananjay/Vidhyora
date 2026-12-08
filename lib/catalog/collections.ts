import type { ProductListParams } from "@/lib/products/product-query";

export type CollectionDefinition = {
  /** Short UI / H1 title */
  title: string;
  /** SERP title segment (template appends | VIDYORA) */
  metaTitle: string;
  /** Meta + intro description — keyword-rich, natural */
  description: string;
  /** Extra on-page SEO copy under the H1 */
  intro: string;
  keywords: string[];
  filters: ProductListParams;
};

/** Canonical landing collections used by storefront + sitemap. */
export const COLLECTION_MAP: Record<string, CollectionDefinition> = {
  "under-50k": {
    title: "Jewellery Under ₹50,000",
    metaTitle: "Buy Affordable Jewellery Online Under 50000",
    description:
      "Shop affordable anti tarnish stainless steel jewellery under ₹50,000 on VIDYORA — gold-finish rings, earrings, necklaces and bracelets with pan-India delivery.",
    intro:
      "Discover everyday anti tarnish jewellery under ₹50,000 — 316L stainless steel gold-finish pieces for daily wear and gifting without stretching your budget.",
    keywords: [
      "jewellery under 50000",
      "anti tarnish jewellery",
      "affordable stainless steel jewellery",
      "gold finish jewellery under 50k",
      "buy jewellery online India",
    ],
    filters: { maxPrice: "50000", collection: "Under 50K" },
  },
  wedding: {
    title: "Wedding Jewellery",
    metaTitle: "Wedding & Bridal Jewellery Online",
    description:
      "Shop bridal and wedding jewellery online at VIDYORA — gold and diamond sets, earrings and necklaces for shaadi, engagement and reception.",
    intro:
      "From subtle engagement favourites to statement bridal sets, explore wedding jewellery crafted for Indian celebrations — gold tone, diamond and festive looks in one place.",
    keywords: [
      "wedding jewellery",
      "bridal jewellery online",
      "shaadi jewellery",
      "engagement jewellery India",
    ],
    filters: { occasion: "wedding", collection: "Wedding Jewellery" },
  },
  diamond: {
    title: "Diamond Jewellery",
    metaTitle: "Buy Diamond Jewellery Online",
    description:
      "Shop diamond jewellery online at VIDYORA — diamond rings, earrings, pendants and necklaces with certified stones and elegant everyday designs.",
    intro:
      "Browse diamond jewellery for daily wear and occasions — solitaires, pave styles and modern cuts, listed with clear pricing so you can buy diamond jewellery online with confidence.",
    keywords: [
      "diamond jewellery online",
      "buy diamond rings",
      "diamond earrings India",
      "diamond pendant",
    ],
    filters: { type: "diamond", collection: "Diamond" },
  },
  gold: {
    title: "Gold Jewellery",
    metaTitle: "Buy Gold Jewellery Online",
    description:
      "Shop gold jewellery online at VIDYORA — gold earrings, chains, rings and festive pieces for everyday wear and celebrations across India.",
    intro:
      "Explore gold jewellery that balances tradition and modern design — lightweight daily wear and festive favourites with transparent pricing and trusted delivery.",
    keywords: [
      "gold jewellery online",
      "buy gold earrings",
      "gold rings India",
      "light weight gold jewellery",
    ],
    filters: { type: "gold", collection: "Gold" },
  },
  daily: {
    title: "Daily Wear Jewellery",
    metaTitle: "Daily Wear Jewellery Online",
    description:
      "Shop anti tarnish daily wear jewellery online at VIDYORA — lightweight 316L stainless steel earrings, rings and pendants for office and everyday elegance.",
    intro:
      "Comfortable, stackable and work-ready — anti tarnish daily wear jewellery in stainless steel, made to go from morning meetings to evening plans.",
    keywords: [
      "daily wear jewellery",
      "anti tarnish jewellery",
      "everyday stainless steel jewellery",
      "lightweight waterproof jewellery",
      "office wear earrings",
    ],
    filters: { occasion: "daily", collection: "Daily Wear" },
  },
  gifting: {
    title: "Jewellery Gifting",
    metaTitle: "Jewellery Gift Ideas Online",
    description:
      "Find jewellery gift ideas on VIDYORA — festive, birthday and anniversary gifts in gold-finish stainless steel, ready for pan-India delivery.",
    intro:
      "Whether it is a festival, anniversary or a just-because surprise, explore gift-ready fashion jewellery with elegant designs and price points that make choosing easy.",
    keywords: [
      "jewellery gift ideas",
      "gift jewellery online",
      "festive jewellery gifts",
      "anniversary jewellery gift",
    ],
    filters: { occasion: "festive", collection: "Gifting" },
  },
};

export const COLLECTION_SLUGS = Object.keys(COLLECTION_MAP);
