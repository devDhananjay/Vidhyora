"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { RefreshCw, Share2, ShoppingBag, Sparkles } from "lucide-react";
import type { LookPiece, ShopLookView } from "@/actions/looks/manage-looks";
import { addStylistBundleToCart } from "@/actions/stylist/stylist-actions";
import { openCartDrawer } from "@/lib/cart/open-cart-drawer";
import { showActionToast } from "@/components/shared/action-toast";
import { appAlert } from "@/components/shared/app-dialog";
import { Button } from "@/components/ui/button";
import { bundleDiscountPaise } from "@/lib/cart/line-pricing";
import { formatCurrency } from "@/lib/utils";

export function ShopTheLookClient({
  looks,
  swapPool,
}: {
  looks: ShopLookView[];
  swapPool: LookPiece[];
}) {
  const [lookState, setLookState] = useState<ShopLookView[]>(looks);
  const [pending, startTransition] = useTransition();

  function swapPiece(lookId: string, pieceIndex: number, newProductId: string) {
    const replacement = swapPool.find((p) => p.productId === newProductId);
    if (!replacement) return;
    setLookState((prev) =>
      prev.map((look) => {
        if (look.id !== lookId) return look;
        const nextPieces = [...look.pieces];
        nextPieces[pieceIndex] = replacement;
        return { ...look, pieces: nextPieces };
      }),
    );
  }

  function setOfferPercent(look: ShopLookView) {
    const original = looks.find((entry) => entry.id === look.id);
    const selected = new Set(look.pieces.map(({ productId }) => productId));
    return original?.pieces.every(({ productId }) => selected.has(productId))
      ? original.bundleDiscountPercent
      : 0;
  }

  function handleAddLook(look: ShopLookView) {
    startTransition(async () => {
      const res = await addStylistBundleToCart(
        look.pieces.map((p) => ({
          productId: p.productId,
          variantId: p.variantId,
        })),
        setOfferPercent(look) > 0 ? look.id : undefined,
      );
      if (res.success) {
        openCartDrawer();
        showActionToast({
          message: `Added ${res.data.addedCount} pieces from "${look.title}"`,
          href: "/cart",
          linkLabel: "View bag →",
        });
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  async function handleShare(look: ShopLookView) {
    const url = `${window.location.origin}/looks#${look.slug}`;
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      showActionToast({
        message: "Look link copied to clipboard",
        href: `/looks#${look.slug}`,
        linkLabel: "View look",
      });
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8 md:py-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f6ebe8] px-3 py-1 text-[11px] font-semibold tracking-wider text-[#8b2e2e] uppercase">
            <Sparkles className="size-3.5" />
            Shop the Look
          </span>
          <h1 className="mt-3 font-serif text-3xl text-[#2b1a16] md:text-4xl">
            Complete Jewellery Combinations
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-neutral-600">
            Curated layered pairings built from live Vidyora stock. Swap any piece to
            customize the set and add the full look to your bag in one click.
          </p>
        </div>
        <Link
          href="/ai-stylist"
          className="text-xs font-semibold text-[#8b2e2e] hover:underline"
        >
          Customize for your outfit in AI Stylist →
        </Link>
      </div>

      {lookState.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#e5d9cc] bg-white p-12 text-center">
          <p className="font-medium text-[#2b1a16]">
            Curated looks are loading as inventory updates
          </p>
          <p className="mt-1 text-sm text-neutral-500">
            Browse all jewellery pieces or create a custom pairing in Vidyora AI Stylist.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {lookState.map((look) => {
            const subtotal = look.pieces.reduce((sum, p) => sum + p.price, 0);
            const offerPercent = setOfferPercent(look);
            const discountAmount = bundleDiscountPaise(Math.round(subtotal * 100), offerPercent) / 100;
            const total = Math.max(0, subtotal - discountAmount);

            return (
              <section
                key={look.id}
                id={look.slug}
                className="rounded-3xl border border-[#e5d9cc] bg-white p-6 shadow-sm md:p-8"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-100 pb-5">
                  <div>
                    <span className="text-[11px] font-semibold tracking-wider text-[#8b2e2e] uppercase">
                      {look.occasion}
                      {offerPercent > 0
                        ? ` · ${offerPercent}% Set Offer`
                        : ""}
                    </span>
                    <h2 className="mt-1 font-serif text-2xl text-[#2b1a16]">
                      {look.title}
                    </h2>
                    <p className="mt-1 text-sm text-neutral-600">{look.subtitle}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleShare(look)}
                    >
                      <Share2 className="mr-1.5 size-3.5" />
                      Share
                    </Button>
                  </div>
                </div>

                <div className="mt-6 grid gap-4 md:grid-cols-3">
                  {look.pieces.map((piece, idx) => (
                    <div
                      key={`${look.id}-${piece.productId}-${idx}`}
                      className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-[#faf8f6] p-4"
                    >
                      <div>
                        <Link
                          href={`/products/${piece.slug}`}
                          className="flex gap-3"
                        >
                          <div className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-white">
                            {piece.image ? (
                              <Image
                                src={piece.image}
                                alt={piece.name}
                                fill
                                className="object-cover"
                              />
                            ) : null}
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-[#8b2e2e] uppercase">
                              {piece.categoryName}
                            </p>
                            <h3 className="line-clamp-2 text-sm font-semibold text-[#2b1a16]">
                              {piece.name}
                            </h3>
                            <p className="mt-1 text-sm font-bold text-[#8b2e2e]">
                              {formatCurrency(piece.price)}
                            </p>
                          </div>
                        </Link>
                      </div>

                      {swapPool.length > 1 ? (
                        <div className="mt-3 border-t border-neutral-200/70 pt-3">
                          <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-neutral-500">
                            <RefreshCw className="size-3" />
                            Swap this piece:
                          </label>
                          <select
                            value={piece.productId}
                            onChange={(e) =>
                              swapPiece(look.id, idx, e.target.value)
                            }
                            className="h-8 w-full rounded-lg border border-neutral-200 bg-white px-2 text-xs text-[#2b1a16]"
                          >
                            {swapPool.map((opt) => (
                              <option key={opt.productId} value={opt.productId}>
                                {opt.name} ({formatCurrency(opt.price)})
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#faf4f0] px-5 py-4">
                  <div>
                    <p className="text-xs text-neutral-600">
                      Complete {look.pieces.length}-Piece Look Total
                    </p>
                    <div className="flex items-baseline gap-2">
                      <span className="font-serif text-2xl font-semibold text-[#8b2e2e]">
                        {formatCurrency(total)}
                      </span>
                      {discountAmount > 0 ? (
                        <span className="text-xs text-neutral-500 line-through">
                          {formatCurrency(subtotal)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <Button
                    type="button"
                    disabled={pending}
                    onClick={() => handleAddLook(look)}
                    className="rounded-full bg-[#2b1a16] px-6 text-white hover:bg-[#8b2e2e]"
                  >
                    <ShoppingBag className="mr-2 size-4" />
                    Add Complete Look to Bag
                  </Button>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
