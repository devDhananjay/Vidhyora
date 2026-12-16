import { isVerifiedFineType } from "@/lib/products/jewellery-qa";
import { hasReviewedFineProducts } from "@/lib/products/fine-catalogue";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { cache, Suspense } from "react";
import prisma from "@/lib/prisma";
import { ProductGrid } from "@/components/products/product-grid";
import { TanishqFilterBar } from "@/components/products/tanishq-filter-bar";
import { getProductFacets } from "@/lib/products/product-facets";
import { fetchProductListPage } from "@/lib/products/list-products-page";
import {
  generateBreadcrumbStructuredData,
  generateItemListStructuredData,
} from "@/lib/structured-data";
import { publicPageMetadata } from "@/lib/seo/page-metadata";
import { listingSeo, normalizeListingQuery, type ListingQuery } from "@/lib/seo/listing-url";
import { getSiteUrl } from "@/lib/site-url";

const getCategory = cache(async (slug: string) => {
  const category = await prisma.category.findUnique({
    where: { slug },
    include: {
      children: {
        where: { isActive: true },
        select: { id: true, name: true, slug: true },
      },
    },
  });

  if (!category || !category.isActive) return null;
  return category;
});

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<ListingQuery>;
}): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategory(slug);
  if (!category) notFound();

  const seo = listingSeo(`/categories/${slug}`, await searchParams);
  const title = category.metaTitle?.trim() || `Shop ${category.name} Online in India`;
  return {
    ...publicPageMetadata({
      title: seo.page > 1 ? `${title} – Page ${seo.page}` : title,
      description: category.metaDescription?.trim() || category.description ||
        `Browse ${category.name.toLowerCase()} on VIDYORA. Explore product details, materials and prices for each piece.`,
      path: seo.path,
      image: category.image || undefined,
    }),
    keywords: category.metaKeywords?.trim() || undefined,
    ...((isVerifiedFineType(slug) && !await hasReviewedFineProducts(slug, slug))
      ? { robots: { index: false, follow: true } }
      : seo.robots ? { robots: seo.robots } : {}),
  };
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<ListingQuery>;
}) {
  const { slug } = await params;
  const category = await getCategory(slug);
  if (!category) notFound();

  const query = await searchParams;
  const path = `/categories/${slug}`;
  const seo = listingSeo(path, query);
  const listParams = { ...normalizeListingQuery(query), category: slug };
  const [facets, listPage] = await Promise.all([
    getProductFacets(),
    fetchProductListPage(listParams, seo.page),
  ]);
  if (seo.page > 1 && listPage.items.length === 0) notFound();

  const siteUrl = getSiteUrl();
  const pageUrl = `${siteUrl}/categories/${slug}`;
  const breadcrumbLd = generateBreadcrumbStructuredData([
    { name: "Home", url: siteUrl },
    { name: "Jewellery", url: `${siteUrl}/products` },
    { name: category.name, url: pageUrl },
  ]);
  const itemListLd = generateItemListStructuredData({
    name: category.name,
    description:
      category.description ||
      `Shop ${category.name} jewellery on VIDYORA`,
    url: seo.path,
    items: listPage.items.map((item) => ({
      name: item.name,
      url: `/products/${item.slug}`,
      image: item.thumbnail || item.images[0] || null,
    })),
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemListLd) }}
      />

      <nav className="mb-4 text-sm text-neutral-500" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-[#8b2e2e]">
          Home
        </Link>
        <span className="mx-2">›</span>
        <Link href="/products" className="hover:text-[#8b2e2e]">
          Jewellery
        </Link>
        <span className="mx-2">›</span>
        <span className="text-neutral-800">{category.name}</span>
      </nav>

      <h1 className="mb-2 font-serif text-3xl text-brand sm:text-4xl">
        {category.name}{" "}
        <span className="text-base font-sans text-neutral-400 sm:text-lg">
          ({listPage.total.toLocaleString("en-IN")} results)
        </span>
      </h1>
      {category.description ? (
        <p className="mb-6 max-w-3xl text-sm leading-relaxed text-neutral-600">
          {category.description}
        </p>
      ) : (
        <div className="mb-6" />
      )}

      <Suspense fallback={<div className="mb-8 h-11 animate-pulse rounded-full bg-neutral-100" />}>
        <TanishqFilterBar facets={facets} total={listPage.total} />
      </Suspense>

      <ProductGrid searchParams={Promise.resolve(listParams)} initialResult={listPage} path={path} query={query} />
    </div>
  );
}
