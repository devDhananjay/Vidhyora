import type { Prisma } from "@prisma/client";
import { fineTypeWhere, isVerifiedFineType } from "@/lib/products/jewellery-qa";
import { parseNaturalLanguageQuery } from "@/lib/search/nl-parser";

export type ProductListParams = {
  q?: string;
  category?: string;
  brand?: string;
  minPrice?: string;
  maxPrice?: string;
  price?: string;
  sort?: string;
  page?: string;
  metal?: string;
  karat?: string;
  gender?: string;
  type?: string;
  occasion?: string;
  item?: string;
  stone?: string;
  collection?: string;
  size?: string;
  inStock?: string;
  discount?: string;
  seller?: string;
};

export function splitCsv(value?: string | null): string[] {
  return value
    ? value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
}

export function toggleCsv(current: string, value: string): string {
  const items = splitCsv(current);
  return items.includes(value)
    ? items.filter((item) => item !== value).join(",")
    : [...items, value].join(",");
}

const GENDER_TERMS: Record<string, string[]> = {
  women: ["women", "woman", "ladies", "lady", "female", "bridal"],
  men: ["gents", "for men", "men's", " mens"],
};

const KARAT_TERMS: Record<string, string[]> = {
  "18": ["18K", "18KT", "18 KT"],
  "22": ["22K", "22KT", "22 KT"],
};

const SIZE_TERMS: Record<string, string[]> = {
  "16": ["16", "16 inch", '16"', "16in"],
  "18": ["18", "18 inch", '18"', "18in"],
  "20": ["20", "20 inch", '20"', "20in"],
  "Free Size": ["free size", "freesize", "one size", "onesize", "adjustable"],
};

const METAL_TERMS: Record<string, string[]> = {
  Gold: ["yellow gold"],
  "White Gold": ["white gold"],
  "Rose Gold": ["rose gold"],
  "Stainless Steel": [
    "stainless steel",
    "steel",
    "316l",
    "304l",
    "anti tarnish",
    "anti-tarnish",
    "antitarnish",
    "anti tunish",
    "anti tunished",
    "anti tarnished",
    "non tarnish",
    "waterproof jewellery",
    "waterproof jewelry",
    "fashion jewellery",
  ],
};

const OCCASION_TERMS: Record<string, string[]> = {
  daily: ["daily", "everyday", "casual"],
  wedding: ["wedding", "bridal", "engagement"],
  festive: ["festive", "festival", "celebration", "auspicious"],
  party: ["party", "evening", "cocktail", "celebration"],
  office: ["office", "work", "formal"],
  modern: ["modern", "contemporary"],
  casual: ["casual", "everyday", "daily"],
  traditional: ["traditional", "bridal", "ethnic", "kundan", "antique"],
};

const ITEM_FILTERS: Record<string, { terms: string[]; exclude?: string[] }> = {
  earrings: { terms: ["earring", "jhumka"] },
  drops: { terms: ["drop", "dangler"] },
  hoops: { terms: ["hoop", "huggie"] },
  jhumkas: { terms: ["jhumka"] },
  studs: { terms: ["stud"] },
  // "ring" is a substring of string/sterling — always exclude those in text fallback
  rings: {
    terms: ["ring"],
    exclude: [
      "earring",
      "string",
      "sterling",
      "necklace",
      "bracelet",
      "bangle",
      "pendant",
      "chain",
      "choker",
      "anklet",
      "jhumka",
      "mangalsutra",
      "nosepin",
    ],
  },
  pendants: {
    terms: ["pendant"],
    // Keep pendant sets / pendant necklaces in Pendants; pure long harams stay in Necklaces.
    exclude: ["earring", "jhumka", "bracelet", "bangle", "ring set"],
  },
  necklaces: {
    terms: ["necklace", "choker", "haram"],
    exclude: ["earring", "jhumka", "bracelet", "bangle"],
  },
  chains: {
    terms: ["chain"],
    // Avoid "pendant … with chain" / charm necklaces landing in Chains.
    exclude: ["pendant", "bracelet", "bangle", "earring", "anklet", "necklace"],
  },
  bangles: { terms: ["bangle"] },
  bracelets: { terms: ["bracelet"] },
  mangalsutra: { terms: ["mangalsutra", "mangal"] },
  nosepin: { terms: ["nose pin", "nosepin"] },
  kadas: { terms: ["kada"] },
  sets: { terms: ["set"] },
  choker: { terms: ["choker"] },
  anklets: { terms: ["anklet"] },
  tikka: { terms: ["tikka"] },
  coins: { terms: ["coin"] },
  gemstone: {
    terms: [
      "emerald",
      "ruby",
      "sapphire",
      "amethyst",
      "pearl",
      "coral",
      "turquoise",
      "gemstone",
    ],
  },
  emerald: { terms: ["emerald"] },
  ruby: { terms: ["ruby"] },
};

