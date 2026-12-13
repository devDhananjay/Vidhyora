export type JewelleryToolDef = {
  slug: string;
  title: string;
  shortTitle: string;
  description: string;
  searchQuery: string;
};

export const JEWELLERY_TOOLS: JewelleryToolDef[] = [
  {
    slug: "ring-size-calculator",
    title: "Ring Size Calculator (Indian & International)",
    shortTitle: "Ring Size Calculator",
    description:
      "Convert finger circumference (mm) or inner ring diameter into Indian, US, and UK ring sizes with printable measurement instructions.",
    searchQuery: "rings",
  },
  {
    slug: "bangle-size-finder",
    title: "Bangle & Kada Size Finder",
    shortTitle: "Bangle Size Finder",
    description:
      "Calculate your exact Indian bangle size (2-2 to 2-12) from wrist or inner bangle diameter measurements.",
    searchQuery: "bangles",
  },
  {
    slug: "necklace-length-visualizer",
    title: "Necklace Length Visualizer (14\" to 30\")",
    shortTitle: "Necklace Length Guide",
    description:
      "Compare Choker, Princess, Matinee and Opera necklace drops on different necklines before you buy.",
    searchQuery: "necklaces",
  },
  {
    slug: "gold-price-calculator",
    title: "Gold & Jewellery Price Estimator",
    shortTitle: "Gold Price Calculator",
    description:
      "Calculate transparent estimated jewellery value using your entered 24K rate, purity (22K/18K/14K), weight, making charges and 3% GST.",
    searchQuery: "gold finish",
  },
  {
    slug: "wedding-budget-planner",
    title: "Wedding Jewellery Budget Planner",
    shortTitle: "Wedding Budget Planner",
    description:
      "Allocate your bridal & wedding jewellery budget across Haldi, Mehendi, Sangeet, Wedding and Reception events.",
    searchQuery: "wedding",
  },
  {
    slug: "birthstone-finder",
    title: "Birthstone & Gemstone Guide",
    shortTitle: "Birthstone Finder",
    description:
      "Discover traditional birthstones, hues and care profiles by birth month and explore matching Vidyora styles.",
    searchQuery: "stone",
  },
  {
    slug: "jewellery-care-assistant",
    title: "Jewellery Care & Cleaning Assistant",
    shortTitle: "Jewellery Care Guide",
    description:
      "Material-specific cleaning, tarnish prevention and storage tips for 316L stainless steel, gold-plated, silver, gold and pearl pieces.",
    searchQuery: "anti tarnish",
  },
  {
    slug: "outfit-jewellery-matcher",
    title: "Outfit Jewellery Colour & Occasion Matcher",
    shortTitle: "Outfit Jewellery Matcher",
    description:
      "Match finish tones and jewellery silhouettes to your saree, lehenga or western outfit colour and occasion.",
    searchQuery: "jhumka",
  },
  {
    slug: "face-shape-jewellery-finder",
    title: "Face Shape Jewellery Finder",
    shortTitle: "Face Shape Finder",
    description: "Choose your face shape and explore earrings that suit the look you want.",
    searchQuery: "earrings",
  },
  {
    slug: "jewellery-style-quiz",
    title: "Jewellery Style Quiz",
    shortTitle: "Jewellery Style Quiz",
    description: "Find your style profile and see available jewellery based on your taste, occasion and budget.",
    searchQuery: "jewellery",
  },
];

export const TOOL_MAP: Record<string, JewelleryToolDef> = Object.fromEntries(
  JEWELLERY_TOOLS.map((t) => [t.slug, t]),
);

const RING_SIZE_TABLE = [
  { indian: 8, us: "4.5", uk: "I", circumferenceMm: 48.0, diameterMm: 15.3 },
  { indian: 10, us: "5.25", uk: "K", circumferenceMm: 50.0, diameterMm: 15.9 },
  { indian: 12, us: "6", uk: "L 1/2", circumferenceMm: 51.9, diameterMm: 16.5 },
  { indian: 14, us: "7", uk: "N 1/2", circumferenceMm: 54.4, diameterMm: 17.3 },
  { indian: 16, us: "7.75", uk: "P", circumferenceMm: 56.3, diameterMm: 17.9 },
  { indian: 18, us: "8.5", uk: "Q 1/2", circumferenceMm: 58.3, diameterMm: 18.5 },
  { indian: 20, us: "9.25", uk: "S", circumferenceMm: 60.2, diameterMm: 19.1 },
  { indian: 22, us: "10", uk: "T 1/2", circumferenceMm: 62.1, diameterMm: 19.8 },
  { indian: 24, us: "10.75", uk: "V", circumferenceMm: 64.0, diameterMm: 20.4 },
  { indian: 26, us: "11.5", uk: "W 1/2", circumferenceMm: 66.0, diameterMm: 21.0 },
];

export function calculateRingSize(input: {
  mode: "circumference" | "diameter";
  mm: number;
}) {
  const clamped = Math.max(40, Math.min(80, input.mode === "diameter" ? input.mm * Math.PI : input.mm));
  let best = RING_SIZE_TABLE[0];
  let bestDiff = Infinity;
  for (const row of RING_SIZE_TABLE) {
    const diff = Math.abs(row.circumferenceMm - clamped);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = row;
    }
  }
  return best;
}

const BANGLE_SIZE_TABLE = [
  { indian: "2-2", diameterMm: 54.0, circumferenceCm: 17.0, label: "Extra Small" },
  { indian: "2-4", diameterMm: 57.2, circumferenceCm: 18.0, label: "Small" },
  { indian: "2-6", diameterMm: 60.3, circumferenceCm: 19.0, label: "Medium (Most Common)" },
  { indian: "2-8", diameterMm: 63.5, circumferenceCm: 20.0, label: "Large" },
  { indian: "2-10", diameterMm: 66.7, circumferenceCm: 21.0, label: "Extra Large" },
  { indian: "2-12", diameterMm: 69.9, circumferenceCm: 22.0, label: "Plus" },
];

