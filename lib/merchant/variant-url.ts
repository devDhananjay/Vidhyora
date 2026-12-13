export function merchantVariantUrl(slug: string, sku?: string) {
  return `/products/${encodeURIComponent(slug)}${sku ? `?variant=${encodeURIComponent(sku)}` : ""}`;
}
