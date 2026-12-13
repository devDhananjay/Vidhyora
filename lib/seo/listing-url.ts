import type { ProductListParams } from "@/lib/products/product-query";

export type ListingQuery = Record<string, string | string[] | undefined>;

export function normalizeListingQuery(query: ListingQuery): ProductListParams & Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(query).map(([key, value]) => [
    key, Array.isArray(value) ? value[0] : value,
  ]));
}

export function listingPageNumber(value?: string) {
  if (!value || !/^[1-9]\d{0,6}$/.test(value)) return 1;
  return Number(value);
}

export function isFilteredListing(query: ListingQuery) {
  return Object.keys(query).some((key) => (
    key !== "page" && !/^utm_/i.test(key) && !["gclid", "fbclid", "msclkid"].includes(key)
  ));
}

export function listingHref(path: string, page: number, query: ListingQuery = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(normalizeListingQuery(query))) {
    if (key !== "page" && value) params.set(key, value);
  }
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

export function listingSeo(path: string, query: ListingQuery) {
  const filtered = isFilteredListing(query);
  const page = listingPageNumber(normalizeListingQuery(query).page);
  const invalidPage = query.page !== undefined && (
    typeof query.page !== "string" || query.page !== String(page)
  );
  return {
    page,
    path: listingHref(path, filtered ? 1 : page),
    robots: filtered || invalidPage ? { index: false, follow: true } : undefined,
  };
}
