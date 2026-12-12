"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { Camera, Info, ShoppingBag, Sparkles } from "lucide-react";
import { LiveTryOnDialog } from "@/components/products/live-try-on";
import type { TryOnMirrorItem } from "@/actions/seller/tryon-calibration";
import { addToCart } from "@/actions/cart/add-to-cart";
import { openCartDrawer } from "@/lib/cart/open-cart-drawer";
import { showActionToast } from "@/components/shared/action-toast";
import { appAlert } from "@/components/shared/app-dialog";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";

const KIND_TABS: Array<{
  key: "all" | TryOnMirrorItem["jewelleryKind"];
  label: string;
}> = [
  { key: "earring", label: "Earrings (MVP)" },
  { key: "necklace", label: "Necklaces" },
  { key: "ring", label: "Rings" },
  { key: "bangle", label: "Bangles" },
  { key: "nose", label: "Nose Pins" },
  { key: "all", label: "All Eligible" },
];

export function VidyoraMirrorStudio({ items }: { items: TryOnMirrorItem[] }) {
  const [activeKind, setActiveKind] = useState<
    "all" | TryOnMirrorItem["jewelleryKind"]
  >("earring");
  const [selected, setSelected] = useState<TryOnMirrorItem | null>(
    () => items.find((i) => i.jewelleryKind === "earring") || items[0] || null,
  );
  const [tryOnOpen, setTryOnOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const filtered =
    activeKind === "all"
      ? items
      : items.filter((item) => item.jewelleryKind === activeKind);

  const visibleList = filtered.length > 0 ? filtered : items;

  function handleAddToBag(item: TryOnMirrorItem) {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("productId", item.id);
      fd.set("variantId", item.variantId);
      fd.set("quantity", "1");
      const res = await addToCart(fd);
      if (res.success) {
        openCartDrawer();
        showActionToast({
          message: `Added ${item.name} to bag`,
          href: "/cart",
          linkLabel: "View bag →",
        });
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8 md:py-12">
      <div className="rounded-3xl border border-[#e5d9cc] bg-white p-6 shadow-sm md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f6ebe8] px-3 py-1 text-[11px] font-semibold tracking-wider text-[#8b2e2e] uppercase">
              <Sparkles className="size-3.5" />
              Vidyora Mirror
            </span>
            <h1 className="mt-3 font-serif text-3xl text-[#2b1a16]">
              Virtual Jewellery Try-On
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-neutral-600">
              Preview Vidyora earrings, necklaces, rings and bangles with client-side
              face &amp; hand landmark tracking right in your browser. Camera feeds stay private on your device.
            </p>
          </div>
          {selected ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => setTryOnOpen(true)}
                className="rounded-full bg-[#8b2e2e] px-5 text-white hover:bg-[#702222]"
              >
                <Camera className="mr-2 size-4" />
                Launch Mirror for Selected
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => handleAddToBag(selected)}
                className="rounded-full"
              >
                <ShoppingBag className="mr-2 size-4" />
                Add Selected
              </Button>
            </div>
          ) : null}
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
          <Info className="mt-0.5 size-4 shrink-0 text-amber-700" />
          <span>
            Virtual Mirror previews are approximate styling visualizations rendered locally
            on your device and do not guarantee exact physical dimensions. Check product
            measurements &amp; <Link href="/tools/ring-size-calculator" className="font-semibold underline">size calculators</Link> before ordering.
          </span>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          {KIND_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveKind(tab.key)}
              className={`rounded-full border px-4 py-1.5 text-xs font-medium transition ${
                activeKind === tab.key
                  ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                  : "border-neutral-200 bg-white text-neutral-700 hover:border-[#8b2e2e]/50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {visibleList.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-neutral-200 p-10 text-center">
            <p className="font-medium text-[#2b1a16]">
              No active try-on pieces available yet
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Explore our active collections and try on any eligible piece directly from its product page.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {visibleList.map((item) => {
              const isSelected = selected?.id === item.id;
              return (
                <div
                  key={item.id}
                  className={`flex flex-col justify-between rounded-2xl border p-3.5 transition ${
                    isSelected
                      ? "border-[#8b2e2e] bg-[#faf5f2]"
                      : "border-neutral-200 bg-white hover:border-[#8b2e2e]/40"
                  }`}
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(item);
                        setTryOnOpen(true);
                      }}
                      className="relative aspect-square w-full overflow-hidden rounded-xl bg-[#faf8f6]"
                    >
                      <Image
                        src={item.image}
                        alt={item.name}
                        fill
                        className="object-cover transition hover:scale-105"
                      />
                      <span className="absolute bottom-2 left-2 rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-semibold text-[#8b2e2e] uppercase shadow-sm">
                        {item.jewelleryKind}
                      </span>
                    </button>
                    <Link
                      href={`/products/${item.slug}`}
                      className="mt-2.5 block line-clamp-1 text-sm font-semibold text-[#2b1a16] hover:text-[#8b2e2e]"
                    >
                      {item.name}
                    </Link>
                    <p className="mt-0.5 text-sm font-bold text-[#8b2e2e]">
                      {formatCurrency(item.price)}
                    </p>
                  </div>

                  <div className="mt-3 flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setSelected(item);
                        setTryOnOpen(true);
                      }}
                      className="flex-1 bg-[#8b2e2e] text-xs text-white hover:bg-[#702222]"
                    >
                      Try On
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={() => handleAddToBag(item)}
                      className="text-xs"
                    >
                      Bag
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selected ? (
        <LiveTryOnDialog
          open={tryOnOpen}
          onOpenChange={setTryOnOpen}
          productName={selected.name}
          imageUrl={selected.image}
          jewelleryKind={selected.jewelleryKind}
        />
      ) : null}
    </div>
  );
}
