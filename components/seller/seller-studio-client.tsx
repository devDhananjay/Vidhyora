"use client";

import { useState, useTransition } from "react";
import { Camera, Film, Layers, Sparkles } from "lucide-react";
import { submitShoppableReel } from "@/actions/reels/manage-reels";
import { saveTryOnCalibration } from "@/actions/seller/tryon-calibration";
import { saveProductCustomizationSpec } from "@/actions/products/customization";
import { createCuratedLook } from "@/actions/looks/manage-looks";
import { Button } from "@/components/ui/button";
import { appAlert } from "@/components/shared/app-dialog";

type SellerProductOption = {
  id: string;
  name: string;
  slug: string;
};

export function SellerStudioClient({
  products,
}: {
  products: SellerProductOption[];
}) {
  const [activeTab, setActiveTab] = useState<
    "reel" | "tryon" | "custom" | "look"
  >("reel");
  const [pending, startTransition] = useTransition();

  // Reel state
  const [reelTitle, setReelTitle] = useState("");
  const [reelCaption, setReelCaption] = useState("");
  const [reelVideoUrl, setReelVideoUrl] = useState("");
  const [reelProductId, setReelProductId] = useState(products[0]?.id || "");

  // Try-on calibration state
  const [tryOnProductId, setTryOnProductId] = useState(products[0]?.id || "");
  const [tryOnKind, setTryOnKind] = useState<
    "earring" | "necklace" | "ring" | "bangle" | "nose"
  >("earring");
  const [tryOnPng, setTryOnPng] = useState("");
  const [tryOnScale, setTryOnScale] = useState(1.0);
  const [tryOnRotation, setTryOnRotation] = useState(0);
  const [tryOnEligible, setTryOnEligible] = useState(true);

  // Customization spec state
  const [customProductId, setCustomProductId] = useState(products[0]?.id || "");
  const [allowEngraving, setAllowEngraving] = useState(true);
  const [maxEngravingChars, setMaxEngravingChars] = useState(16);
  const [allowInitials, setAllowInitials] = useState(true);
  const [allowBirthstone, setAllowBirthstone] = useState(true);
  const [extraPrice, setExtraPrice] = useState(0);
  const [leadTimeDays, setLeadTimeDays] = useState(5);

  // Curated Look state
  const [lookTitle, setLookTitle] = useState("");
  const [lookOccasion, setLookOccasion] = useState("Festive");
  const [lookProductIds, setLookProductIds] = useState<string[]>(
    products.slice(0, 2).map((p) => p.id),
  );
  const [bundleDiscount, setBundleDiscount] = useState(5);

  if (products.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed bg-white p-10 text-center text-sm text-muted-foreground">
        Create and approve at least one product first to configure Reels, Virtual Try-On,
        Personalization, or Shop-the-Look sets.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["reel", "Submit Shoppable Reel", Film],
            ["tryon", "Try-On Asset Calibration", Camera],
            ["custom", "Personalization Builder", Sparkles],
            ["look", "Curated Look Set", Layers],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition ${
              activeTab === key
                ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                : "border-neutral-200 bg-white text-neutral-700"
            }`}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>

      {activeTab === "reel" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const res = await submitShoppableReel({
                title: reelTitle,
                caption: reelCaption || undefined,
                videoUrl: reelVideoUrl,
                productIds: [reelProductId],
              });
              if (!res.success) {
                await appAlert(res.error, { variant: "error" });
                return;
              }
              setReelTitle("");
              setReelCaption("");
              setReelVideoUrl("");
              await appAlert(
                `Reel submitted (${res.data.status}).`,
                { variant: "success" },
              );
            });
          }}
          className="grid gap-4 rounded-2xl border bg-white p-6 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <h2 className="text-lg font-semibold">Submit Shoppable Reel</h2>
            <p className="text-xs text-muted-foreground">
              Seller reels enter moderation queue (`PENDING`) before going live on `/reels`.
            </p>
          </div>
          <input
            type="text"
            required
            placeholder="Reel Title"
            value={reelTitle}
            onChange={(e) => setReelTitle(e.target.value)}
            className="h-10 rounded-lg border px-3 text-sm"
          />
          <select
            value={reelProductId}
            onChange={(e) => setReelProductId(e.target.value)}
            className="h-10 rounded-lg border px-3 text-sm"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                Tag: {p.name}
              </option>
            ))}
          </select>
          <input
            type="url"
            required
            placeholder="Video URL (https://... or /uploads/...)"
            value={reelVideoUrl}
            onChange={(e) => setReelVideoUrl(e.target.value)}
            className="h-10 rounded-lg border px-3 text-sm sm:col-span-2"
          />
          <textarea
            rows={2}
            placeholder="Caption (optional)"
            value={reelCaption}
            onChange={(e) => setReelCaption(e.target.value)}
            className="rounded-lg border px-3 py-2 text-sm sm:col-span-2"
          />
          <div className="sm:col-span-2">
            <Button type="submit" disabled={pending}>
              Submit Reel for Moderation
            </Button>
          </div>
        </form>
      ) : null}

      {activeTab === "tryon" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const res = await saveTryOnCalibration({
                productId: tryOnProductId,
                jewelleryKind: tryOnKind,
                transparentImageUrl: tryOnPng || undefined,
                anchorX: 0.5,
                anchorY: 0.5,
                scale: tryOnScale,
                rotationDeg: tryOnRotation,
                isEligible: tryOnEligible,
              });
              if (res.success) {
                await appAlert("Vidyora Mirror calibration saved.", {
                  variant: "success",
                });
              } else {
                await appAlert(res.error, { variant: "error" });
              }
            });
          }}
          className="grid gap-4 rounded-2xl border bg-white p-6 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <h2 className="text-lg font-semibold">Vidyora Mirror Calibration</h2>
            <p className="text-xs text-muted-foreground">
              Attach a transparent PNG asset, category placement, scale, and rotation.
            </p>
          </div>
          <select
            value={tryOnProductId}
            onChange={(e) => setTryOnProductId(e.target.value)}
            className="h-10 rounded-lg border px-3 text-sm"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={tryOnKind}
            onChange={(e) =>
              setTryOnKind(e.target.value as typeof tryOnKind)
            }
            className="h-10 rounded-lg border px-3 text-sm"
          >
            <option value="earring">Earrings</option>
            <option value="necklace">Necklace</option>
            <option value="ring">Ring</option>
            <option value="bangle">Bangle</option>
            <option value="nose">Nose Pin</option>
          </select>
          <input
            type="text"
            placeholder="Transparent PNG URL (optional)"
            value={tryOnPng}
            onChange={(e) => setTryOnPng(e.target.value)}
            className="h-10 rounded-lg border px-3 text-sm sm:col-span-2"
          />
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">
              Scale Multiplier (0.2 – 3.0)
            </label>
            <input
              type="number"
              step="0.1"
              min={0.2}
              max={3}
              value={tryOnScale}
              onChange={(e) => setTryOnScale(Number(e.target.value) || 1)}
              className="h-10 w-full rounded-lg border px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">
              Base Rotation (degrees)
            </label>
            <input
              type="number"
              min={-180}
              max={180}
              value={tryOnRotation}
              onChange={(e) => setTryOnRotation(Number(e.target.value) || 0)}
              className="h-10 w-full rounded-lg border px-3 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={tryOnEligible}
              onChange={(e) => setTryOnEligible(e.target.checked)}
            />
            Eligible in Vidyora Mirror Virtual Try-On
          </label>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={pending}>
              Save Calibration
            </Button>
          </div>
        </form>
      ) : null}

      {activeTab === "custom" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const res = await saveProductCustomizationSpec({
                productId: customProductId,
                allowEngraving,
                maxEngravingChars,
                allowInitials,
                allowBirthstone,
                allowChainLength: true,
                chainLengths: ["16 inches", "18 inches", "20 inches"],
                finishes: ["Gold Finish", "Rose Gold Finish", "Silver Finish"],
                extraPrice,
                leadTimeDays,
                nonReturnable: true,
              });
              if (res.success) {
                await appAlert("Personalization options enabled on PDP.", {
                  variant: "success",
                });
              } else {
                await appAlert(res.error, { variant: "error" });
              }
            });
          }}
          className="grid gap-4 rounded-2xl border bg-white p-6 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <h2 className="text-lg font-semibold">
              Personalized Jewellery Builder Setup
            </h2>
            <p className="text-xs text-muted-foreground">
              Enable custom engraving, monogram initials, birthstones and chain lengths on eligible products.
            </p>
          </div>
          <select
            value={customProductId}
            onChange={(e) => setCustomProductId(e.target.value)}
            className="h-10 rounded-lg border px-3 text-sm sm:col-span-2"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={allowEngraving}
              onChange={(e) => setAllowEngraving(e.target.checked)}
            />
            Allow Engraving
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={allowInitials}
              onChange={(e) => setAllowInitials(e.target.checked)}
            />
            Allow Monogram Initials
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={allowBirthstone}
              onChange={(e) => setAllowBirthstone(e.target.checked)}
            />
            Allow Birthstone Selection
          </label>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">
              Max Engraving Chars
            </label>
            <input
              type="number"
              min={1}
              max={40}
              value={maxEngravingChars}
              onChange={(e) => setMaxEngravingChars(Number(e.target.value) || 15)}
              className="h-10 w-full rounded-lg border px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">
              Crafting Fee (₹) &amp; Lead Days
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={0}
                value={extraPrice}
                onChange={(e) => setExtraPrice(Number(e.target.value) || 0)}
                className="h-10 rounded-lg border px-3 text-sm"
              />
              <input
                type="number"
                min={1}
                max={30}
                value={leadTimeDays}
                onChange={(e) => setLeadTimeDays(Number(e.target.value) || 5)}
                className="h-10 rounded-lg border px-3 text-sm"
              />
            </div>
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={pending}>
              Save Personalization Rules
            </Button>
          </div>
        </form>
      ) : null}

      {activeTab === "look" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const res = await createCuratedLook({
                title: lookTitle,
                occasion: lookOccasion,
                productIds: lookProductIds,
                bundleDiscountPercent: bundleDiscount,
              });
              if (res.success) {
                setLookTitle("");
                await appAlert("Curated look published on /looks.", {
                  variant: "success",
                });
              } else {
                await appAlert(res.error, { variant: "error" });
              }
            });
          }}
          className="grid gap-4 rounded-2xl border bg-white p-6 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <h2 className="text-lg font-semibold">Create Curated Look Bundle</h2>
          </div>
          <input
            type="text"
            required
            placeholder="Look Title (e.g. Royal Haldi Pairing)"
            value={lookTitle}
            onChange={(e) => setLookTitle(e.target.value)}
            className="h-10 rounded-lg border px-3 text-sm"
          />
          <input
            type="text"
            placeholder="Occasion"
            value={lookOccasion}
            onChange={(e) => setLookOccasion(e.target.value)}
            className="h-10 rounded-lg border px-3 text-sm"
          />
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">
              Bundle Discount (%)
            </label>
            <input
              type="number"
              min={0}
              max={25}
              value={bundleDiscount}
              onChange={(e) => setBundleDiscount(Number(e.target.value) || 0)}
              className="h-10 w-full rounded-lg border px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">
              Select 2–6 Pieces (Ctrl/Cmd+Click)
            </label>
            <select
              multiple
              value={lookProductIds}
              onChange={(e) =>
                setLookProductIds(
                  Array.from(e.target.selectedOptions).map((o) => o.value),
                )
              }
              className="h-28 w-full rounded-lg border p-2 text-xs"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={pending || lookProductIds.length < 2}>
              Publish Curated Look
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
