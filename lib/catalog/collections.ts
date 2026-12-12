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
  "under-299": {
    title: "Jewellery Under ₹299",
    metaTitle: "Buy Anti Tarnish Jewellery Under ₹299",
    description:
      "Shop everyday anti tarnish stainless steel jewellery under ₹299 on VIDYORA — minimalist studs, rings and delicate daily wear pieces.",
    intro:
      "Curated affordable picks under ₹299 — lightweight anti tarnish fashion jewellery ideal for college, everyday wear, and thoughtful small gifts.",
    keywords: [
      "jewellery under 299",
      "earrings under 299",
      "affordable anti tarnish jewellery",
    ],
    filters: { maxPrice: "299", collection: "Under ₹299" },
  },
  "under-499": {
    title: "Jewellery Under ₹499",
    metaTitle: "Buy Jewellery Online Under ₹499",
    description:
      "Shop 316L stainless steel gold-finish rings, earrings, pendants and bracelets under ₹499 on VIDYORA with pan-India delivery.",
    intro:
      "Everyday luxury under ₹499 — waterproof, anti tarnish gold-finish jewellery crafted for office, college and daily styling.",
    keywords: [
      "jewellery under 499",
      "gold finish earrings under 500",
      "anti tarnish rings under 499",
    ],
    filters: { maxPrice: "499", collection: "Under ₹499" },
  },
  "under-999": {
    title: "Jewellery Under ₹999",
    metaTitle: "Buy Premium Fashion Jewellery Under ₹999",
    description:
      "Explore VIDYORA jewellery under ₹999 — statement earrings, layered necklaces, gift-ready bracelets and anti tarnish classics.",
    intro:
      "Thoughtful gifts and everyday staples under ₹999 — sleek, tarnish-resistant finishes with transparent pricing across India.",
    keywords: [
      "jewellery under 999",
      "gift for wife under 1000",
      "anti tarnish necklaces under 999",
    ],
    filters: { maxPrice: "999", collection: "Under ₹999" },
  },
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
  "office-wear": {
    title: "Office Wear Jewellery",
    metaTitle: "Office Wear & Workwear Jewellery Online",
    description:
      "Shop sleek office wear jewellery at VIDYORA — anti tarnish studs, minimal hoops, delicate chains and stackable rings.",
    intro:
      "Polished, lightweight workwear jewellery designed for long workdays — subtle shine that pairs effortlessly with formals and ethnic wear.",
    keywords: [
      "office wear jewellery",
      "workwear earrings",
      "minimalist gold finish jewellery",
    ],
    filters: { occasion: "office", collection: "Office Wear" },
  },
  "college-wear": {
    title: "College Wear Jewellery",
    metaTitle: "Simple & Trendy College Wear Jewellery",
    description:
      "Shop simple, waterproof anti tarnish jewellery for college girls — trendy hoops, dainty pendants, bracelets and rings.",
    intro:
      "Trend-forward, pocket-friendly everyday designs built for campus life — sweat-resistant and easy to layer.",
    keywords: [
      "simple jewellery for college girls",
      "college wear earrings",
      "daily wear anti tarnish rings",
    ],
    filters: { occasion: "daily", maxPrice: "799", collection: "College Wear" },
  },
  "anti-tarnish": {
    title: "316L Anti-Tarnish Jewellery",
    metaTitle: "Anti Tarnish 316L Stainless Steel Jewellery",
    description:
      "Shop verified 316L stainless steel anti tarnish jewellery on VIDYORA — waterproof everyday necklaces, rings, earrings and bracelets.",
    intro:
      "Built for Indian weather — explore waterproof, hypoallergenic 316L stainless steel jewellery crafted to hold its gold-tone sheen.",
    keywords: [
      "anti tarnish jewellery India",
      "316L stainless steel jewellery",
      "waterproof gold finish jewellery",
    ],
    filters: { metal: "Stainless Steel", collection: "Anti-Tarnish" },
  },
  haldi: {
    title: "Haldi Function Jewellery",
    metaTitle: "Haldi Ceremony & Festive Jewellery Online",
    description:
      "Explore radiant jewellery for haldi ceremonies — floral-inspired drops, jhumkas, golden hoops and festive accents.",
    intro:
      "Bright, photo-ready pieces curated for haldi mornings — pair effortlessly with yellow sarees, lehengas and kurtis.",
    keywords: [
      "haldi function jewellery",
      "haldi earrings",
      "festive Indian jewellery",
    ],
    filters: { occasion: "festive", collection: "Haldi Edit" },
  },
  mehendi: {
    title: "Mehendi Function Jewellery",
    metaTitle: "Mehendi Ceremony Jewellery Online",
    description:
      "Shop statement earrings, rings and festive sets for mehendi celebrations on VIDYORA.",
    intro:
      "Playful, comfortable jewellery made for mehendi dances and sunlit celebrations.",
    keywords: [
      "mehendi jewellery",
      "mehendi earrings",
      "bridal celebration jewellery",
    ],
    filters: { occasion: "festive", collection: "Mehendi Edit" },
  },
  minimal: {
    title: "Minimal Everyday Jewellery",
    metaTitle: "Minimalist Everyday Jewellery Online",
    description:
      "Discover dainty chains, fine bands, small hoops and minimalist pendants for effortless everyday layering.",
    intro:
      "Clean silhouettes and delicate proportions — designed to wear solo or stack your way.",
    keywords: [
      "minimal jewellery",
      "dainty necklaces",
      "everyday gold finish studs",
    ],
    filters: { occasion: "daily", collection: "Minimal" },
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
