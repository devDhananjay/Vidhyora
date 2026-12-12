"use client";

import { useEffect, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Loader2, ShieldCheck, ShoppingBag, Sparkles, Zap } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { addToCart } from "@/actions/cart/add-to-cart";
import { buyNow } from "@/actions/cart/buy-now";
import { appAlert } from "@/components/shared/app-dialog";
import { openCartDrawer } from "@/lib/cart/open-cart-drawer";
import { cn, formatCurrency } from "@/lib/utils";

type QuickViewPayload = {
  id: string;
  name: string;
  slug: string;
  brand: string;
  categoryName: string;
  shortDescription: string | null;
  basePrice: number;
  compareAtPrice: number | null;
  images: string[];
  materialLabel: string | null;
  isCertified: boolean;
  policy: {
    returnAllowed: boolean;
    returnWindowDays: number;
    warrantyAvailable: boolean;
    warrantyMonths: number;
  } | null;
  variants: Array<{
    id: string;
    sku: string;
    price: number;
    compareAtPrice: number | null;
    availableStock: number;
    weight: number | null;
    label: string;
  }>;
};

type QuickViewDialogProps = {
  slug: string;
  productName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function QuickViewDialog({
  slug,
  productName,
  open,
  onOpenChange,
}: QuickViewDialogProps) {
  const router = useRouter();
  const [data, setData] = useState<QuickViewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeImage, setActiveImage] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState<string>("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/products/quick-view?slug=${encodeURIComponent(slug)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load preview");
        return (await res.json()) as QuickViewPayload;
      })
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        setActiveImage(0);
        const firstInStock =
          payload.variants.find((v) => v.availableStock > 0) ||
          payload.variants[0];
        setSelectedVariantId(firstInStock?.id || "");
      })
      .catch(() => {
        if (!cancelled) setError("Could not load product preview.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, slug]);

  const selectedVariant =
    data?.variants.find((v) => v.id === selectedVariantId) ||
    data?.variants[0];
  const price = selectedVariant?.price ?? data?.basePrice ?? 0;
  const compareAt = selectedVariant?.compareAtPrice ?? data?.compareAtPrice ?? null;
  const discount =
    compareAt && compareAt > price
      ? Math.round(((compareAt - price) / compareAt) * 100)
      : 0;
  const inStock = (selectedVariant?.availableStock ?? 0) > 0;

  function handleAddToCart() {
    if (!data || !selectedVariant || !inStock) return;
    startTransition(async () => {
      const formData = new FormData();
      formData.append("productId", data.id);
      formData.append("variantId", selectedVariant.id);
      formData.append("quantity", "1");
      const res = await addToCart(formData);
      if (!res.success) {
        await appAlert(res.error || "Could not add to bag", { variant: "error" });
        return;
      }
      onOpenChange(false);
      openCartDrawer();
      router.refresh();
    });
  }

  function handleBuyNow() {
    if (!data || !selectedVariant || !inStock) return;
    startTransition(async () => {
      const formData = new FormData();
      formData.append("productId", data.id);
      formData.append("variantId", selectedVariant.id);
      formData.append("quantity", "1");
      const res = await buyNow(formData);
      if (!res.success) {
        await appAlert(res.error || "Could not start checkout", { variant: "error" });
        return;
      }
      onOpenChange(false);
      router.push(res.data.checkoutUrl);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl overflow-hidden rounded-[24px] border-[#ead9c4] p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>{productName}</DialogTitle>
          <DialogDescription>Quick product preview</DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex min-h-[340px] items-center justify-center gap-2 text-sm text-neutral-500">
            <Loader2 className="size-5 animate-spin text-[#8b2e2e]" />
            Loading preview…
          </div>
        ) : error || !data ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="text-sm text-neutral-600">{error || "Product unavailable"}</p>
            <Link
              href={`/products/${slug}`}
              onClick={() => onOpenChange(false)}
              className="rounded-full bg-[#8b2e2e] px-5 py-2 text-xs font-medium text-white"
            >
              Open product page
            </Link>
          </div>
        ) : (
          <div className="grid md:grid-cols-2">
            <div className="bg-[#faf8f6] p-4">
              <div className="relative aspect-square overflow-hidden rounded-2xl bg-[#eef3f2]">
                {data.images[activeImage] ? (
                  <Image
                    src={data.images[activeImage]}
                    alt={data.name}
                    fill
                    className="object-cover"
                    sizes="(max-width: 768px) 100vw, 380px"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center font-serif text-xl text-neutral-400">
                    VIDYORA
                  </div>
                )}
                {discount > 0 ? (
                  <span className="absolute left-3 top-3 rounded-full bg-[#8b2e2e] px-2.5 py-1 text-[10px] font-semibold text-white">
                    {discount}% OFF
                  </span>
                ) : null}
              </div>

              {data.images.length > 1 ? (
                <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                  {data.images.map((url, idx) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => setActiveImage(idx)}
                      className={cn(
                        "relative size-14 shrink-0 overflow-hidden rounded-xl border-2 transition",
                        idx === activeImage
                          ? "border-[#8b2e2e]"
                          : "border-transparent opacity-70 hover:opacity-100",
                      )}
                      aria-label={`View image ${idx + 1}`}
                    >
                      <Image src={url} alt="" fill className="object-cover" sizes="56px" />
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="flex flex-col justify-between p-6">
              <div className="space-y-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-medium tracking-[0.18em] text-[#8b2e2e] uppercase">
                      {data.brand}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#f6ebe8] px-2 py-0.5 text-[10px] font-medium text-[#8b2e2e]">
                      <Sparkles className="size-2.5" />
                      {data.materialLabel || data.categoryName}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-serif text-2xl text-neutral-900">
                    {data.name}
                  </h3>
                </div>

                <div className="flex items-baseline gap-2.5">
                  <span className="font-serif text-2xl text-[#8b2e2e]">
                    {formatCurrency(price)}
                  </span>
                  {compareAt && compareAt > price ? (
                    <span className="text-sm text-neutral-400 line-through">
                      {formatCurrency(compareAt)}
                    </span>
                  ) : null}
                </div>

                {data.shortDescription ? (
                  <p className="line-clamp-3 text-sm leading-relaxed text-neutral-600">
                    {data.shortDescription}
                  </p>
                ) : null}

                {data.variants.length > 1 ? (
                  <div>
                    <p className="mb-2 text-xs font-medium text-neutral-700">
                      Select option
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {data.variants.map((variant) => {
                        const active = variant.id === selectedVariant?.id;
                        const ok = variant.availableStock > 0;
                        return (
                          <button
                            key={variant.id}
                            type="button"
                            disabled={!ok}
                            onClick={() => setSelectedVariantId(variant.id)}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs transition",
                              active
                                ? "border-[#8b2e2e] bg-[#8b2e2e]/10 font-medium text-[#8b2e2e]"
                                : ok
                                  ? "border-neutral-200 hover:border-[#8b2e2e]/50"
                                  : "cursor-not-allowed opacity-45 line-through",
                            )}
                          >
                            {variant.label}
                            {active ? <Check className="size-3" /> : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-3 text-xs text-neutral-600">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="size-3.5 text-[#2f6b4f]" />
                    {inStock
                      ? `${selectedVariant?.availableStock} in stock`
                      : "Out of stock"}
                  </span>
                  {data.policy?.returnAllowed ? (
                    <span>· {data.policy.returnWindowDays}-day returns</span>
                  ) : null}
                  {data.isCertified ? <span>· Certified</span> : null}
                </div>
              </div>

              <div className="mt-6 space-y-2.5">
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={pending || !inStock}
                    onClick={handleAddToCart}
                    className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#8b2e2e] px-4 text-sm font-medium text-white transition hover:bg-[#7a2727] disabled:opacity-50"
                  >
                    <ShoppingBag className="size-4" />
                    {inStock ? "Add to bag" : "Sold out"}
                  </button>
                  <button
                    type="button"
                    disabled={pending || !inStock}
                    onClick={handleBuyNow}
                    className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full border-2 border-[#8b2e2e] bg-white px-4 text-sm font-semibold text-[#8b2e2e] transition hover:bg-[#8b2e2e] hover:text-white disabled:opacity-50"
                  >
                    <Zap className="size-4" />
                    Buy now
                  </button>
                </div>
                <Link
                  href={`/products/${data.slug}`}
                  onClick={() => onOpenChange(false)}
                  className="inline-flex w-full items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-[#8b2e2e] hover:underline"
                >
                  View full details &amp; virtual try-on
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
