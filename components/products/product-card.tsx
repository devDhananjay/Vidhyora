"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { Eye, GitCompareArrows, Sparkles } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { ProductFavoriteButton } from "@/components/products/product-favorite-button";
import { QuickViewDialog } from "@/components/products/quick-view-dialog";
import { useCompare } from "@/components/products/compare-context";
import {
  ProductCardQuickAdd,
  type CardVariantOption,
} from "@/components/products/product-card-quick-add";
import type { CartPlpLine } from "@/actions/cart/get-cart";
import { isVideoUrl } from "@/lib/media/is-video-url";
import {
  productBadgeLabel,
  type ProductCardBadge,
} from "@/lib/products/product-badges";

type ProductCardProps = {
  product: {
    id: string;
    name: string;
    slug: string;
    brand: string;
    basePrice: number;
    compareAtPrice: number | null;
    thumbnail: string | null;
    images?: string[];
    /** @deprecated prefer `badge` — kept for older call sites */
    isBestSeller?: boolean;
    badge?: ProductCardBadge | null;
    metalLabel?: string | null;
    variants?: CardVariantOption[];
  };
  isInWishlist?: boolean;
  cartLines?: CartPlpLine[];
};

function hasValidImage(src: string | null | undefined) {
  if (!src) return false;
  if (src.includes("placeholder")) return false;
  if (isVideoUrl(src)) return false;
  return true;
}

function galleryFor(product: ProductCardProps["product"]) {
  if (product.images && product.images.length > 0) {
    return product.images.filter((src) => hasValidImage(src));
  }
  return hasValidImage(product.thumbnail) && product.thumbnail
    ? [product.thumbnail]
    : [];
}

