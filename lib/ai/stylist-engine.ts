import sharp from "sharp";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { matchesMagicBytes } from "@/lib/storage";

export type StylistRequestInput = {
  outfitColor?: string;
  outfitCategory?: string;
  occasion?: string;
  budget?: number;
  preferredMetal?: string;
  jewelleryTypes?: string[];
  stylePreference?: string;
  imageBase64?: string;
  imageMimeType?: string;
};

export type StylistRecommendedPiece = {
  productId: string;
  variantId: string;
  slug: string;
  name: string;
  brand: string;
  categoryName: string;
  price: number;
  compareAtPrice: number | null;
  availableStock: number;
  image: string | null;
  metalLabel: string;
  reason: string;
};

export type StylistAnalysisResult = {
  detectedOutfitColor: string;
  detectedOutfitCategory: string;
  recommendedMetal: string;
  styleSummary: string;
  usedAiVision: boolean;
  pieces: StylistRecommendedPiece[];
  totalPrice: number;
};

const COLOR_TO_METALS: Record<string, string[]> = {
  black: ["Gold Finish", "Yellow Gold", "Rose Gold", "Silver Finish", "Oxidised Finish"],
  red: ["Gold Finish", "Yellow Gold", "Kundan", "Antique Gold"],
  maroon: ["Gold Finish", "Yellow Gold", "Antique Gold"],
  yellow: ["Gold Finish", "Rose Gold", "White Gold", "Kundan", "Pearl"],
  green: ["Gold Finish", "Antique Gold", "Emerald", "Pearl"],
  pink: ["Rose Gold", "White Gold", "Pearl", "Silver Finish"],
  blue: ["Silver Finish", "White Gold", "Rose Gold", "Oxidised Finish"],
  white: ["Gold Finish", "Rose Gold", "White Gold", "Pearl"],
  ivory: ["Gold Finish", "Pearl", "Kundan"],
  beige: ["Gold Finish", "Rose Gold", "Pearl"],
  purple: ["Silver Finish", "White Gold", "Rose Gold"],
  orange: ["Gold Finish", "Antique Gold"],
  multicolor: ["Gold Finish", "Oxidised Finish"],
};

const OCCASION_HINTS: Record<string, { label: string; keywords: string[] }> = {
  wedding: {
    label: "Wedding & Bridal",
    keywords: ["bridal", "wedding", "choker", "jhumka", "kundan", "haar", "bangle"],
  },
  haldi: {
    label: "Haldi & Day Festive",
    keywords: ["haldi", "floral", "pearl", "jhumka", "minimal", "stud"],
  },
  mehendi: {
    label: "Mehendi & Sangeet",
    keywords: ["mehendi", "sangeet", "drop", "chandbali", "bracelet", "ring"],
  },
  office: {
    label: "Office & Workwear",
    keywords: ["minimal", "stud", "pendant", "chain", "sleek", "ring", "bracelet"],
  },
  college: {
    label: "College & Casual",
    keywords: ["minimal", "hoop", "pendant", "daily", "adjustable", "charm"],
  },
  party: {
    label: "Evening & Party",
    keywords: ["statement", "cocktail", "drop", "layered", "crystal", "cuff"],
  },
  festive: {
    label: "Festive & Puja",
    keywords: ["festive", "jhumka", "bangle", "pendant", "ethnic", "traditional"],
  },
  daily: {
    label: "Everyday Minimal",
    keywords: ["anti-tarnish", "daily", "minimal", "stud", "chain", "ring"],
  },
};

export async function analyzeImagePalette(base64: string, mimeType: string): Promise<{
  dominantColorName: string;
  warmth: "warm" | "cool" | "neutral";
}> {
  const cleanBase64 = base64.replace(/^data:[^;]+;base64,/, "");
  const buffer = Buffer.from(cleanBase64, "base64");
  if (buffer.length > 5 * 1024 * 1024) {
    throw new Error("Image exceeds 5 MB limit");
  }
  if (!matchesMagicBytes(buffer, mimeType)) {
    throw new Error("Uploaded file does not match its declared image type");
  }

  const { dominant } = await sharp(buffer)
    .resize(64, 64, { fit: "cover" })
    .removeAlpha()
    .stats();

  const r = dominant.r;
  const g = dominant.g;
  const b = dominant.b;

  // Map dominant RGB centroid to human outfit color bucket
  if (r < 48 && g < 48 && b < 48) return { dominantColorName: "Black", warmth: "neutral" };
  if (r > 215 && g > 215 && b > 215) return { dominantColorName: "White", warmth: "neutral" };
  if (r > 180 && g > 145 && b < 110) return { dominantColorName: "Yellow", warmth: "warm" };
  if (r > 130 && g < 70 && b < 70) return { dominantColorName: "Maroon", warmth: "warm" };
  if (r > 170 && g < 95 && b < 110) return { dominantColorName: "Red", warmth: "warm" };
  if (r > 170 && g > 90 && b > 140) return { dominantColorName: "Pink", warmth: "cool" };
  if (g > r + 25 && g > b + 15) return { dominantColorName: "Green", warmth: "warm" };
  if (b > r + 25 && b > g + 15) return { dominantColorName: "Blue", warmth: "cool" };
  if (r > 165 && b > 155 && g < 120) return { dominantColorName: "Purple", warmth: "cool" };
  if (r > 180 && g > 110 && b < 85) return { dominantColorName: "Orange", warmth: "warm" };

  return {
    dominantColorName: r >= b ? "Beige" : "Ivory",
    warmth: r >= b ? "warm" : "cool",
  };
}

