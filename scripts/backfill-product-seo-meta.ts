/**
 * Backfill metaTitle / metaDescription for active products.
 *
 *   npx tsx scripts/backfill-product-seo-meta.ts           # only empty fields
 *   npx tsx scripts/backfill-product-seo-meta.ts --force   # rebuild all SEO
 */
import { PrismaClient, type Prisma } from "@prisma/client";
import { buildProductSeoMeta } from "../lib/seo/product-meta";

const prisma = new PrismaClient();
const force = process.argv.includes("--force");

const ANTI_TARNISH_BLURB =
  "Crafted in premium 316L anti tarnish stainless steel with a lasting gold-finish look — waterproof, hypoallergenic and made for everyday Indian wear.";

function ensureAntiTarnishCopy(text: string | null | undefined) {
  const value = (text || "").trim();
  if (!value) return ANTI_TARNISH_BLURB;
  if (/anti[\s-]?tarnish|316\s*l|stainless\s*steel/i.test(value)) return value;
  return `${value} ${ANTI_TARNISH_BLURB}`.replace(/\s+/g, " ").trim();
}

function ensureSizeOnAttributes(
  attributes: unknown,
  categoryName: string | null | undefined,
): Record<string, unknown> | null {
  const attrs =
    attributes && typeof attributes === "object" && !Array.isArray(attributes)
      ? { ...(attributes as Record<string, unknown>) }
      : {};
  const cat = (categoryName || "").toLowerCase();
  const needsSize =
    /ring|bangle|bracelet|kada|armlet|finger/.test(cat) ||
    /ring|bangle|bracelet|kada/.test(String(attrs.category || ""));

  if (!needsSize) return null;

  const current = String(attrs.size || "").trim();
  if (current) return null;

  // Fashion stainless jewellery defaults used on Flipkart + site
  if (/bangle|kada|armlet/.test(cat)) {
    attrs.size = "Free Size (2.4–2.6)";
  } else if (/bracelet/.test(cat)) {
    attrs.size = "Free Size";
  } else {
    attrs.size = "Adjustable";
  }
  return attrs;
}

async function main() {
  const products = await prisma.product.findMany({
    where: { status: "ACTIVE" },
    select: {
      id: true,
      name: true,
      shortDescription: true,
      description: true,
      metaTitle: true,
      metaDescription: true,
      attributes: true,
      category: { select: { name: true } },
    },
  });

  let updated = 0;
  for (const product of products) {
    const needsTitle = force || !product.metaTitle?.trim();
    const needsDesc = force || !product.metaDescription?.trim();
    const shortDescription = ensureAntiTarnishCopy(product.shortDescription);
    const shortChanged = shortDescription !== (product.shortDescription || "").trim();
    const nextAttrs = ensureSizeOnAttributes(
      product.attributes,
      product.category?.name,
    );

    if (!needsTitle && !needsDesc && !shortChanged && !nextAttrs) continue;

    const seo = buildProductSeoMeta({
      name: product.name,
      shortDescription,
      description: product.description,
      categoryName: product.category?.name,
      metaTitle: needsTitle ? null : product.metaTitle,
      metaDescription: needsDesc ? null : product.metaDescription,
      forceRebuild: force,
    });

    await prisma.product.update({
      where: { id: product.id },
      data: {
        ...(needsTitle ? { metaTitle: seo.title } : {}),
        ...(needsDesc ? { metaDescription: seo.description } : {}),
        ...(shortChanged ? { shortDescription } : {}),
        ...(nextAttrs ? { attributes: nextAttrs as Prisma.InputJsonValue } : {}),
      },
    });
    updated += 1;
    console.log(`✓ ${product.name}`);
  }

  console.log(
    `Done. Updated ${updated} / ${products.length} products${force ? " (force)" : ""}.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
