/**
 * Build storefront-facing SEO title / description for a product.
 * Prefers CMS meta fields; otherwise builds keyword-aware fallbacks
 * for anti-tarnish / 316L stainless steel fashion jewellery search.
 */

function cleanText(value: string | null | undefined) {
  return (value || "").replace(/\s+/g, " ").trim();
}

function clip(value: string, max: number) {
  if (value.length <= max) return value;
  const sliced = value.slice(0, max - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export type ProductSeoInput = {
  name: string;
  shortDescription?: string | null;
  description?: string | null;
  categoryName?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  /** When true, ignore stored meta and rebuild (used by SEO backfill). */
  forceRebuild?: boolean;
};

function categoryKeywords(category: string) {
  const c = category.toLowerCase();
  if (c.includes("ring")) {
    return "anti tarnish rings, stainless steel finger rings";
  }
  if (c.includes("earring") || c.includes("stud") || c.includes("hoop") || c.includes("drop")) {
    return "anti tarnish earrings, stainless steel earrings";
  }
  if (c.includes("necklace") || c.includes("pendant") || c.includes("chain")) {
    return "anti tarnish necklace, stainless steel pendant";
  }
  if (c.includes("bracelet") || c.includes("bangle") || c.includes("kada")) {
    return "anti tarnish bracelet, stainless steel bangles";
  }
  if (c.includes("nose")) {
    return "anti tarnish nose pin, stainless steel nose pin";
  }
  return "anti tarnish jewellery, stainless steel fashion jewellery";
}

export function buildProductSeoMeta(product: ProductSeoInput) {
  const name = cleanText(product.name) || "Jewellery";
  const category = cleanText(product.categoryName);
  const blurb =
    cleanText(product.shortDescription) ||
    cleanText(product.description).slice(0, 120);

  // Keep keyword-front titles under ~60 chars for SERP; long product names get clipped.
  const rebuiltTitle = category
    ? `Anti Tarnish ${category} | ${name} | Vidyora`
    : `Anti Tarnish Jewellery | ${name} | Vidyora`;

  const title = product.forceRebuild
    ? rebuiltTitle
    : cleanText(product.metaTitle) || rebuiltTitle;

  const rebuiltDesc = clip(
    [
      blurb ||
        `Buy ${name} online from Vidyora by Vidushi — 316L anti tarnish stainless steel jewellery.`,
      category
        ? `Shop ${categoryKeywords(category)}.`
        : "Shop anti tarnish jewellery, gold finish daily wear & gifting pieces.",
      "Hypoallergenic · Waterproof everyday wear · Pan-India delivery.",
    ]
      .filter(Boolean)
      .join(" "),
    158,
  );

  const storedDesc = cleanText(product.metaDescription);
  const description = product.forceRebuild
    ? rebuiltDesc
    : storedDesc || rebuiltDesc;

  return {
    title: clip(title, 60),
    description,
  };
}
