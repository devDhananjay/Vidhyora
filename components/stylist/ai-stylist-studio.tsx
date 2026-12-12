"use client";

import { useRef, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Check,
  Loader2,
  RefreshCw,
  Share2,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  addStylistBundleToCart,
  createStylistRecommendation,
  deleteStylistLook,
  type SavedStylistLookSummary,
} from "@/actions/stylist/stylist-actions";
import { addToCart } from "@/actions/cart/add-to-cart";
import type { StylistAnalysisResult } from "@/lib/ai/stylist-engine";
import { openCartDrawer } from "@/lib/cart/open-cart-drawer";
import { appAlert } from "@/components/shared/app-dialog";
import { showActionToast } from "@/components/shared/action-toast";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";

type AiStylistStudioProps = {
  initialHistory: SavedStylistLookSummary[];
  sharedLook?: {
    title: string;
    aiSummary: string | null;
    outfitColor: string | null;
    outfitCategory: string | null;
    preferredMetal: string | null;
    pieces: StylistAnalysisResult["pieces"];
  } | null;
  isSignedIn: boolean;
};

const OUTFIT_COLORS = [
  "Black",
  "Red",
  "Maroon",
  "Yellow",
  "Green",
  "Pink",
  "Blue",
  "Ivory",
  "White",
];

const OCCASIONS = [
  { value: "wedding", label: "Wedding / Bridal" },
  { value: "haldi", label: "Haldi Function" },
  { value: "mehendi", label: "Mehendi / Sangeet" },
  { value: "festive", label: "Festive / Puja" },
  { value: "office", label: "Office & Work" },
  { value: "college", label: "College & Casual" },
  { value: "party", label: "Evening Party" },
  { value: "daily", label: "Everyday Minimal" },
];

const METALS = ["", "Gold Finish", "Rose Gold", "White Gold", "Stainless Steel"];
const TYPES = ["Earrings", "Necklaces", "Rings", "Bangles", "Bracelets", "Pendants"];

