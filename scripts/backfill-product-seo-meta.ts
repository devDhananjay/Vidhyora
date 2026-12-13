/** Fill empty product SEO fields. Pass --apply to persist changes. */
import { PrismaClient } from "@prisma/client";
import { buildProductSeoMeta } from "../lib/seo/product-meta";

const prisma = new PrismaClient();

async function main() {
  const apply = process.argv.includes("--apply");
  const products = await prisma.product.findMany({
    where: { status: "ACTIVE" },
    select: {
      id: true, name: true, shortDescription: true, description: true,
      metaTitle: true, metaDescription: true, category: { select: { name: true } },
    },
  });

  let eligible = 0;
  for (const product of products) {
    const needsTitle = !product.metaTitle?.trim();
    const needsDescription = !product.metaDescription?.trim();
    if (!needsTitle && !needsDescription) continue;
    eligible += 1;
    if (!apply) continue;

    const seo = buildProductSeoMeta({ ...product, categoryName: product.category.name });
    await prisma.product.updateMany({
      where: { id: product.id, metaTitle: product.metaTitle, metaDescription: product.metaDescription },
      data: {
        ...(needsTitle ? { metaTitle: seo.title } : {}),
        ...(needsDescription ? { metaDescription: seo.description } : {}),
      },
    });
  }
  console.log(`${eligible} active products had missing SEO fields. Apply mode: ${apply}.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