/** Real Category.slug values for each item filter (preferred over name matching). */
const ITEM_CATEGORY_SLUGS: Record<string, string[]> = {
  earrings: ["earrings", "studs", "drops", "hoops", "jhumkas"],
  drops: ["drops"],
  hoops: ["hoops"],
  jhumkas: ["jhumkas"],
  studs: ["studs"],
  rings: ["rings"],
  // Keep pendants out of necklaces so homepage tiles and PLP filters stay aligned.
  pendants: ["pendants"],
  necklaces: ["necklaces", "choker"],
  chains: ["chains"],
  bangles: ["bangles"],
  bracelets: ["bracelets"],
  mangalsutra: ["mangalsutra"],
  nosepin: ["nosepin"],
  kadas: ["kadas"],
  sets: ["sets"],
  choker: ["choker"],
  anklets: ["anklets"],
  tikka: ["tikka"],
  coins: ["coins"],
};

const ITEM_LABELS: Record<string, string> = {
  earrings: "Earrings",
  drops: "Drop Earrings",
  hoops: "Hoop Earrings",
  jhumkas: "Jhumkas",
  studs: "Stud Earrings",
  rings: "Finger Rings",
  pendants: "Pendants",
  necklaces: "Necklaces",
  chains: "Chains",
  bangles: "Bangles",
  bracelets: "Bracelets",
  mangalsutra: "Mangalsutra",
  nosepin: "Nose Pins",
  kadas: "Kadas",
  sets: "Jewellery Sets",
  choker: "Chokers",
  anklets: "Anklets",
  tikka: "Accessories",
  coins: "Gold Coins",
  gemstone: "Gemstone",
  emerald: "Emerald",
  ruby: "Ruby",
};

function nameMatch(terms: string[]): Prisma.ProductWhereInput {
  return {
    OR: terms.flatMap((term) => [
      { name: { contains: term, mode: "insensitive" as const } },
      { slug: { contains: term, mode: "insensitive" as const } },
      { shortDescription: { contains: term, mode: "insensitive" as const } },
    ]),
  };
}

function itemTextFilter(key: string): Prisma.ProductWhereInput {
  const config = ITEM_FILTERS[key];
  if (!config) return nameMatch([key]);
  const matched = nameMatch(config.terms);
  if (!config.exclude?.length) return matched;
  return { AND: [matched, { NOT: nameMatch(config.exclude) }] };
}

function itemClause(key: string): Prisma.ProductWhereInput {
  const categorySlugs = ITEM_CATEGORY_SLUGS[key] ?? [key];
  const byCategory: Prisma.ProductWhereInput = {
    category: { slug: { in: categorySlugs } },
  };
  const textFilter = itemTextFilter(key);

  // Match by real category OR by name/slug anywhere.
  // Many live products sit on metal/catch-all categories (gold/diamond/jewelry)
  // while the homepage tiles match by product name — PLP must use the same rule
  // or users see a Pendant photo that disappears after click.
  return {
    OR: [byCategory, textFilter],
  };
}

/** Same item rules as PLP filters — use for homepage tiles / nav previews. */
export function productMatchesItemFilter(
  product: {
    name: string;
    slug: string;
    shortDescription?: string | null;
    categorySlug?: string | null;
  },
  itemKey: string,
): boolean {
  const slugs = ITEM_CATEGORY_SLUGS[itemKey] ?? [itemKey];
  if (product.categorySlug && slugs.includes(product.categorySlug)) {
    return true;
  }

  const config = ITEM_FILTERS[itemKey];
  const haystack = [
    product.name,
    product.slug,
    product.shortDescription ?? "",
  ]
    .join(" ")
    .toLowerCase();

  const terms = config?.terms ?? [itemKey];
  const hit = terms.some((term) => haystack.includes(term.toLowerCase()));
  if (!hit) return false;
  if (!config?.exclude?.length) return true;
  return !config.exclude.some((term) => haystack.includes(term.toLowerCase()));
}

function textMatch(terms: string[]): Prisma.ProductWhereInput {
  return {
    OR: terms.flatMap((term) => [
      { name: { contains: term, mode: "insensitive" as const } },
      { brand: { contains: term, mode: "insensitive" as const } },
      { description: { contains: term, mode: "insensitive" as const } },
      { shortDescription: { contains: term, mode: "insensitive" as const } },
    ]),
  };
}

function anyGroup(values: string[], dictionary: Record<string, string[]>) {
  const groups = values
    .map((value) => dictionary[value] ?? [value])
    .filter((terms) => terms.length > 0);
  if (groups.length === 0) return null;
  return { OR: groups.map((terms) => textMatch(terms)) };
}

