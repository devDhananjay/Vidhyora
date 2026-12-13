import prisma from "@/lib/prisma";
import { comboCategorySlugs, comboTypeOf } from "@/lib/cart/combo";
import { getCommerceSettings } from "@/lib/content/commerce-settings";
import { publicPageMetadata } from "@/lib/seo/page-metadata";
import { ComboBuilder, type ComboPiece } from "@/components/combos/combo-builder";
import { variantOptionLabel } from "@/lib/products/product-card-data";

export const metadata = publicPageMetadata({
  title: "Build a Jewellery Combo",
  description: "Choose jewellery from the VIDYORA catalogue and preview your own combination before adding it to your bag.",
  path: "/jewellery-combo",
});

export default async function ComboPage() {
  const available = { isActive: true, stock: { gt: prisma.productVariant.fields.reservedStock } };
  const [settings, inventory] = await Promise.all([
    getCommerceSettings(),
    prisma.product.findMany({
      where: {
        status: "ACTIVE", approvalStatus: "APPROVED", seller: { verificationStatus: "APPROVED" },
        category: { isActive: true, OR: [{ slug: { in: comboCategorySlugs } }, { parent: { slug: { in: comboCategorySlugs } } }] },
        variants: { some: available },
      },
      select: {
        id: true, name: true, slug: true,
        category: { select: { slug: true, parent: { select: { slug: true } } } },
        variants: {
          where: available, orderBy: [{ price: "asc" }, { sku: "asc" }], take: 8,
          select: { id: true, sku: true, price: true, attributes: true },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 100,
    }),
  ]);
  const pieces = inventory.flatMap((product): ComboPiece[] => {
    const type = comboTypeOf(product.category);
    return type ? [{
      id: product.id, name: product.name, slug: product.slug, type,
      variants: product.variants.map((variant) => ({
        id: variant.id, sku: variant.sku, price: Number(variant.price),
        label: variantOptionLabel(variant.attributes, "Standard"),
      })),
    }] : [];
  });
  return (
    <section className="mx-auto max-w-5xl space-y-6 px-4 py-10">
      <h1 className="font-serif text-3xl text-brand sm:text-4xl">Build a jewellery combo</h1>
      <p>Choose two to {settings.comboMaximumPieces} pieces from available jewellery.
        {settings.comboDistinctCategories ? " Choose a different jewellery type for each piece." : ""}
      </p>
      <ComboBuilder pieces={pieces} maxPieces={settings.comboMaximumPieces}
        distinct={settings.comboDistinctCategories} discountPercent={settings.comboDiscountPercent} />
    </section>
  );
}
