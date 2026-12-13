import Link from "next/link";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/auth-helpers";
import { getSitemapCounts } from "@/lib/seo/sitemap-data";
import { siteIndexingEnabled } from "@/lib/seo/indexing";
import { buildProductSeoMeta } from "@/lib/seo/product-meta";
import { merchantFeedEnabled } from "@/lib/merchant/catalogue";
import { BulkSeoEditor } from "@/components/admin/seo/bulk-editor";

export default async function SeoCommandCenter() {
  try { await requireSuperAdmin(); } catch { redirect("/admin"); }

  const [inventory, products, missingAlt, batches] = await Promise.all([
    getSitemapCounts(),
    prisma.product.findMany({
      where: { status: "ACTIVE", approvalStatus: "APPROVED", seller: { verificationStatus: "APPROVED" } },
      select: {
        id: true, slug: true, name: true, description: true,
        shortDescription: true, metaTitle: true, metaDescription: true,
      },
      orderBy: { id: "asc" },
    }),
    prisma.productImage.count({ where: {
      kind: "IMAGE", OR: [{ altText: null }, { altText: "" }],
      product: { status: "ACTIVE", approvalStatus: "APPROVED", seller: { verificationStatus: "APPROVED" } },
    } }),
    prisma.auditLog.findMany({
      where: { action: "PRODUCT_SEO_BULK_UPDATE" }, orderBy: { createdAt: "desc" }, take: 10,
      select: { id: true, createdAt: true },
    }),
  ]);
  const restores = new Set((await prisma.auditLog.findMany({
    where: { action: "PRODUCT_SEO_BULK_RESTORE", entityId: { in: batches.map(({ id }) => id) } },
    select: { entityId: true },
  })).map(({ entityId }) => entityId));

  const titleCounts = new Map<string, number>();
  const descriptionCounts = new Map<string, number>();
  const preview = products.map((product) => {
    const seo = buildProductSeoMeta(product);
    const titleKey = seo.title.toLowerCase();
    const descriptionKey = seo.description.toLowerCase();
    titleCounts.set(titleKey, (titleCounts.get(titleKey) ?? 0) + 1);
    descriptionCounts.set(descriptionKey, (descriptionCounts.get(descriptionKey) ?? 0) + 1);
    return { ...product, seo, titleKey, descriptionKey };
  });
  const conflicting = preview.filter((product) => (titleCounts.get(product.titleKey) ?? 0) > 1 ||
    (descriptionCounts.get(product.descriptionKey) ?? 0) > 1);
  const sitemapCount = Object.values(inventory).reduce((sum, count) => sum + count, 0);
  return (
    <main className="space-y-6">
      <h1 className="font-serif text-3xl text-brand">SEO command center</h1>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          [siteIndexingEnabled() ? sitemapCount : "Disabled", "Sitemap URLs on this environment"],
          [conflicting.length, "Products sharing a title or description"],
          [missingAlt, "Product images missing saved alt text"],
          [products.filter((product) => !product.metaTitle?.trim() || !product.metaDescription?.trim()).length, "Products using at least one generated field"],
        ].map(([value, label]) => (
          <div key={label} className="rounded border p-4">
            <p className="text-2xl font-semibold">{value}</p>
            <p className="text-sm">{label}</p>
          </div>
        ))}
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Sources and editors</h2>
        <div className="flex flex-wrap gap-4 text-sm underline">
          <Link href="/sitemap.xml">Sitemap index</Link>
          <Link href="/robots.txt">Robots rules</Link>
          <Link href="/admin/merchant">Merchant diagnostics</Link>
          <Link href="/admin/products">Product editor</Link>
          <Link href="/admin/categories">Category editor</Link>
          <Link href="/admin/blog">Magazine editor</Link>
        </div>
        <p className="text-sm">Merchant feed: {merchantFeedEnabled() ? "enabled" : "disabled"}.</p>
        <p className="text-sm">Search Console: {process.env.GOOGLE_SEARCH_CONSOLE_VERIFICATION ? "verification token configured" : "verification-token setting empty"}. Search performance is available in the connected Google property.</p>
      </section>
      <section>
        <h2 className="text-xl font-semibold">Duplicate metadata previews</h2>
        {!conflicting.length ? <p className="text-sm">No duplicate effective product titles or descriptions found.</p> : (
          <ul className="divide-y">
            {conflicting.slice(0, 30).map((product) => (
              <li key={product.id} className="break-words py-2 text-sm">
                <Link href={`/admin/products/${product.id}`} className="font-medium text-brand underline">{product.name}</Link>
                <p>{product.seo.title}</p><p className="text-muted-foreground">{product.seo.description}</p>
              </li>
            ))}
          </ul>
        )}
        {conflicting.length > 30 ? <p className="text-sm">Showing the first 30 affected products.</p> : null}
      </section>
      <BulkSeoEditor history={batches.map((batch) => ({
        id: batch.id, createdAt: batch.createdAt.toISOString(), restored: restores.has(batch.id),
      }))} />
    </main>
  );
}