function parsePriceRanges(params: ProductListParams) {
  const fromCsv = splitCsv(params.price)
    .map((token) => {
      const [min, max] = token.split("-");
      const gte = Number(min);
      const lte = Number(max);
      if (Number.isNaN(gte) || Number.isNaN(lte)) return null;
      return { gte, lte };
    })
    .filter((range): range is { gte: number; lte: number } => range !== null);

  if (fromCsv.length > 0) return fromCsv;

  if (params.minPrice || params.maxPrice) {
    return [
      {
        ...(params.minPrice && { gte: parseFloat(params.minPrice) }),
        ...(params.maxPrice && { lte: parseFloat(params.maxPrice) }),
      },
    ];
  }

  return [];
}

/** Common buyer typos / alternate spellings → tokens that match our catalog copy. */
const SEARCH_PHRASE_ALIASES: Array<{ match: RegExp; expandTo: string[] }> = [
  {
    match: /anti[\s-]?tunish(?:ed)?|anti[\s-]?tarni(?:sh|shed)|antitarnish|non[\s-]?tarnish/i,
    expandTo: ["anti tarnish", "316L", "stainless"],
  },
  {
    match: /\bjewell?ery\b|\bjewelary\b|\bjewlery\b/i,
    expandTo: ["jewellery", "jewelry", "stainless"],
  },
  {
    match: /\bstainless\s*steel\b|\b316\s*l\b|\bwaterproof\b/i,
    expandTo: ["stainless", "316L", "anti tarnish"],
  },
];

/** Split a free-text query into searchable tokens (2+ chars). */
export function searchTokens(q?: string | null): string[] {
  if (!q?.trim()) return [];
  return q
    .trim()
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);
}

function expandSearchQuery(q?: string | null): string[] {
  const raw = (q || "").trim();
  if (!raw) return [];

  const expansions: string[] = [];
  for (const alias of SEARCH_PHRASE_ALIASES) {
    if (alias.match.test(raw)) expansions.push(...alias.expandTo);
  }

  // Prefer phrase expansions when the whole query is a known jewellery intent.
  if (expansions.length > 0) {
    return Array.from(new Set(expansions.map((t) => t.trim()).filter((t) => t.length >= 2)));
  }

  return searchTokens(raw);
}

function tokenMatchClause(token: string): Prisma.ProductWhereInput {
  const mode = "insensitive" as const;
  return {
    OR: [
      { name: { contains: token, mode } },
      { brand: { contains: token, mode } },
      { slug: { contains: token, mode } },
      { shortDescription: { contains: token, mode } },
      { description: { contains: token, mode } },
      { metaTitle: { contains: token, mode } },
      { metaDescription: { contains: token, mode } },
      {
        variants: {
          some: { sku: { contains: token, mode } },
        },
      },
    ],
  };
}

function querySearchClause(q?: string | null): Prisma.ProductWhereInput | null {
  const tokens = expandSearchQuery(q);
  if (tokens.length === 0) return null;
  // Phrase aliases: any expanded token is enough (OR). Typed multi-word queries stay AND.
  const usedAlias = SEARCH_PHRASE_ALIASES.some((a) => a.match.test((q || "").trim()));
  if (usedAlias || tokens.length === 1) {
    return { OR: tokens.map((token) => tokenMatchClause(token)) };
  }
  return { AND: tokens.map((token) => tokenMatchClause(token)) };
}

/**
 * Prefer name prefix matches, then name contains, then brand, then others.
 * Safe to call after DB fetch when sort is default/relevance and `q` is set.
 */
export function rankBySearchRelevance<T extends { name: string; brand?: string | null }>(
  items: T[],
  q?: string | null,
): T[] {
  const tokens = searchTokens(q);
  if (tokens.length === 0) return items;
  const primary = tokens[0].toLowerCase();

  const score = (item: T) => {
    const name = item.name.toLowerCase();
    const brand = (item.brand ?? "").toLowerCase();
    if (name.startsWith(primary)) return 0;
    if (name.includes(primary)) return 1;
    if (brand.startsWith(primary)) return 2;
    if (brand.includes(primary)) return 3;
    return 4;
  };

  return [...items].sort((a, b) => {
    const diff = score(a) - score(b);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name);
  });
}