export function calculateBangleSize(input: {
  mode: "diameter_mm" | "hand_cm";
  value: number;
}) {
  let best = BANGLE_SIZE_TABLE[0];
  let bestDiff = Infinity;
  for (const row of BANGLE_SIZE_TABLE) {
    const target = input.mode === "diameter_mm" ? row.diameterMm : row.circumferenceCm;
    const diff = Math.abs(target - input.value);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = row;
    }
  }
  return best;
}

const PURITY_FACTORS: Record<"24K" | "22K" | "18K" | "14K", number> = {
  "24K": 1,
  "22K": 22 / 24,
  "18K": 18 / 24,
  "14K": 14 / 24,
};

export function calculateGoldEstimate(input: {
  weightGrams: number;
  purity: "24K" | "22K" | "18K" | "14K";
  ratePerGram24k: number;
  makingChargePercent: number;
  gstPercent?: number;
}) {
  const weight = Math.max(0, input.weightGrams);
  const rate24 = Math.max(0, input.ratePerGram24k);
  const factor = PURITY_FACTORS[input.purity];
  const goldValue = Math.round(weight * rate24 * factor);
  const makingCharges = Math.round((goldValue * Math.max(0, input.makingChargePercent)) / 100);
  const subtotal = goldValue + makingCharges;
  const gst = Math.round((subtotal * (input.gstPercent ?? 3)) / 100);
  const total = subtotal + gst;
  return { goldValue, makingCharges, subtotal, gst, total };
}

export const BIRTHSTONES = [
  { month: "January", stone: "Garnet", color: "Deep Crimson", meaning: "Warmth, grounding & vitality" },
  { month: "February", stone: "Amethyst", color: "Royal Violet", meaning: "Clarity & calm elegance" },
  { month: "March", stone: "Aquamarine", color: "Ocean Blue", meaning: "Serenity & fresh beginnings" },
  { month: "April", stone: "Diamond / Clear Crystal", color: "Brilliance White", meaning: "Timeless clarity & light" },
  { month: "May", stone: "Emerald", color: "Lush Green", meaning: "Renewal, grace & prosperity" },
  { month: "June", stone: "Pearl / Moonstone", color: "Luminous Ivory", meaning: "Poise & effortless heritage" },
  { month: "July", stone: "Ruby", color: "Pigeon-Blood Red", meaning: "Celebration, strength & devotion" },
  { month: "August", stone: "Peridot", color: "Olive Lime", meaning: "Joy & sunlit vibrancy" },
  { month: "September", stone: "Sapphire", color: "Velvet Blue", meaning: "Wisdom & poised distinction" },
  { month: "October", stone: "Opal / Rose Tourmaline", color: "Blush Iridescent", meaning: "Creativity & tenderness" },
  { month: "November", stone: "Citrine / Topaz", color: "Golden Honey", meaning: "Radiance & abundance" },
  { month: "December", stone: "Turquoise / Tanzanite", color: "Teal Azure", meaning: "Luck & festive spirit" },
];

export const MATERIAL_CARE_GUIDES: Record<
  string,
  {
    title: string;
    cleaning: string[];
    storage: string[];
    avoid: string[];
  }
> = {
  "316l": {
    title: "316L Anti-Tarnish Stainless Steel",
    cleaning: [
      "Wipe gently after wear with a dry soft microfibre cloth.",
      "Rinse occasionally in lukewarm mild soapy water and pat completely dry.",
    ],
    storage: [
      "Store in an individual zip pouch or lined tray slot to prevent surface scratches.",
    ],
    avoid: [
      "Direct perfume spray or harsh acetone removers directly on gold-PVD finishes.",
    ],
  },
  "gold-plated": {
    title: "Gold-Plated Brass & Alloy Fashion Jewellery",
    cleaning: [
      "Buff lightly with an untreated soft cotton cloth only — never soak or scrub.",
    ],
    storage: [
      "Keep in airtight zip pouches away from bathroom humidity and sunlight.",
    ],
    avoid: [
      "Water, sweat workouts, perfumes, hairspray and chemical cleaners.",
    ],
  },
  silver: {
    title: "Sterling Silver (925)",
    cleaning: [
      "Use a dedicated silver polishing cloth for gentle lustre restoration.",
      "For detailed oxidised textures, use a soft dry brush without stripping recessed patina.",
    ],
    storage: [
      "Store with an anti-tarnish strip inside a sealed pouch.",
    ],
    avoid: [
      "Chlorine pools, hot springs and rubber bands.",
    ],
  },
  gold: {
    title: "Fine Gold (18K / 22K)",
    cleaning: [
      "Soak briefly in lukewarm water with 2 drops of mild dish soap; brush gently with an ultra-soft bristle brush.",
      "Rinse in clean water and dry flat on a lint-free towel.",
    ],
    storage: [
      "Keep heavy chains and bangles separated in fabric-lined boxes to prevent tangling or dents.",
    ],
    avoid: [
      "Abrasive toothpaste or bleach-based cleaners.",
    ],
  },
  kundan: {
    title: "Kundan, Polki & Pearl Jewellery",
    cleaning: [
      "Gently wipe pearls and stones with a slightly dampened soft cloth; air-dry completely before storing.",
    ],
    storage: [
      "Store flat in cushioned velvet trays — never hang heavy necklaces.",
    ],
    avoid: [
      "Ultrasonic cleaners, perfumes, soaking in water or squeezing foil-backed kundan settings.",
    ],
  },
};
