import { notFound } from "next/navigation";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ProductGrid } from "@/components/products/product-grid";
import { TanishqFilterBar } from "@/components/products/tanishq-filter-bar";
import { getProductFacets } from "@/lib/products/product-facets";
import {
  getListingTitle,
} from "@/lib/products/product-query";
import { fetchProductListPage } from "@/lib/products/list-products-page";
import {
  generateBreadcrumbStructuredData,
  generateItemListStructuredData,
} from "@/lib/structured-data";
import { publicPageMetadata } from "@/lib/seo/page-metadata";
import { listingSeo, normalizeListingQuery, type ListingQuery } from "@/lib/seo/listing-url";
import { getSiteUrl } from "@/lib/site-url";

export async function generateMetadata({ searchParams }: { searchParams: Promise<ListingQuery> }): Promise<Metadata> {
  const seo = listingSeo("/products", await searchParams);
  return {
    ...publicPageMetadata({
      title: seo.page > 1 ? `All Jewellery – Page ${seo.page}` : "All Jewellery",
      description: "Browse earrings, rings, necklaces, bracelets and bangles for everyday wear and gifting at VIDYORA.",
      path: seo.path,
    }),
    ...(seo.robots ? { robots: seo.robots } : {}),
  };
}

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<ListingQuery>;
}) {
  const query = await searchParams;
  const params = normalizeListingQuery(query);
  const seo = listingSeo("/products", query);
  const [facets, listPage] = await Promise.all([
    getProductFacets(),
    fetchProductListPage(params, seo.page),
  ]);
  if (seo.page > 1 && listPage.items.length === 0) notFound();

  const title = getListingTitle(params);
  const siteUrl = getSiteUrl();
  const breadcrumbLd = generateBreadcrumbStructuredData([
    { name: "Home", url: siteUrl },
    { name: title, url: `${siteUrl}/products` },
  ]);
  const itemListLd = generateItemListStructuredData({
    name: title,
    description: "Browse jewellery on VIDYORA",
    url: seo.path,
    items: listPage.items.map((item) => ({
      name: item.name,
      url: `/products/${item.slug}`,
      image: item.thumbnail || item.images[0] || null,
    })),
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemListLd) }}
      />

      <nav className="mb-3 text-xs text-neutral-500 sm:mb-4 sm:text-sm" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-[#8b2e2e]">
          Home
        </Link>
        <span className="mx-2">›</span>
        <span className="text-neutral-800">{title}</span>
      </nav>

      <h1 className="mb-4 font-serif text-3xl leading-tight text-brand sm:mb-6 sm:text-4xl">
        {title}{" "}
        <span className="mt-1 block font-sans text-sm text-neutral-600 sm:mt-0 sm:inline sm:text-lg sm:text-neutral-400">
          ({listPage.total.toLocaleString("en-IN")} results)
        </span>
      </h1>

      <Suspense fallback={<div className="mb-8 h-11 animate-pulse rounded-full bg-neutral-100" />}>
        <TanishqFilterBar facets={facets} total={listPage.total} />
      </Suspense>

      <ProductGrid searchParams={Promise.resolve(params)} initialResult={listPage} path="/products" query={query} />
    </div>
  );
}