export function buildProductWhere(
  params: ProductListParams,
): Prisma.ProductWhereInput {
  const nlIntent = parseNaturalLanguageQuery(params.q);
  const brands = splitCsv(params.brand);
  const extra: Prisma.ProductWhereInput[] = [];

  const types = splitCsv(params.type);
  if (types.length) {
    extra.push({ OR: types.map((type) => isVerifiedFineType(type) ? fineTypeWhere(type) : textMatch([type])) });
  }
  if (isVerifiedFineType(params.category)) extra.push(fineTypeWhere(params.category));

  const genderFilter = anyGroup(splitCsv(params.gender), GENDER_TERMS);
  if (genderFilter) extra.push(genderFilter);

  const karatFilter = anyGroup(splitCsv(params.karat), KARAT_TERMS);
  if (karatFilter) extra.push(karatFilter);

  const sizeFilter = anyGroup(splitCsv(params.size), SIZE_TERMS);
  if (sizeFilter) extra.push(sizeFilter);

  const effectiveMetal = params.metal || nlIntent.metal;
  const metalFilter = anyGroup(splitCsv(effectiveMetal), METAL_TERMS);
  if (metalFilter) extra.push(metalFilter);

  const effectiveOccasion = params.occasion || nlIntent.occasion;
  const occasionFilter = anyGroup(splitCsv(effectiveOccasion), OCCASION_TERMS);
  if (occasionFilter) extra.push(occasionFilter);

  const effectiveItem = params.item || nlIntent.item;
  const itemFilters = splitCsv(effectiveItem).map((key) => itemClause(key));
  if (itemFilters.length === 1) extra.push(itemFilters[0]);
  else if (itemFilters.length > 1) extra.push({ OR: itemFilters });

  if (params.stone) extra.push(itemClause(params.stone));

  const effectiveParams: ProductListParams = {
    ...params,
    minPrice:
      params.minPrice ||
      (nlIntent.minPrice != null ? String(nlIntent.minPrice) : undefined),
    maxPrice:
      params.maxPrice ||
      (nlIntent.maxPrice != null ? String(nlIntent.maxPrice) : undefined),
  };

  const priceRanges = parsePriceRanges(effectiveParams);
  if (priceRanges.length === 1) {
    extra.push({ basePrice: priceRanges[0] });
  } else if (priceRanges.length > 1) {
    extra.push({
      OR: priceRanges.map((range) => ({ basePrice: range })),
    });
  }

  if (params.inStock === "1" || params.inStock === "true") {
    extra.push({
      variants: {
        some: { isActive: true, stock: { gt: 0 } },
      },
    });
  }

  if (params.discount === "1" || params.discount === "true") {
    extra.push({
      compareAtPrice: { not: null },
    });
  }

  // Only enforce remaining free-text tokens when NL parser didn't already convert the whole query into structured intents
  const remainingQuery =
    nlIntent.cleanQuery ||
    (!nlIntent.item &&
    !nlIntent.occasion &&
    !nlIntent.metal &&
    nlIntent.maxPrice == null &&
    nlIntent.minPrice == null
      ? params.q
      : undefined);

  const qClause = querySearchClause(remainingQuery);
  if (qClause) extra.push(qClause);

  return {
    status: "ACTIVE",
    approvalStatus: "APPROVED",
    seller: { verificationStatus: "APPROVED" },
    ...(params.seller && { sellerId: params.seller }),
    ...(params.category && {
      category: { slug: params.category },
    }),
    ...(brands.length > 0 && {
      brand: { in: brands },
    }),
    ...(extra.length > 0 ? { AND: extra } : {}),
  };
}

export function getListingTitle(params: ProductListParams) {
  if (params.collection) return params.collection;
  if (params.q) return `Search results for “${params.q}”`;

  const types = splitCsv(params.type);
  const items = splitCsv(params.item).map((key) => ITEM_LABELS[key] ?? key);
  const occasions = splitCsv(params.occasion);
  const typeLabel = [
    types.includes("gold") ? "Gold" : null,
    types.includes("diamond") ? "Diamond" : null,
  ]
    .filter(Boolean)
    .join(" & ");

  if (params.maxPrice === "50000" && !params.minPrice && !params.price) {
    return items[0] ? `${items[0]} Under 50K` : "Under 50K";
  }
  if (occasions.includes("wedding") && items.length === 0 && !typeLabel) {
    return "Wedding Jewellery";
  }
  if (occasions.includes("daily") && items.length === 0 && !typeLabel) {
    return "Daily Wear";
  }
  if (typeLabel && items.length > 0) return `${typeLabel} ${items.join(", ")}`;
  if (items.length > 0) return items.join(", ");
  if (typeLabel) return typeLabel;
  if (params.gender === "women") return "Jewellery for Her";
  if (params.gender === "men") return "Jewellery for Him";
  return "All Jewellery";
}

export function isRelevanceSort(sort?: string | null, q?: string | null) {
  if (!searchTokens(q).length) return false;
  return !sort || sort === "default" || sort === "relevance";
}

export function getProductOrderBy(sort?: string) {
  switch (sort) {
    case "price-low":
      return { basePrice: "asc" as const };
    case "price-high":
      return { basePrice: "desc" as const };
    case "newest":
      return { createdAt: "desc" as const };
    case "name":
    case "relevance":
      return { name: "asc" as const };
    default:
      return { createdAt: "desc" as const };
  }
}