async function tryVisionOutfitInspect(input: {
  base64: string;
  mimeType: string;
}): Promise<{
  outfitColor?: string;
  outfitCategory?: string;
  styleSummary?: string;
} | null> {
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  const geminiKey =
    process.env.GEMINI_BLOG_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim();
  const cleanBase64 = input.base64.replace(/^data:[^;]+;base64,/, "");

  const prompt =
    'Analyze this outfit photo for Indian jewellery styling. Respond ONLY as JSON: {"outfitColor": string, "outfitCategory": string, "styleSummary": string} where outfitCategory is e.g. Saree, Lehenga, Kurti, Western Dress, Suit, Top and outfitColor is e.g. Black, Red, Emerald Green, Pastel Pink, Ivory.';

  try {
    if (openAiKey) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_VISION_MODEL || "gpt-4o-mini",
          response_format: { type: "json_object" },
          max_tokens: 180,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: prompt },
                {
                  type: "image_url",
                  image_url: {
                    url: `data:${input.mimeType};base64,${cleanBase64}`,
                  },
                },
              ],
            },
          ],
        }),
      });
      if (!res.ok) return null;
      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = payload.choices?.[0]?.message?.content;
      if (!content) return null;
      return JSON.parse(content) as {
        outfitColor?: string;
        outfitCategory?: string;
        styleSummary?: string;
      };
    }

    if (geminiKey) {
      const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  {
                    inline_data: {
                      mime_type: input.mimeType,
                      data: cleanBase64,
                    },
                  },
                ],
              },
            ],
            generationConfig: { responseMimeType: "application/json" },
          }),
        },
      );
      if (!res.ok) return null;
      const payload = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return null;
      return JSON.parse(text) as {
        outfitColor?: string;
        outfitCategory?: string;
        styleSummary?: string;
      };
    }
  } catch {
    return null;
  }

  return null;
}

