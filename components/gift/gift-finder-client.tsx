"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { Gift, Loader2, ShoppingBag, Sparkles } from "lucide-react";
import {
  findPersonalizedGifts,
  type GiftRecommendation,
} from "@/actions/gift/find-gifts";
import { addToCart } from "@/actions/cart/add-to-cart";
import { openCartDrawer } from "@/lib/cart/open-cart-drawer";
import { showActionToast } from "@/components/shared/action-toast";
import { appAlert } from "@/components/shared/app-dialog";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";

import { giftMaterials } from "@/lib/products/catalogue-preferences";
import { merchantVariantUrl } from "@/lib/merchant/variant-url";
import { WishlistButton } from "@/components/wishlist/wishlist-button";
import { sendStorefrontEvent } from "@/lib/analytics/storefront";

const RECIPIENTS = ["Wife", "Mother", "Sister", "Girlfriend", "Friend", "Bridesmaid"];
const OCCASIONS = [
  "Birthday",
  "Anniversary",
  "Wedding",
  "Valentine's Day",
  "Raksha Bandhan",
  "Mother's Day",
  "Festive / Diwali",
];
const TYPES = ["", "Earrings", "Necklaces", "Rings", "Bracelets", "Pendants", "Bangles"];

export function GiftFinderClient() {
  const [recipient, setRecipient] = useState("Wife");
  const [relationship, setRelationship] = useState("Partner");
  const [material, setMaterial] = useState<(typeof giftMaterials)[number]>("Any");
  const [searchedBudget, setSearchedBudget] = useState(1500);
  const [occasion, setOccasion] = useState("Birthday");
  const [maxBudget, setMaxBudget] = useState(1500);
  const [jewelleryType, setJewelleryType] = useState("");
  const [style, setStyle] = useState("Minimal");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [results, setResults] = useState<GiftRecommendation[] | null>(null);
  const [fitsTimeline, setFitsTimeline] = useState(true);
  const [pending, startTransition] = useTransition();

  async function handleSearch() {
    let deliveryDaysWindow: number | undefined;
    if (deliveryDate) {
      const target = new Date(deliveryDate).getTime();
      const diffDays = Math.ceil((target - Date.now()) / (1000 * 60 * 60 * 24));
      if (Number.isFinite(diffDays) && diffDays >= 1) {
        deliveryDaysWindow = Math.min(diffDays, 60);
      } else {
        await appAlert("Choose a future date for the gift.", { variant: "error" });
        return;
      }
    }

    startTransition(async () => {
      const res = await findPersonalizedGifts({
        recipient,
        relationship,
        occasion,
        maxBudget,
        jewelleryType: jewelleryType || undefined,
        style,
        material,
        deliveryDaysWindow,
      });

      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }

      setSearchedBudget(maxBudget);
      setResults(res.data.items);
      sendStorefrontEvent("use_jewellery_tool", { tool_name: "gift-finder" });
      setFitsTimeline(res.data.fitsTimeline);
    });
  }

  function handleGiftAddToBag(item: GiftRecommendation) {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("productId", item.id);
      fd.set("variantId", item.variantId);
      fd.set("quantity", "1");
      fd.set("giftPackaging", "true");
      const res = await addToCart(fd);
      if (res.success) {
        openCartDrawer();
        showActionToast({
          message: `Added ${item.name} with gift packaging`,
          href: "/checkout",
          linkLabel: "Add gift message →",
        });
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8 md:py-12">
      <div className="rounded-3xl border border-[#e5d9cc] bg-white p-6 shadow-sm md:p-8">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f6ebe8] px-3 py-1 text-[11px] font-semibold tracking-wider text-[#8b2e2e] uppercase">
              <Gift className="size-3.5" />
              Smart Gift Finder
            </span>
            <h1 className="font-serif text-3xl text-[#2b1a16]">
              Find the Perfect Jewellery Gift
            </h1>
            <p className="text-sm text-neutral-600">
              Tell us who you&apos;re celebrating and your budget — we&apos;ll recommend real,
              ready-to-ship Vidyora pieces with optional gift wrapping and custom messages at checkout.
            </p>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-neutral-600 uppercase">
                Who is the gift for?
              </label>
              <div className="flex flex-wrap gap-1.5">
                {RECIPIENTS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setRecipient(r);
                    }}
                    className={`rounded-full border px-3 py-1 text-xs transition ${
                      recipient === r
                        ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                        : "border-neutral-200 bg-white text-neutral-700"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="gift-occasion" className="mb-1.5 block text-xs font-semibold text-neutral-600 uppercase">
                  Occasion
                </label>
                <select id="gift-occasion"
                  value={occasion}
                  onChange={(e) => setOccasion(e.target.value)}
                  className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
                >
                  {OCCASIONS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="gift-budget" className="mb-1.5 block text-xs font-semibold text-neutral-600 uppercase">
                  Max Budget (₹)
                </label>
                <input
                  id="gift-budget"
                  type="number"
                  min={200}
                  max={250000}
                  step={100}
                  value={maxBudget}
                  onChange={(e) => setMaxBudget(Number(e.target.value) || 999)}
                  className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="gift-jewellery-type" className="mb-1.5 block text-xs font-semibold text-neutral-600 uppercase">
                  Jewellery Type
                </label>
                <select id="gift-jewellery-type"
                  value={jewelleryType}
                  onChange={(e) => setJewelleryType(e.target.value)}
                  className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
                >
                  {TYPES.map((t) => (
                    <option key={t || "any"} value={t}>
                      {t || "Any Best Match"}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="gift-style" className="mb-1.5 block text-xs font-semibold text-neutral-600 uppercase">
                  Style Preference
                </label>
                <select id="gift-style"
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
                >
                  <option value="Minimal">Minimal &amp; Everyday</option>
                  <option value="Statement">Statement Festive</option>
                  <option value="Traditional">Traditional / Kundan</option>
                  <option value="Modern">Modern Chic</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">Relationship
                <select className="mt-1 block min-h-11 w-full rounded-xl border px-3 text-sm"
                  value={relationship} onChange={(event) => setRelationship(event.target.value)}>
                  {["Partner", "Parent", "Sibling", "Friend", "Colleague", "Other"].map((value) =>
                    <option key={value}>{value}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">Preferred material
                <select className="mt-1 block min-h-11 w-full rounded-xl border px-3 text-sm"
                  value={material} onChange={(event) => setMaterial(event.target.value as typeof material)}>
                  {giftMaterials.map((value) => <option key={value}>{value}</option>)}
                </select>
              </label>
            </div>

            <div>
              <label htmlFor="gift-date" className="mb-1.5 block text-xs font-semibold text-neutral-600 uppercase">
                Needed By Date (Optional)
              </label>
              <input
                id="gift-date"
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
              />
            </div>

            <Button
              type="button"
              disabled={pending}
              onClick={handleSearch}
              className="h-12 w-full rounded-full bg-[#8b2e2e] text-sm font-semibold tracking-wide text-white uppercase hover:bg-[#6e2323]"
            >
              {pending ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Finding Gifts...
                </>
              ) : (
                <>
                  <Gift className="mr-2 size-4" />
                  Show Recommended Gifts
                </>
              )}
            </Button>
          </div>

          <div className="lg:col-span-7">
            {results ? (
              <div className="space-y-4">
                {!fitsTimeline && deliveryDate ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                    No available pieces match the selected dispatch window. Check the product page for delivery to your PIN code.
                  </div>
                ) : null}

                {results.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-neutral-200 p-10 text-center">
                    <p className="font-medium text-[#2b1a16]">
                      No gifts matched under ₹{searchedBudget.toLocaleString("en-IN")}
                    </p>
                    <p className="mt-1 text-xs text-neutral-500">
                      Increase your budget or set Jewellery Type to &ldquo;Any Best Match&rdquo;.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {results.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-4"
                      >
                        <div>
                          <Link href={merchantVariantUrl(item.slug, item.sku)} className="flex gap-3">
                            <div className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-[#faf8f6]">
                              {item.image ? (
                                <Image
                                  src={item.image}
                                  alt={item.name}
                                  fill
                                  className="object-cover"
                                />
                              ) : null}
                            </div>
                            <div className="min-w-0">
                              <p className="text-[11px] font-medium text-[#8b2e2e] uppercase">
                                {item.categoryName}
                              </p>
                              <h3 className="line-clamp-2 text-sm font-semibold text-[#2b1a16]">
                                {item.name}
                              </h3>
                              <p className="mt-1 text-sm font-bold text-[#8b2e2e]">
                                {formatCurrency(item.price)}
                              </p>
                            </div>
                          </Link>
                          <p className="mt-2.5 text-xs text-neutral-600">
                            {item.giftMatchReason}
                          </p>
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-neutral-100 pt-3">
                          <span className="text-[11px] text-neutral-500">
                            Est. {item.estimatedDispatchDays}d to dispatch
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            disabled={pending}
                            onClick={() => handleGiftAddToBag(item)}
                            className="bg-[#2b1a16] text-xs text-white hover:bg-[#8b2e2e]"
                          >
                            <ShoppingBag className="mr-1.5 size-3.5" />
                            Add as Gift
                          </Button>
                          <WishlistButton productId={item.id} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex h-full min-h-[340px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#e5d9cc] bg-[#faf8f6] p-8 text-center">
                <Sparkles className="size-10 text-[#8b2e2e]/60" />
                <h2 className="mt-3 font-serif text-2xl text-[#2b1a16]">
                  Personalized Gifting Concierge
                </h2>
                <p className="mt-2 max-w-md text-sm text-neutral-600">
                  Pick recipient, occasion, and budget on the left. Items added from Gift Finder
                  automatically enable gift packaging so you can add a personal note at checkout.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
