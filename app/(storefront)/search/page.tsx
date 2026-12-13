import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import prisma from "@/lib/prisma";
import { SearchImpression } from "@/components/search/search-impression";
import { ProductGrid } from "@/components/products/product-grid";
import { ProductCard } from "@/components/products/product-card";
import { TanishqFilterBar } from "@/components/products/tanishq-filter-bar";
import { ProductListingSkeleton } from "@/components/products/product-listing-skeleton";
import {
  buildProductWhere,
} from "@/lib/products/product-query";
import { getProductFacets } from "@/lib/products/product-facets";
import { parseNaturalLanguageQuery } from "@/lib/search/nl-parser";
import { getInStockHomepageCatalog } from "@/lib/products/homepage-products";
import {
  getProductBadgeSets,
  imageUrlsForProduct,
  jewelleryCardMeta,
  mapCardVariants,
  resolveProductBadge,
} from "@/lib/products/product-card-data";
import { getCartLinesForPlp } from "@/actions/cart/get-cart";
import { normalizeListingQuery, type ListingQuery } from "@/lib/seo/listing-url";
import { getWishlistProductIds } from "@/actions/wishlist/manage-wishlist";

export const metadata: Metadata = {
  title: "Search Jewellery",
  description:
    "Search anti tarnish stainless steel jewellery on VIDYORA — necklaces, rings, earrings, bracelets and more.",
  alternates: { canonical: "/search" },
  robots: { index: false, follow: true },
};

const SUGGESTED_SEARCHES = [
  "Gold finish earrings under 500",
  "Office wear jewellery",
  "Daily wear anti-tarnish rings",
  "Gift for wife under 1000",
  "Haldi function jewellery",
  "Wedding jewellery under 2000",
];

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<ListingQuery>;
}) {
  const params = normalizeListingQuery(await searchParams);
  const query = params.q || "";
  const intent = parseNaturalLanguageQuery(query);
  const [total, facets] = await Promise.all([
    prisma.product.count({ where: buildProductWhere(params) }),
    getProductFacets(),
  ]);

  const title = query ? `Search results for “${query}”` : "Search Jewellery";

  const intentHints = [
    intent.item ? `Category: ${intent.item}` : null,
    intent.occasion ? `Occasion: ${intent.occasion}` : null,
    intent.maxPrice != null
      ? `Budget: Under ₹${intent.maxPrice.toLocaleString("en-IN")}`
      : null,
    intent.minPrice != null
      ? `Min: ₹${intent.minPrice.toLocaleString("en-IN")}`
      : null,
    intent.metal ? `Material: ${intent.metal}` : null,
  ].filter(Boolean) as string[];

  let zeroFallback: {
    products: Array<{
      id: string;
      name: string;
      slug: string;
      brand: string;
      basePrice: number;
      compareAtPrice: number | null;
      thumbnail: string | null;
      images: string[];
      badge: ReturnType<typeof resolveProductBadge>;
      metalLabel: string | null;
      variants: ReturnType<typeof mapCardVariants>;
    }>;
    cartLines: Awaited<ReturnType<typeof getCartLinesForPlp>>;
    wishlistIds: string[];
  } | null = null;

  if (total === 0) {
    const [catalog, badgeSets, cartLines, wishlistIds] = await Promise.all([
      getInStockHomepageCatalog(8),
      getProductBadgeSets(),
      getCartLinesForPlp(),
      getWishlistProductIds(),
    ]);
    zeroFallback = {
      products: catalog.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        brand: p.brand,
        basePrice: p.basePrice,
        compareAtPrice: p.compareAtPrice,
        thumbnail: p.thumbnail,
        images: imageUrlsForProduct(p),
        badge: resolveProductBadge(p, badgeSets),
        metalLabel: jewelleryCardMeta(p.attributes).label ?? null,
        variants: mapCardVariants(p.variants),
      })),
      cartLines,
      wishlistIds,
    };
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <SearchImpression query={query} resultCount={total} />
      <h1 className="mb-3 font-serif text-3xl text-brand sm:text-4xl">
        {title}{" "}
        <span className="text-base font-sans text-neutral-400 sm:text-lg">
          ({total.toLocaleString("en-IN")} results)
        </span>
      </h1>

      {intentHints.length > 0 ? (
        <div className="mb-5 flex flex-wrap items-center gap-2 text-xs text-neutral-600">
          <span className="font-medium text-[#8b2e2e]">Smart match:</span>
          {intentHints.map((hint) => (
            <span
              key={hint}
              className="rounded-full border border-[#ead9c4] bg-[#faf8f6] px-3 py-1"
            >
              {hint}
            </span>
          ))}
        </div>
      ) : null}

      <Suspense
        fallback={
          <div className="mb-8 h-11 animate-pulse rounded-full bg-neutral-100" />
        }
      >
        <TanishqFilterBar facets={facets} total={total} />
      </Suspense>

      {total > 0 ? (
        <Suspense fallback={<ProductListingSkeleton />}>
          <ProductGrid searchParams={Promise.resolve(params)} />
        </Suspense>
      ) : (
        <div className="space-y-10">
          <div className="rounded-2xl border border-dashed border-[#ead9c4] bg-[#faf8f6] p-8 text-center">
            <h2 className="font-serif text-2xl text-brand">
              No exact matches{query ? ` for “${query}”` : ""}
            </h2>
            <p className="mt-2 text-sm text-neutral-600">
              Try one of these popular jewellery searches or browse our trending pieces below.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {SUGGESTED_SEARCHES.map((suggestion) => (
                <Link
                  key={suggestion}
                  href={`/search?q=${encodeURIComponent(suggestion)}`}
                  className="rounded-full border border-[#ead9c4] bg-white px-4 py-2 text-xs font-medium text-[#8b2e2e] transition hover:bg-[#f6ebe8]"
                >
                  {suggestion}
                </Link>
              ))}
            </div>
          </div>

          {zeroFallback && zeroFallback.products.length > 0 ? (
            <section>
              <h2 className="mb-6 font-serif text-2xl text-brand">
                Recommended for You
              </h2>
              <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4">
                {zeroFallback.products.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    cartLines={zeroFallback.cartLines}
                    isInWishlist={zeroFallback.wishlistIds.includes(product.id)}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