export async function generateStylistLook(
  input: StylistRequestInput,
): Promise<StylistAnalysisResult> {
  const aiEnabled = await safeSchemaQuery(async () => {
    const flag = await prisma.featureFlag.findUnique({
      where: { key: "ai_stylist_vision" },
      select: { enabled: true },
    });
    return flag?.enabled ?? true;
  }, true);

  let detectedColor = input.outfitColor?.trim() || "Black";
  let detectedCategory = input.outfitCategory?.trim() || "Ethnic / Fusion";
  let usedAiVision = false;
  let aiNote = "";

  if (input.imageBase64 && input.imageMimeType) {
    const palette = await analyzeImagePalette(
      input.imageBase64,
      input.imageMimeType,
    );
    if (!input.outfitColor?.trim()) {
      detectedColor = palette.dominantColorName;
    }
    if (aiEnabled) {
      const vision = await tryVisionOutfitInspect({
        base64: input.imageBase64,
        mimeType: input.imageMimeType,
      });
      if (vision) {
        usedAiVision = true;
        if (vision.outfitColor) detectedColor = vision.outfitColor;
        if (vision.outfitCategory) detectedCategory = vision.outfitCategory;
        if (vision.styleSummary) aiNote = vision.styleSummary;
      }
    }
  }

  const colorKey = detectedColor.toLowerCase();
  const occasionKey = (input.occasion || "daily").toLowerCase();
  const preferredMetal =
    input.preferredMetal?.trim() ||
    COLOR_TO_METALS[colorKey]?.[0] ||
    "Gold Finish";
  const occasionMeta = OCCASION_HINTS[occasionKey] ?? OCCASION_HINTS.daily;
  const maxBudget =
    input.budget && input.budget > 0 ? Math.min(input.budget, 500000) : 3000;

  // Query real APPROVED & ACTIVE products from APPROVED sellers with live stock
  const candidates = await prisma.product.findMany({
    where: {
      status: "ACTIVE",
      approvalStatus: "APPROVED",
      seller: { verificationStatus: "APPROVED" },
      variants: {
        some: {
          isActive: true,
        },
      },
    },
    include: {
      category: { select: { name: true, slug: true } },
      images: {
        where: { kind: { not: "VIDEO" } },
        orderBy: { sortOrder: "asc" },
        take: 1,
      },
      variants: {
        where: { isActive: true },
        orderBy: { price: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 120,
  });

  const requestedTypes = (input.jewelleryTypes ?? [])
    .map((t) => t.toLowerCase())
    .filter(Boolean);

  type ScoredCandidate = {
    piece: StylistRecommendedPiece;
    score: number;
    categorySlug: string;
  };

  const scored: ScoredCandidate[] = [];

  for (const product of candidates) {
    const inStockVariant = product.variants.find(
      (v) => v.stock - v.reservedStock > 0,
    );
    if (!inStockVariant) continue;

    const price = Number(inStockVariant.price);
    if (price > maxBudget) continue;

    const attrs =
      product.attributes && typeof product.attributes === "object"
        ? (product.attributes as Record<string, unknown>)
        : {};
    const metalLabel =
      (typeof attrs.metal === "string" && attrs.metal) ||
      (typeof attrs.finish === "string" && attrs.finish) ||
      "Stainless Steel";

    const haystack = [
      product.name,
      product.shortDescription ?? "",
      product.category.name,
      product.category.slug,
      metalLabel,
      JSON.stringify(attrs),
    ]
      .join(" ")
      .toLowerCase();

    let score = 10;
    const reasons: string[] = [];

    if (haystack.includes(preferredMetal.toLowerCase().split(" ")[0])) {
      score += 25;
      reasons.push(`matches your ${preferredMetal} preference`);
    } else if (
      COLOR_TO_METALS[colorKey]?.some((m) =>
        haystack.includes(m.toLowerCase().split(" ")[0]),
      )
    ) {
      score += 18;
      reasons.push(`complements ${detectedColor} outfits`);
    }

    const occasionHits = occasionMeta.keywords.filter((kw) =>
      haystack.includes(kw),
    ).length;
    if (occasionHits > 0) {
      score += Math.min(occasionHits * 10, 30);
      reasons.push(`suits ${occasionMeta.label}`);
    }

    if (requestedTypes.length > 0) {
      const typeMatch = requestedTypes.some((t) => haystack.includes(t));
      if (typeMatch) {
        score += 35;
      } else {
        score -= 10;
      }
    }

    if (input.stylePreference?.trim()) {
      const styleWords = input.stylePreference
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 3);
      if (styleWords.some((w) => haystack.includes(w))) {
        score += 15;
        reasons.push(`fits your ${input.stylePreference.toLowerCase()} aesthetic`);
      }
    }

    scored.push({
      score,
      categorySlug: product.category.slug,
      piece: {
        productId: product.id,
        variantId: inStockVariant.id,
        slug: product.slug,
        name: product.name,
        brand: product.brand,
        categoryName: product.category.name,
        price,
        compareAtPrice: inStockVariant.compareAtPrice
          ? Number(inStockVariant.compareAtPrice)
          : null,
        availableStock: inStockVariant.stock - inStockVariant.reservedStock,
        image: product.images[0]?.url || product.thumbnail || null,
        metalLabel,
        reason:
          reasons.length > 0
            ? `Chosen because it ${reasons.join(" and ")}.`
            : `Balanced piece from ${product.category.name} within your ₹${maxBudget.toLocaleString("en-IN")} look budget.`,
      },
    });
  }

  scored.sort((a, b) => b.score - a.score);

  // Pick up to 4 diverse pieces fitting inside budget
  const chosen: StylistRecommendedPiece[] = [];
  const usedCategories = new Set<string>();
  let runningTotal = 0;

  for (const item of scored) {
    if (chosen.length >= 4) break;
    if (usedCategories.has(item.categorySlug) && scored.length > 4) continue;
    if (runningTotal + item.piece.price <= maxBudget || chosen.length === 0) {
      chosen.push(item.piece);
      usedCategories.add(item.categorySlug);
      runningTotal += item.piece.price;
    }
  }

  // Top-up if fewer than 3 pieces selected and budget allows
  if (chosen.length < 3) {
    for (const item of scored) {
      if (chosen.length >= 3) break;
      if (chosen.some((c) => c.productId === item.piece.productId)) continue;
      if (runningTotal + item.piece.price <= maxBudget) {
        chosen.push(item.piece);
        runningTotal += item.piece.price;
      }
    }
  }

  const styleSummary =
    aiNote ||
    `Paired ${preferredMetal} tones with your ${detectedColor} ${detectedCategory} for ${occasionMeta.label.toLowerCase()}, staying strictly within your curated budget of ₹${maxBudget.toLocaleString("en-IN")}.`;

  return {
    detectedOutfitColor: detectedColor,
    detectedOutfitCategory: detectedCategory,
    recommendedMetal: preferredMetal,
    styleSummary,
    usedAiVision,
    pieces: chosen,
    totalPrice: runningTotal,
  };
}
