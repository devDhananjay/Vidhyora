import Link from "next/link";
import { getWishlistProductIds } from "@/actions/wishlist/manage-wishlist";
import { getCartLinesForPlp } from "@/actions/cart/get-cart";
import { ProductInfiniteGrid } from "@/components/products/product-infinite-grid";
import {
  fetchProductListPage,
  type ProductListPageResult,
} from "@/lib/products/list-products-page";
import type { ProductListParams } from "@/lib/products/product-query";
import { listingHref, type ListingQuery } from "@/lib/seo/listing-url";

export async function ProductGrid({
  searchParams,
  initialResult,
  path,
  query,
}: {
  searchParams: Promise<ProductListParams>;
  initialResult?: ProductListPageResult;
  path?: string;
  query?: ListingQuery;
}) {
  const params = await searchParams;
  const [result, wishlistIds, cartLines] = await Promise.all([
    initialResult ?? fetchProductListPage(params),
    getWishlistProductIds(),
    getCartLinesForPlp(),
  ]);

  const currentPage = result.page;
  const totalPages = Math.ceil(result.total / result.pageSize);
  const previous = currentPage > 1 ? Math.min(currentPage - 1, Math.max(1, totalPages)) : null;
  const linkClass = "inline-flex min-h-11 items-center rounded-full border border-neutral-300 px-4 text-sm text-brand hover:border-brand";

  return (
    <>
      <ProductInfiniteGrid
        key={JSON.stringify([params, currentPage])}
        initialItems={result.items}
        initialPage={currentPage}
        initialHasMore={result.hasMore}
        total={result.total}
        pageSize={result.pageSize}
        listParams={params}
        wishlistIds={wishlistIds}
        cartLines={cartLines}
      />
      {path && (previous || result.hasMore) ? (
        <nav aria-label="Product pages" className="flex flex-wrap justify-center gap-3 pb-5">
          {previous ? (
            <Link className={linkClass} href={listingHref(path, previous, query)} prefetch={false}>
              Previous page
            </Link>
          ) : null}
          {result.hasMore ? (
            <Link className={linkClass} href={listingHref(path, currentPage + 1, query)} prefetch={false}>
              Next page
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
