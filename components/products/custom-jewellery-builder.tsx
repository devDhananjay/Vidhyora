"use client";

import { useState, useTransition } from "react";
import { Sparkles, ShoppingBag, Clock } from "lucide-react";
import {
  addCustomizedToCart,
  type CustomizationSpecView,
} from "@/actions/products/customization";
import { openCartDrawer } from "@/lib/cart/open-cart-drawer";
import { showActionToast } from "@/components/shared/action-toast";
import { appAlert } from "@/components/shared/app-dialog";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";

const BIRTHSTONE_OPTIONS = [
  "Garnet",
  "Amethyst",
  "Aquamarine",
  "Clear Crystal",
  "Emerald",
  "Pearl",
  "Ruby",
  "Peridot",
  "Sapphire",
  "Opal",
  "Citrine",
  "Turquoise",
];

export function CustomJewelleryBuilder({
  spec,
  variantId,
  productName,
}: {
  spec: CustomizationSpecView;
  variantId: string;
  productName: string;
}) {
  const [engravingText, setEngravingText] = useState("");
  const [initials, setInitials] = useState("");
  const [birthstone, setBirthstone] = useState("");
  const [chainLength, setChainLength] = useState(spec.chainLengths[0] ?? "");
  const [finish, setFinish] = useState(spec.finishes[0] ?? "");
  const [pending, startTransition] = useTransition();

  function handleAdd() {
    startTransition(async () => {
      const res = await addCustomizedToCart({
        productId: spec.productId,
        variantId,
        engravingText: engravingText.trim() || undefined,
        initials: initials.trim() || undefined,
        birthstone: birthstone || undefined,
        chainLength: chainLength || undefined,
        finish: finish || undefined,
      });

      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }

      openCartDrawer();
      showActionToast({
        message: `Personalized ${productName} added to bag`,
        href: "/cart",
        linkLabel: "View bag →",
      });
    });
  }

  return (
    <div className="mt-6 rounded-2xl border border-[#e5d9cc] bg-[#faf8f6] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8b2e2e] uppercase">
          <Sparkles className="size-3.5" />
          Personalize This Piece
        </span>
        {spec.extraPrice > 0 ? (
          <span className="text-xs font-semibold text-[#2b1a16]">
            +{formatCurrency(spec.extraPrice)} crafting fee
          </span>
        ) : (
          <span className="text-xs font-medium text-emerald-700">
            Complimentary customization
          </span>
        )}
      </div>

      <div className="mt-4 space-y-3">
        {spec.allowEngraving ? (
          <div>
            <label className="mb-1 flex justify-between text-xs font-medium text-neutral-700">
              <span>Custom Engraving</span>
              <span className="text-neutral-500">
                {engravingText.length}/{spec.maxEngravingChars}
              </span>
            </label>
            <input
              type="text"
              maxLength={spec.maxEngravingChars}
              value={engravingText}
              onChange={(e) => setEngravingText(e.target.value)}
              placeholder="Name, date, or special word"
              className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
            />
          </div>
        ) : null}

        {spec.allowInitials ? (
          <div>
            <label className="mb-1 block text-xs font-medium text-neutral-700">
              Monogram Initials (max 4 letters)
            </label>
            <input
              type="text"
              maxLength={4}
              value={initials}
              onChange={(e) => setInitials(e.target.value.toUpperCase())}
              placeholder="e.g. A&R"
              className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm uppercase"
            />
          </div>
        ) : null}

        {spec.allowBirthstone ? (
          <div>
            <label className="mb-1 block text-xs font-medium text-neutral-700">
              Birthstone Accent
            </label>
            <select
              value={birthstone}
              onChange={(e) => setBirthstone(e.target.value)}
              className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
            >
              <option value="">None selected</option>
              {BIRTHSTONE_OPTIONS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {spec.allowChainLength && spec.chainLengths.length > 0 ? (
          <div>
            <label className="mb-1 block text-xs font-medium text-neutral-700">
              Chain Length
            </label>
            <div className="flex flex-wrap gap-1.5">
              {spec.chainLengths.map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => setChainLength(len)}
                  className={`rounded-full border px-3 py-1 text-xs ${
                    chainLength === len
                      ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                      : "border-neutral-200 bg-white"
                  }`}
                >
                  {len}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {spec.finishes.length > 0 ? (
          <div>
            <label className="mb-1 block text-xs font-medium text-neutral-700">
              Plating Finish
            </label>
            <div className="flex flex-wrap gap-1.5">
              {spec.finishes.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFinish(f)}
                  className={`rounded-full border px-3 py-1 text-xs ${
                    finish === f
                      ? "border-[#2b1a16] bg-[#2b1a16] text-white"
                      : "border-neutral-200 bg-white"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {(engravingText || initials) && (
        <div className="mt-4 rounded-xl border border-[#e5d9cc] bg-white px-4 py-3 text-center">
          <p className="text-[10px] tracking-wider text-neutral-500 uppercase">
            Live Preview
          </p>
          <p className="mt-1 font-serif text-xl italic text-[#8b2e2e]">
            {engravingText || initials}
          </p>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-600">
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3.5 text-[#8b2e2e]" />
          Craft lead time: ~{spec.leadTimeDays} days
        </span>
        {spec.nonReturnable ? (
          <span>Custom-crafted pieces are non-returnable unless damaged</span>
        ) : null}
      </div>

      <Button
        type="button"
        disabled={pending}
        onClick={handleAdd}
        className="mt-4 w-full rounded-full bg-[#2b1a16] text-white hover:bg-[#8b2e2e]"
      >
        <ShoppingBag className="mr-2 size-4" />
        Add Personalized Piece to Bag
      </Button>
    </div>
  );
}