export function AiStylistStudio({
  initialHistory,
  sharedLook,
  isSignedIn,
}: AiStylistStudioProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [outfitColor, setOutfitColor] = useState(sharedLook?.outfitColor || "Black");
  const [outfitCategory, setOutfitCategory] = useState(
    sharedLook?.outfitCategory || "Saree",
  );
  const [occasion, setOccasion] = useState("festive");
  const [budget, setBudget] = useState(2500);
  const [preferredMetal, setPreferredMetal] = useState(
    sharedLook?.preferredMetal || "",
  );
  const [selectedTypes, setSelectedTypes] = useState<string[]>([
    "Earrings",
    "Necklaces",
  ]);
  const [stylePreference, setStylePreference] = useState("Elegant Minimal");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | undefined>();
  const [imageMimeType, setImageMimeType] = useState<
    "image/jpeg" | "image/png" | "image/webp" | undefined
  >();
  const [consentGiven, setConsentGiven] = useState(false);

  const [result, setResult] = useState<
    (StylistAnalysisResult & { shareCode?: string | null }) | null
  >(
    sharedLook
      ? {
          detectedOutfitColor: sharedLook.outfitColor || "Curated",
          detectedOutfitCategory: sharedLook.outfitCategory || "Outfit",
          recommendedMetal: sharedLook.preferredMetal || "Gold Finish",
          styleSummary:
            sharedLook.aiSummary ||
            "Shared Vidyora look curated from verified catalogue pieces.",
          usedAiVision: false,
          pieces: sharedLook.pieces,
          totalPrice: sharedLook.pieces.reduce((sum, p) => sum + p.price, 0),
        }
      : null,
  );
  const [history, setHistory] = useState<SavedStylistLookSummary[]>(initialHistory);
  const [pending, startTransition] = useTransition();

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      void appAlert("Please choose an image smaller than 5 MB.", {
        variant: "error",
      });
      return;
    }
    if (
      file.type !== "image/jpeg" &&
      file.type !== "image/png" &&
      file.type !== "image/webp"
    ) {
      void appAlert("Supported formats: JPG, PNG, or WebP.", {
        variant: "error",
      });
      return;
    }

    const mime = file.type;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setPreviewUrl(dataUrl);
      setImageBase64(dataUrl);
      setImageMimeType(mime);
    };
    reader.readAsDataURL(file);
  }

  function clearPhoto() {
    setPreviewUrl(null);
    setImageBase64(undefined);
    setImageMimeType(undefined);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function toggleType(label: string) {
    setSelectedTypes((prev) =>
      prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label],
    );
  }

  function handleGenerate() {
    if (imageBase64 && !consentGiven) {
      void appAlert(
        "Please tick photo consent to analyze your uploaded outfit image, or remove the photo to style by colour and occasion.",
        { variant: "error" },
      );
      return;
    }

    startTransition(async () => {
      const res = await createStylistRecommendation({
        outfitColor,
        outfitCategory,
        occasion,
        budget,
        preferredMetal: preferredMetal || undefined,
        jewelleryTypes: selectedTypes,
        stylePreference,
        imageBase64,
        imageMimeType,
        consentGiven: imageBase64 ? consentGiven : true,
      });

      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }

      setResult(res.data);
      if (isSignedIn && res.data.lookId && res.data.shareCode) {
        setHistory((prev) => [
          {
            id: res.data.lookId!,
            shareCode: res.data.shareCode!,
            title: `${res.data.detectedOutfitColor} ${res.data.detectedOutfitCategory} Look`,
            occasion,
            outfitColor: res.data.detectedOutfitColor,
            outfitCategory: res.data.detectedOutfitCategory,
            preferredMetal: res.data.recommendedMetal,
            aiSummary: res.data.styleSummary,
            totalPrice: res.data.totalPrice,
            productIds: res.data.pieces.map((p) => p.productId),
            createdAt: new Date().toISOString(),
          },
          ...prev.slice(0, 11),
        ]);
      }
    });
  }

  function handleAddPiece(productId: string, variantId: string, name: string) {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("productId", productId);
      fd.set("variantId", variantId);
      fd.set("quantity", "1");
      const res = await addToCart(fd);
      if (res.success) {
        openCartDrawer();
        showActionToast({
          message: `Added ${name} to bag`,
          href: "/cart",
          linkLabel: "View bag →",
        });
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  function handleAddCompleteLook() {
    if (!result || result.pieces.length === 0) return;
    startTransition(async () => {
      const res = await addStylistBundleToCart(
        result.pieces.map((p) => ({
          productId: p.productId,
          variantId: p.variantId,
        })),
      );
      if (res.success) {
        openCartDrawer();
        showActionToast({
          message: `Added ${res.data.addedCount} curated pieces to your bag`,
          href: "/cart",
          linkLabel: "Checkout →",
        });
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  async function handleShareLook() {
    const shareUrl = result?.shareCode
      ? `${window.location.origin}/ai-stylist?look=${result.shareCode}`
      : window.location.href;
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl);
      showActionToast({
        message: "Shareable look link copied",
        href: shareUrl,
        linkLabel: "Open link",
      });
    }
  }

  function handleDeleteHistory(id: string) {
    startTransition(async () => {
      const res = await deleteStylistLook(id);
      if (res.success) {
        setHistory((prev) => prev.filter((item) => item.id !== id));
      }
    });
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8 md:py-12">
      <div className="rounded-3xl border border-[#e5d9cc] bg-white p-6 shadow-sm md:p-8">
        <div className="grid gap-8 lg:grid-cols-12">
          {/* Controls */}
          <div className="space-y-5 lg:col-span-5">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f6ebe8] px-3 py-1 text-[11px] font-semibold tracking-wider text-[#8b2e2e] uppercase">
                <Sparkles className="size-3.5" />
                Vidyora AI Stylist
              </span>
              <h1 className="mt-3 font-serif text-3xl text-[#2b1a16]">
                Style Jewellery to Your Outfit
              </h1>
              <p className="mt-1.5 text-sm text-neutral-600">
                Upload your outfit photo or select your colour and occasion. Every recommendation
                is verified in real time against live Vidyora stock and prices.
              </p>
            </div>

            {/* Outfit Upload */}
            <div className="rounded-2xl border border-dashed border-[#d8c8b6] bg-[#faf8f6] p-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
                id="stylist-outfit-upload"
              />
              {previewUrl ? (
                <div className="space-y-3">
                  <div className="relative h-44 w-full overflow-hidden rounded-xl border border-neutral-200 bg-white">
                    <Image
                      src={previewUrl}
                      alt="Uploaded outfit preview"
                      fill
                      unoptimized
                      className="object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs text-neutral-700">
                      <input
                        type="checkbox"
                        checked={consentGiven}
                        onChange={(e) => setConsentGiven(e.target.checked)}
                        className="accent-[#8b2e2e]"
                      />
                      I consent to temporary analysis (photo is not stored permanently)
                    </label>
                    <button
                      type="button"
                      onClick={clearPhoto}
                      aria-label="Remove uploaded outfit image"
                      className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline"
                    >
                      <Trash2 className="size-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <label
                  htmlFor="stylist-outfit-upload"
                  className="flex cursor-pointer flex-col items-center justify-center py-4 text-center"
                >
                  <Upload className="size-6 text-[#8b2e2e]" />
                  <span className="mt-2 text-sm font-medium text-[#2b1a16]">
                    Upload Saree, Lehenga or Dress Photo
                  </span>
                  <span className="mt-0.5 text-xs text-neutral-500">
                    Optional · JPG, PNG, WebP up to 5 MB · Privacy-safe
                  </span>
                </label>
              )}
            </div>

            {/* Outfit Color & Category */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold tracking-wide text-neutral-600 uppercase">
                  Outfit Colour
                </label>
                <select
                  value={outfitColor}
                  onChange={(e) => setOutfitColor(e.target.value)}
                  className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
                >
                  {OUTFIT_COLORS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold tracking-wide text-neutral-600 uppercase">
                  Outfit Type
                </label>
                <select
                  value={outfitCategory}
                  onChange={(e) => setOutfitCategory(e.target.value)}
                  className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
                >
                  <option value="Saree">Saree</option>
                  <option value="Lehenga">Lehenga</option>
                  <option value="Kurti / Suit">Kurti / Suit</option>
                  <option value="Western Dress">Western Dress</option>
                  <option value="Office Formal">Office Formal</option>
                  <option value="Gown / Eveningwear">Gown / Eveningwear</option>
                </select>
              </div>
            </div>

            {/* Occasion & Budget */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold tracking-wide text-neutral-600 uppercase">
                  Occasion
                </label>
                <select
                  value={occasion}
                  onChange={(e) => setOccasion(e.target.value)}
                  className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
                >
                  {OCCASIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold tracking-wide text-neutral-600 uppercase">
                  Look Budget (₹)
                </label>
                <input
                  type="number"
                  min={200}
                  max={250000}
                  step={100}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value) || 1000)}
                  className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
                />
              </div>
            </div>

            {/* Metal & Jewellery Types */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wide text-neutral-600 uppercase">
                Preferred Finish
              </label>
              <div className="flex flex-wrap gap-1.5">
                {METALS.map((m) => (
                  <button
                    key={m || "auto"}
                    type="button"
                    onClick={() => setPreferredMetal(m)}
                    className={`rounded-full border px-3 py-1 text-xs transition ${
                      preferredMetal === m
                        ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                        : "border-neutral-200 bg-white text-neutral-700 hover:border-[#8b2e2e]/50"
                    }`}
                  >
                    {m || "Stylist Choice"}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wide text-neutral-600 uppercase">
                Jewellery Pieces
              </label>
              <div className="flex flex-wrap gap-1.5">
                {TYPES.map((t) => {
                  const active = selectedTypes.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleType(t)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition ${
                        active
                          ? "border-[#2b1a16] bg-[#2b1a16] text-white"
                          : "border-neutral-200 bg-white text-neutral-700"
                      }`}
                    >
                      {active ? <Check className="size-3" /> : null}
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wide text-neutral-600 uppercase">
                Style Vibe
              </label>
              <input
                type="text"
                value={stylePreference}
                onChange={(e) => setStylePreference(e.target.value)}
                placeholder="e.g. Minimal, Regal Bridal, Layered Statement"
                className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
              />
            </div>

            <Button
              type="button"
              disabled={pending}
              onClick={handleGenerate}
              className="h-12 w-full rounded-full bg-[#8b2e2e] text-sm font-semibold tracking-wider text-white uppercase hover:bg-[#6e2323]"
            >
              {pending ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Curating Look...
                </>
              ) : (
                <>
                  <Sparkles className="mr-2 size-4" />
                  {result ? "Regenerate Styling Look" : "Curate My Look"}
                </>
              )}
            </Button>
          </div>

          {/* Recommendations Panel */}
          <div className="lg:col-span-7">
            {result ? (
              <div className="space-y-5">
                <div className="rounded-2xl border border-[#e5d9cc] bg-[#faf8f6] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold tracking-wider text-[#8b2e2e] uppercase">
                        Detected Styling Profile
                      </p>
                      <h2 className="mt-1 font-serif text-2xl text-[#2b1a16]">
                        {result.detectedOutfitColor} {result.detectedOutfitCategory} ·{" "}
                        {result.recommendedMetal}
                      </h2>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleShareLook}
                      >
                        <Share2 className="mr-1.5 size-3.5" />
                        Share
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={pending}
                        onClick={handleGenerate}
                      >
                        <RefreshCw className="mr-1.5 size-3.5" />
                        Refresh
                      </Button>
                    </div>
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-neutral-700">
                    {result.styleSummary}
                  </p>
                </div>

                {result.pieces.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-neutral-200 p-8 text-center">
                    <p className="font-medium text-[#2b1a16]">
                      No in-stock pieces matched that exact budget filter
                    </p>
                    <p className="mt-1 text-sm text-neutral-500">
                      Try raising the budget slightly or switching to Stylist Choice metal finish.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {result.pieces.map((piece) => (
                        <div
                          key={piece.productId}
                          className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-4 transition hover:border-[#8b2e2e]/40"
                        >
                          <div>
                            <Link
                              href={`/products/${piece.slug}`}
                              className="flex gap-3"
                            >
                              <div className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-[#faf8f6]">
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
                                  {piece.categoryName} · {piece.metalLabel}
                                </p>
                                <h3 className="line-clamp-2 text-sm font-semibold text-[#2b1a16]">
                                  {piece.name}
                                </h3>
                                <p className="mt-1 text-sm font-bold text-[#8b2e2e]">
                                  {formatCurrency(piece.price)}
                                </p>
                              </div>
                            </Link>
                            <p className="mt-2.5 text-xs leading-relaxed text-neutral-600">
                              {piece.reason}
                            </p>
                          </div>

                          <div className="mt-3 flex items-center justify-between border-t border-neutral-100 pt-3">
                            <span className="text-[11px] text-emerald-700">
                              {piece.availableStock} in stock
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={pending}
                              onClick={() =>
                                handleAddPiece(
                                  piece.productId,
                                  piece.variantId,
                                  piece.name,
                                )
                              }
                            >
                              Add to Bag
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#8b2e2e]/25 bg-[#faf4f0] p-4">
                      <div>
                        <p className="text-xs text-neutral-600">
                          Complete {result.pieces.length}-Piece Look Total
                        </p>
                        <p className="font-serif text-2xl font-semibold text-[#8b2e2e]">
                          {formatCurrency(result.totalPrice)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        disabled={pending}
                        onClick={handleAddCompleteLook}
                        className="rounded-full bg-[#2b1a16] px-6 text-white hover:bg-[#8b2e2e]"
                      >
                        <ShoppingBag className="mr-2 size-4" />
                        Add Complete Look to Bag
                      </Button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="flex h-full min-h-[340px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#e5d9cc] bg-[#faf8f6] p-8 text-center">
                <Sparkles className="size-10 text-[#8b2e2e]/60" />
                <h2 className="mt-4 font-serif text-2xl text-[#2b1a16]">
                  Your Personal Styling Board
                </h2>
                <p className="mt-2 max-w-md text-sm text-neutral-600">
                  Choose your outfit colour, occasion, and budget on the left — then click{" "}
                  <strong>Curate My Look</strong> to assemble real, in-stock Vidyora pieces.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {history.length > 0 ? (
        <div className="mt-10">
          <h2 className="font-serif text-2xl text-[#2b1a16]">Your Saved Looks</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {history.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-neutral-200 bg-white p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#8b2e2e] uppercase">
                      {item.occasion || "Curated"}
                    </p>
                    <h3 className="font-medium text-[#2b1a16]">{item.title}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteHistory(item.id)}
                    aria-label="Delete saved look"
                    className="text-neutral-400 hover:text-red-600"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-neutral-600">
                  {item.aiSummary}
                </p>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#2b1a16]">
                    {formatCurrency(item.totalPrice)} ({item.productIds.length} pcs)
                  </span>
                  <Link
                    href={`/ai-stylist?look=${item.shareCode}`}
                    className="font-semibold text-[#8b2e2e] hover:underline"
                  >
                    Load Look →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
