export type ParsedSearchIntent = {
  cleanQuery: string;
  tokens: string[];
  minPrice?: number;
  maxPrice?: number;
  item?: string;
  occasion?: string;
  metal?: string;
  inStockOnly?: boolean;
};

const STOP_WORDS = new Set([
  "for",
  "under",
  "below",
  "above",
  "over",
  "between",
  "and",
  "with",
  "the",
  "ke",
  "andar",
  "se",
  "kam",
  "mein",
  "me",
  "ka",
  "ki",
  "ko",
  "wali",
  "wala",
  "matching",
  "wear",
  "function",
  "girls",
  "girl",
  "women",
  "woman",
  "ladies",
  "wife",
  "mom",
  "mother",
  "sister",
  "girlfriend",
  "gf",
  "gift",
  "gifts",
  "gifting",
  "saree",
  "lehenga",
  "kurti",
  "suit",
  "dress",
  "outfit",
  "jewellery",
  "jewelry",
  "jewels",
  "simple",
  "lightweight",
  "finish",
  "tone",
  "black",
  "red",
  "green",
  "pink",
  "white",
  "blue",
  "rs",
  "inr",
]);

const HINGLISH_ITEM_MAP: Array<{ pattern: RegExp; item: string }> = [
  { pattern: /\b(jhumk(?:a|as|e|i)|earring|earrings|bali|baali|tops|kaan)\b/i, item: "earrings" },
  { pattern: /\b(stud|studs)\b/i, item: "studs" },
  { pattern: /\b(hoop|hoops|huggie|huggies)\b/i, item: "hoops" },
  { pattern: /\b(drop|drops|dangler|danglers)\b/i, item: "drops" },
  { pattern: /\b(ring|rings|angoothi|anguthi)\b/i, item: "rings" },
  { pattern: /\b(necklace|necklaces|haar|gale\s*ka|choker)\b/i, item: "necklaces" },
  { pattern: /\b(pendant|pendants|locket)\b/i, item: "pendants" },
  { pattern: /\b(bangle|bangles|kangan|choodi|churi|chudi)\b/i, item: "bangles" },
  { pattern: /\b(bracelet|bracelets)\b/i, item: "bracelets" },
  { pattern: /\b(kada|kadas)\b/i, item: "kadas" },
  { pattern: /\b(chain|chains)\b/i, item: "chains" },
  { pattern: /\b(mangalsutra|mangal\s*sutra)\b/i, item: "mangalsutra" },
  { pattern: /\b(nose\s*pin|nosepin|nath|nathiya)\b/i, item: "nosepin" },
  { pattern: /\b(anklet|anklets|payal|pajeb)\b/i, item: "anklets" },
];

const OCCASION_MAP: Array<{ pattern: RegExp; occasion: string }> = [
  { pattern: /\b(office|work|workwear|formal|corporate)\b/i, occasion: "office" },
  { pattern: /\b(daily|everyday|college|casual|roz|rozana)\b/i, occasion: "daily" },
  { pattern: /\b(wedding|bridal|shaadi|shadi|dulhan|engagement|sangeet|reception)\b/i, occasion: "wedding" },
  { pattern: /\b(haldi|mehendi|mehndi|festive|festival|diwali|navratri|puja|karwa|rakhi|gift|gifts|birthday|anniversary)\b/i, occasion: "festive" },
  { pattern: /\b(party|evening|cocktail)\b/i, occasion: "party" },
];

const METAL_MAP: Array<{ pattern: RegExp; metal: string }> = [
  { pattern: /\b(anti[\s-]?tarnish|antitarnish|anti[\s-]?tunish|316\s*l|stainless\s*steel|waterproof)\b/i, metal: "Stainless Steel" },
  { pattern: /\b(rose\s*gold)\b/i, metal: "Rose Gold" },
  { pattern: /\b(white\s*gold|silver\s*tone|silver\s*finish)\b/i, metal: "White Gold" },
];

function parseNumericToken(raw: string): number | undefined {
  const cleaned = raw.replace(/,/g, "").trim().toLowerCase();
  if (!cleaned) return undefined;
  if (cleaned.endsWith("k")) {
    const n = Number(cleaned.slice(0, -1));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : undefined;
  }
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}

/**
 * Parse natural-language, Hinglish, and budget-aware Indian jewellery queries.
 * Example: "Gold finish earrings under 500" -> item: "earrings", maxPrice: 500, tokens: ["gold"]
 */
export function parseNaturalLanguageQuery(rawQuery?: string | null): ParsedSearchIntent {
  const raw = (rawQuery || "").trim();
  if (!raw) {
    return { cleanQuery: "", tokens: [] };
  }

  let working = raw.replace(/₹/g, " ");
  let minPrice: number | undefined;
  let maxPrice: number | undefined;

  // Between X and Y
  const betweenMatch = working.match(
    /\bbetween\s+(\d+(?:,\d+)*(?:\.\d+)?k?)\s+(?:and|to|-)\s+(\d+(?:,\d+)*(?:\.\d+)?k?)\b/i,
  );
  if (betweenMatch) {
    minPrice = parseNumericToken(betweenMatch[1]);
    maxPrice = parseNumericToken(betweenMatch[2]);
    working = working.replace(betweenMatch[0], " ");
  }

  // Under / below / less than / ke andar X
  const underMatch = working.match(
    /\b(?:under|below|less\s+than|upto|up\s+to|within)\s+(\d+(?:,\d+)*(?:\.\d+)?k?)\b/i,
  );
  if (underMatch) {
    maxPrice = parseNumericToken(underMatch[1]);
    working = working.replace(underMatch[0], " ");
  }

  const hindiUnderMatch = working.match(
    /\b(\d+(?:,\d+)*(?:\.\d+)?k?)\s*(?:ke\s+andar|se\s+kam|tak)\b/i,
  );
  if (hindiUnderMatch && !maxPrice) {
    maxPrice = parseNumericToken(hindiUnderMatch[1]);
    working = working.replace(hindiUnderMatch[0], " ");
  }

  // Above / over X
  const aboveMatch = working.match(
    /\b(?:above|over|more\s+than|starting)\s+(\d+(?:,\d+)*(?:\.\d+)?k?)\b/i,
  );
  if (aboveMatch && !minPrice) {
    minPrice = parseNumericToken(aboveMatch[1]);
    working = working.replace(aboveMatch[0], " ");
  }

  let item: string | undefined;
  for (const entry of HINGLISH_ITEM_MAP) {
    if (entry.pattern.test(working)) {
      item = entry.item;
      working = working.replace(entry.pattern, " ");
      break;
    }
  }

  let occasion: string | undefined;
  for (const entry of OCCASION_MAP) {
    if (entry.pattern.test(working)) {
      occasion = entry.occasion;
      break;
    }
  }

  let metal: string | undefined;
  for (const entry of METAL_MAP) {
    if (entry.pattern.test(working)) {
      metal = entry.metal;
      break;
    }
  }

  const tokens = working
    .split(/[\s,]+/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t) && !/^\d+$/.test(t));

  const uniqueTokens = Array.from(new Set(tokens));

  return {
    cleanQuery: uniqueTokens.join(" "),
    tokens: uniqueTokens,
    minPrice,
    maxPrice,
    item,
    occasion,
    metal,
  };
}