export function ProductCard({
  product,
  isInWishlist = false,
  cartLines = [],
}: ProductCardProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const discount = product.compareAtPrice
    ? Math.round(
        ((product.compareAtPrice - product.basePrice) /
          product.compareAtPrice) *
          100,
      )
    : 0;

  const availableStock = (product.variants ?? []).reduce(
    (sum, variant) => sum + Math.max(0, variant.stock),
    0,
  );
  // < 3 → Only N left!; < 5 → Running low (Only takes priority)
  const stockUrgency =
    availableStock > 0 && availableStock < 3
      ? `Only ${availableStock} left!`
      : availableStock > 0 && availableStock < 5
        ? "Running low"
        : null;

  const badge: ProductCardBadge | null =
    product.badge ?? (product.isBestSeller ? "BESTSELLERS" : null);

  const gallery = galleryFor(product);
  const [index, setIndex] = useState(0);
  const [hovering, setHovering] = useState(false);
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  const { isCompared, toggleCompare } = useCompare();
  const compared = isCompared(product.id);

  // Keep listing filters (category, sort) but never carry an existing from=.
  // On a product page the current URL is not a listing. Encoding it makes every
  // related link a new unique URL, so crawlers loop and egress blows up.
  const params = new URLSearchParams(searchParams?.toString() || "");
  params.delete("from");
  const onProductDetail = pathname.startsWith("/products/");
  const listingQuery = onProductDetail ? "" : params.toString();
  const fromPath = onProductDetail
    ? ""
    : listingQuery
      ? `${pathname}?${listingQuery}`
      : pathname;
  const productHref = fromPath
    ? `/products/${product.slug}?from=${encodeURIComponent(fromPath)}`
    : `/products/${product.slug}`;

  useEffect(() => {
    if (!hovering || gallery.length < 2) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % gallery.length);
    }, 850);
    return () => window.clearInterval(timer);
  }, [hovering, gallery.length]);

  useEffect(() => {
    if (!hovering) setIndex(0);
  }, [hovering]);

  return (
    <div
      className="group min-w-0 max-sm:rounded-2xl max-sm:border max-sm:border-border/65 max-sm:bg-white"
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
    >
      <div className="relative aspect-square overflow-hidden rounded-t-[15px] bg-[#eef3f2] transition duration-500 ease-out sm:rounded-2xl sm:group-hover:-translate-y-1.5 sm:group-hover:shadow-[0_18px_40px_rgba(43,26,22,0.16)]">
        <Link href={productHref} className="absolute inset-0">
          {gallery.length > 0 ? (
            <div
              className="flex h-full transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ transform: `translateX(-${index * 100}%)` }}
            >
              {gallery.map((src) => (
                <div key={src} className="relative h-full min-w-full">
                  <Image
                    src={src}
                    alt={product.name}
                    fill
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                    sizes="(max-width: 768px) 50vw, 25vw"
                    unoptimized={src.startsWith("/uploads/")}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="flex size-full items-center justify-center font-serif text-neutral-400">
              VIDYORA
            </div>
          )}
          <div className="pointer-events-none absolute inset-0 bg-black/0 transition duration-500 group-hover:bg-black/10" />
        </Link>

        {badge ? (
          <span className="pointer-events-none absolute left-0 top-0 z-20 inline-flex max-w-[calc(100%-3rem)] items-center gap-1 rounded-br-xl bg-gradient-to-r from-[#8b2e2e] via-[#a34444] to-[#c5a46e] px-2 py-1 text-[9px] font-semibold tracking-wide text-white uppercase shadow-sm sm:max-w-none sm:px-2.5 sm:text-[10px]">
            <Sparkles className="size-2.5 shrink-0" strokeWidth={2.2} />
            {productBadgeLabel(badge)}
          </span>
        ) : null}

        {gallery.length > 1 && hovering ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center gap-1">
            {gallery.map((src, dot) => (
              <span
                key={src}
                className={`h-1 rounded-full transition-all duration-300 ${
                  dot === index ? "w-4 bg-white" : "w-1.5 bg-white/50"
                }`}
              />
            ))}
          </div>
        ) : null}

        <ProductFavoriteButton
          productId={product.id}
          isInWishlist={isInWishlist}
        />

        <div className="absolute top-14 right-3 z-10 hidden flex-col gap-1.5 opacity-0 transition-opacity sm:flex sm:group-hover:opacity-100 sm:focus-within:opacity-100">
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setQuickViewOpen(true);
            }}
            aria-label={`Quick view ${product.name}`}
            title="Quick View"
            className="flex size-9 items-center justify-center rounded-full bg-white text-[#2b1a16] shadow-[0_2px_10px_rgba(0,0,0,0.16)] transition hover:scale-105 hover:text-[#8b2e2e] sm:size-8"
          >
            <Eye className="size-4" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              toggleCompare({
                id: product.id,
                slug: product.slug,
                name: product.name,
                price: product.basePrice,
                image: gallery[0] ?? null,
              });
            }}
            aria-label={
              compared
                ? `Remove ${product.name} from compare`
                : `Compare ${product.name}`
            }
            aria-pressed={compared}
            title={compared ? "In compare tray" : "Compare product"}
            className={`flex size-9 items-center justify-center rounded-full shadow-[0_2px_10px_rgba(0,0,0,0.16)] transition hover:scale-105 sm:size-8 ${
              compared
                ? "bg-[#8b2e2e] text-white"
                : "bg-white text-[#2b1a16] hover:text-[#8b2e2e]"
            }`}
          >
            <GitCompareArrows className="size-4" strokeWidth={1.8} />
          </button>
        </div>
      </div>

      <div className="p-2.5 sm:px-0 sm:pt-3 sm:pb-0">
        <Link href={productHref} className="block">
          <h3 className="line-clamp-2 min-h-9 text-sm leading-[1.125rem] wrap-anywhere text-neutral-800 transition-colors duration-300 group-hover:text-brand sm:line-clamp-1 sm:min-h-0 sm:leading-normal">
            {product.name}
          </h3>
          {product.metalLabel ? (
            <p className="mt-1 line-clamp-1 text-[11px] tracking-wide text-neutral-500 uppercase">
              {product.metalLabel}
            </p>
          ) : null}
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-sm font-semibold text-brand">
              {formatCurrency(product.basePrice)}
            </span>
            {product.compareAtPrice ? (
              <span className="text-xs text-neutral-400 line-through">
                {formatCurrency(product.compareAtPrice)}
              </span>
            ) : null}
          </div>
          {discount > 0 || stockUrgency ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              {discount > 0 ? (
                <span className="inline-flex w-fit rounded-md bg-[#f6ead7] px-2 py-1 text-[11px] text-[#8b2e2e]">
                  Save {discount}% instantly
                </span>
              ) : null}
              {stockUrgency ? (
                <span className="text-[11px] text-[#8b2e2e]">
                  {stockUrgency}
                </span>
              ) : null}
            </div>
          ) : null}
        </Link>

        {product.variants && product.variants.length > 0 ? (
          <ProductCardQuickAdd
            productId={product.id}
            productName={product.name}
            variants={product.variants}
            cartLines={cartLines.filter((line) => line.productId === product.id)}
          />
        ) : null}
      </div>

      {quickViewOpen ? (
        <QuickViewDialog
          slug={product.slug}
          productName={product.name}
          open={quickViewOpen}
          onOpenChange={setQuickViewOpen}
        />
      ) : null}
    </div>
  );
}
