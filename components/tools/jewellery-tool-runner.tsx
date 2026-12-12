"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, Calculator, Sparkles } from "lucide-react";
import {
  BIRTHSTONES,
  calculateBangleSize,
  calculateGoldEstimate,
  calculateRingSize,
  MATERIAL_CARE_GUIDES,
} from "@/lib/tools/jewellery-tools";
import { formatCurrency } from "@/lib/utils";

export function JewelleryToolRunner({ slug }: { slug: string }) {
  // Ring calculator state
  const [ringMode, setRingMode] = useState<"circumference" | "diameter">("circumference");
  const [ringMm, setRingMm] = useState(54.4);

  // Bangle finder state
  const [bangleMode, setBangleMode] = useState<"diameter_mm" | "hand_cm">("diameter_mm");
  const [bangleVal, setBangleVal] = useState(60.3);

  // Necklace visualizer state
  const [neckInch, setNeckInch] = useState<14 | 16 | 18 | 20 | 24 | 30>(18);

  // Gold calculator state (user-entered rate — never fabricated)
  const [goldWeight, setGoldWeight] = useState(10);
  const [goldPurity, setGoldPurity] = useState<"24K" | "22K" | "18K" | "14K">("22K");
  const [goldRate24k, setGoldRate24k] = useState(8500);
  const [makingPct, setMakingPct] = useState(12);
  const [rateUpdatedAt, setRateUpdatedAt] = useState("Manual entry");

  // Wedding budget planner state
  const [weddingTotal, setWeddingTotal] = useState(50000);
  const [alloc, setAlloc] = useState({
    haldi: 10,
    mehendi: 15,
    sangeet: 20,
    wedding: 40,
    reception: 15,
  });

  // Birthstone finder
  const [birthMonth, setBirthMonth] = useState("January");

  // Care assistant
  const [careKey, setCareKey] = useState<keyof typeof MATERIAL_CARE_GUIDES>("316l");

  // Outfit matcher
  const [outfitColor, setOutfitColor] = useState("Black");
  const [outfitOccasion, setOutfitOccasion] = useState("Office");

  if (slug === "ring-size-calculator") {
    const res = calculateRingSize({ mode: ringMode, mm: ringMm });
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setRingMode("circumference");
              setRingMm(54.4);
            }}
            className={`rounded-full border px-4 py-1.5 text-xs font-medium ${
              ringMode === "circumference"
                ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                : "border-neutral-200 bg-white"
            }`}
          >
            By Finger Circumference (mm)
          </button>
          <button
            type="button"
            onClick={() => {
              setRingMode("diameter");
              setRingMm(17.3);
            }}
            className={`rounded-full border px-4 py-1.5 text-xs font-medium ${
              ringMode === "diameter"
                ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                : "border-neutral-200 bg-white"
            }`}
          >
            By Inner Ring Diameter (mm)
          </button>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
            Measurement in millimetres (mm)
          </label>
          <input
            type="number"
            step="0.1"
            min={12}
            max={80}
            value={ringMm}
            onChange={(e) => setRingMm(Number(e.target.value) || 15)}
            className="h-11 w-full max-w-xs rounded-xl border border-neutral-200 px-3 text-sm"
          />
        </div>

        <div className="grid gap-3 rounded-2xl border border-[#e5d9cc] bg-[#faf8f6] p-5 sm:grid-cols-3">
          <div>
            <p className="text-xs text-neutral-500 uppercase">Indian Size</p>
            <p className="mt-1 font-serif text-3xl text-[#8b2e2e]">
              {res.indian}
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-500 uppercase">US Size</p>
            <p className="mt-1 font-serif text-3xl text-[#2b1a16]">{res.us}</p>
          </div>
          <div>
            <p className="text-xs text-neutral-500 uppercase">UK Size</p>
            <p className="mt-1 font-serif text-3xl text-[#2b1a16]">{res.uk}</p>
          </div>
        </div>

        <p className="text-xs text-neutral-500">
          Tip: Wrap a thin strip of paper snugly around the base of your finger at room
          temperature and measure with a ruler. Adjustable Vidyora rings fit Indian sizes 10–22 comfortably.
        </p>
      </div>
    );
  }

  if (slug === "bangle-size-finder") {
    const res = calculateBangleSize({ mode: bangleMode, value: bangleVal });
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setBangleMode("diameter_mm");
              setBangleVal(60.3);
            }}
            className={`rounded-full border px-4 py-1.5 text-xs font-medium ${
              bangleMode === "diameter_mm"
                ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                : "border-neutral-200 bg-white"
            }`}
          >
            Existing Bangle Inner Diameter (mm)
          </button>
          <button
            type="button"
            onClick={() => {
              setBangleMode("hand_cm");
              setBangleVal(19.0);
            }}
            className={`rounded-full border px-4 py-1.5 text-xs font-medium ${
              bangleMode === "hand_cm"
                ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                : "border-neutral-200 bg-white"
            }`}
          >
            Knuckle Hand Circumference (cm)
          </button>
        </div>

        <input
          type="number"
          step="0.1"
          min={14}
          max={80}
          value={bangleVal}
          onChange={(e) => setBangleVal(Number(e.target.value) || 19)}
          className="h-11 w-full max-w-xs rounded-xl border border-neutral-200 px-3 text-sm"
        />

        <div className="rounded-2xl border border-[#e5d9cc] bg-[#faf8f6] p-5">
          <p className="text-xs text-neutral-500 uppercase">Recommended Indian Bangle Size</p>
          <p className="mt-1 font-serif text-3xl text-[#8b2e2e]">
            {res.indian} <span className="text-base text-[#2b1a16]">({res.label})</span>
          </p>
          <p className="mt-1 text-xs text-neutral-600">
            Inner Diameter: {res.diameterMm} mm · Inner Circumference: {res.circumferenceCm} cm
          </p>
        </div>
      </div>
    );
  }

  if (slug === "necklace-length-visualizer") {
    const lengthInfo: Record<number, { name: string; sit: string; yPx: number }> = {
      14: { name: "Collar / Tight Choker", sit: "Rests neatly at the base of the throat.", yPx: 64 },
      16: { name: "Choker", sit: "Sits just above or right along the collarbone.", yPx: 82 },
      18: { name: "Princess (Classic Everyday)", sit: "Hangs gracefully just below the collarbone — suits most necklines.", yPx: 102 },
      20: { name: "Matinee (Upper Chest)", sit: "Falls slightly above bust line — ideal over kurtis & high necks.", yPx: 122 },
      24: { name: "Mid-Length / Layered", sit: "Sits across the mid-chest — great for sarees & festive layering.", yPx: 146 },
      30: { name: "Opera / Rani Haar", sit: "Statement drape reaching near the sternum.", yPx: 170 },
    };
    const meta = lengthInfo[neckInch];
    return (
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {([14, 16, 18, 20, 24, 30] as const).map((len) => (
              <button
                key={len}
                type="button"
                onClick={() => setNeckInch(len)}
                className={`rounded-full border px-4 py-2 text-xs font-semibold ${
                  neckInch === len
                    ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                    : "border-neutral-200 bg-white text-[#2b1a16]"
                }`}
              >
                {len}&quot;
              </button>
            ))}
          </div>
          <div className="rounded-2xl border border-[#e5d9cc] bg-[#faf8f6] p-5">
            <p className="text-xs font-semibold text-[#8b2e2e] uppercase">
              {neckInch} Inches
            </p>
            <h3 className="mt-1 font-serif text-2xl text-[#2b1a16]">{meta.name}</h3>
            <p className="mt-2 text-sm text-neutral-600">{meta.sit}</p>
          </div>
        </div>

        <div className="flex items-center justify-center rounded-2xl border border-neutral-200 bg-[#faf8f6] p-6">
          <svg viewBox="0 0 200 220" className="h-56 w-48" aria-label={`Necklace drape preview ${neckInch} inches`}>
            <path d="M55,20 C55,50 145,50 145,20" fill="none" stroke="#d4c4b4" strokeWidth="2" />
            <path d="M30,85 Q100,98 170,85 L180,210 L20,210 Z" fill="#efe6dd" stroke="#d8c8b8" />
            <path
              d={`M62,54 Q100,${meta.yPx} 138,54`}
              fill="none"
              stroke="#8b2e2e"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <circle cx="100" cy={(54 + meta.yPx) / 2 + 12} r="4.5" fill="#c5a46e" />
          </svg>
        </div>
      </div>
    );
  }

  if (slug === "gold-price-calculator") {
    const est = calculateGoldEstimate({
      weightGrams: goldWeight,
      purity: goldPurity,
      ratePerGram24k: goldRate24k,
      makingChargePercent: makingPct,
      gstPercent: 3,
    });
    return (
      <div className="space-y-5">
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-700" />
          <span>
            Enter your verified local jeweller or IBJA 24K per-gram rate below. Vidyora does not fabricate
            live bullion feeds. Source status: <strong>{rateUpdatedAt}</strong>.
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              24K Rate (₹ / gram)
            </label>
            <input
              type="number"
              min={1000}
              value={goldRate24k}
              onChange={(e) => {
                setGoldRate24k(Number(e.target.value) || 0);
                setRateUpdatedAt(`Entered ${new Date().toLocaleTimeString("en-IN")}`);
              }}
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Purity
            </label>
            <select
              value={goldPurity}
              onChange={(e) => setGoldPurity(e.target.value as "24K" | "22K" | "18K" | "14K")}
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            >
              <option value="24K">24K (99.9%)</option>
              <option value="22K">22K (91.6%)</option>
              <option value="18K">18K (75.0%)</option>
              <option value="14K">14K (58.5%)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Net Weight (grams)
            </label>
            <input
              type="number"
              step="0.1"
              min={0.1}
              value={goldWeight}
              onChange={(e) => setGoldWeight(Number(e.target.value) || 0)}
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Making Charge (%)
            </label>
            <input
              type="number"
              min={0}
              max={45}
              value={makingPct}
              onChange={(e) => setMakingPct(Number(e.target.value) || 0)}
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
        </div>

        <div className="grid gap-3 rounded-2xl border border-[#e5d9cc] bg-[#faf8f6] p-5 sm:grid-cols-4">
          <div>
            <p className="text-xs text-neutral-500">Gold Value</p>
            <p className="font-semibold text-[#2b1a16]">{formatCurrency(est.goldValue)}</p>
          </div>
          <div>
            <p className="text-xs text-neutral-500">Making ({makingPct}%)</p>
            <p className="font-semibold text-[#2b1a16]">{formatCurrency(est.makingCharges)}</p>
          </div>
          <div>
            <p className="text-xs text-neutral-500">GST (3%)</p>
            <p className="font-semibold text-[#2b1a16]">{formatCurrency(est.gst)}</p>
          </div>
          <div>
            <p className="text-xs text-neutral-500">Estimated Total</p>
            <p className="font-serif text-2xl font-semibold text-[#8b2e2e]">
              {formatCurrency(est.total)}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (slug === "wedding-budget-planner") {
    const pctSum = Object.values(alloc).reduce((a, b) => a + b, 0);
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Total Wedding Jewellery Budget (₹)
            </label>
            <input
              type="number"
              min={1000}
              step={1000}
              value={weddingTotal}
              onChange={(e) => setWeddingTotal(Number(e.target.value) || 0)}
              className="h-11 w-64 rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <Link
            href="/bridal-studio"
            className="text-xs font-semibold text-[#8b2e2e] hover:underline"
          >
            Save events &amp; moodboards in Bridal Studio →
          </Link>
        </div>

        <div className="space-y-3 rounded-2xl border border-[#e5d9cc] bg-[#faf8f6] p-5">
          {(
            [
              ["haldi", "Haldi Ceremony"],
              ["mehendi", "Mehendi"],
              ["sangeet", "Sangeet & Cocktail"],
              ["wedding", "Wedding Bridal Sets"],
              ["reception", "Reception"],
            ] as const
          ).map(([key, label]) => {
            const pct = alloc[key];
            const amount = Math.round((weddingTotal * pct) / 100);
            return (
              <div key={key} className="grid items-center gap-3 sm:grid-cols-12">
                <span className="text-sm font-medium text-[#2b1a16] sm:col-span-4">
                  {label}
                </span>
                <input
                  type="range"
                  min={0}
                  max={80}
                  value={pct}
                  onChange={(e) =>
                    setAlloc((prev) => ({
                      ...prev,
                      [key]: Number(e.target.value),
                    }))
                  }
                  className="accent-[#8b2e2e] sm:col-span-5"
                />
                <span className="text-right text-sm font-semibold text-[#8b2e2e] sm:col-span-3">
                  {pct}% ({formatCurrency(amount)})
                </span>
              </div>
            );
          })}
          <p className={`text-xs ${pctSum === 100 ? "text-emerald-700" : "text-amber-700"}`}>
            Total Allocation: {pctSum}% {pctSum !== 100 ? "(adjust sliders to total 100%)" : "(balanced)"}
          </p>
        </div>
      </div>
    );
  }

  if (slug === "birthstone-finder") {
    const picked = BIRTHSTONES.find((b) => b.month === birthMonth) || BIRTHSTONES[0];
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap gap-1.5">
          {BIRTHSTONES.map((b) => (
            <button
              key={b.month}
              type="button"
              onClick={() => setBirthMonth(b.month)}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${
                birthMonth === b.month
                  ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                  : "border-neutral-200 bg-white text-neutral-700"
              }`}
            >
              {b.month}
            </button>
          ))}
        </div>
        <div className="rounded-2xl border border-[#e5d9cc] bg-[#faf8f6] p-6">
          <p className="text-xs font-semibold text-[#8b2e2e] uppercase">
            {picked.month} Birthstone
          </p>
          <h3 className="mt-1 font-serif text-3xl text-[#2b1a16]">{picked.stone}</h3>
          <p className="mt-2 text-sm text-neutral-700">
            <strong>Signature Hue:</strong> {picked.color} · <strong>Symbolism:</strong>{" "}
            {picked.meaning}
          </p>
          <Link
            href={`/search?q=${encodeURIComponent(picked.stone.split("/")[0].trim())}`}
            className="mt-3 inline-block text-xs font-semibold text-[#8b2e2e] hover:underline"
          >
            Search {picked.stone.split("/")[0].trim()}-toned pieces on Vidyora →
          </Link>
        </div>
      </div>
    );
  }

  if (slug === "jewellery-care-assistant") {
    const guide = MATERIAL_CARE_GUIDES[careKey];
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          {Object.entries(MATERIAL_CARE_GUIDES).map(([key, item]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCareKey(key as keyof typeof MATERIAL_CARE_GUIDES)}
              className={`rounded-full border px-4 py-1.5 text-xs font-medium ${
                careKey === key
                  ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                  : "border-neutral-200 bg-white"
              }`}
            >
              {item.title}
            </button>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-neutral-200 bg-[#faf8f6] p-4">
            <h3 className="text-xs font-semibold text-[#8b2e2e] uppercase">Cleaning</h3>
            <ul className="mt-2 space-y-1.5 text-sm text-neutral-700">
              {guide.cleaning.map((c) => (
                <li key={c}>• {c}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-neutral-200 bg-[#faf8f6] p-4">
            <h3 className="text-xs font-semibold text-[#2b1a16] uppercase">Storage</h3>
            <ul className="mt-2 space-y-1.5 text-sm text-neutral-700">
              {guide.storage.map((c) => (
                <li key={c}>• {c}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-neutral-200 bg-[#faf8f6] p-4">
            <h3 className="text-xs font-semibold text-red-700 uppercase">Avoid</h3>
            <ul className="mt-2 space-y-1.5 text-sm text-neutral-700">
              {guide.avoid.map((c) => (
                <li key={c}>• {c}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    );
  }

  // outfit-jewellery-matcher
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
            Outfit Colour
          </label>
          <select
            value={outfitColor}
            onChange={(e) => setOutfitColor(e.target.value)}
            className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
          >
            {["Black", "Red", "Yellow", "Emerald Green", "Pastel Pink", "Ivory", "Navy"].map(
              (c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ),
            )}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
            Occasion
          </label>
          <select
            value={outfitOccasion}
            onChange={(e) => setOutfitOccasion(e.target.value)}
            className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
          >
            {["Office", "Wedding", "Haldi", "College", "Party"].map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="rounded-2xl border border-[#e5d9cc] bg-[#faf8f6] p-5">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8b2e2e] uppercase">
          <Sparkles className="size-3.5" />
          Stylist Match Tip
        </p>
        <p className="mt-2 text-sm text-neutral-700">
          For a <strong>{outfitColor}</strong> {outfitOccasion.toLowerCase()} outfit, pair{" "}
          {outfitColor === "Pastel Pink" || outfitColor === "Navy"
            ? "Rose Gold or Silver-tone anti-tarnish pieces"
            : "warm Gold-finish or Kundan-accented designs"}{" "}
          to frame your neckline cleanly.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href={`/search?q=${encodeURIComponent(`${outfitOccasion} jewellery`)}`}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#8b2e2e] px-5 py-2 text-xs font-semibold text-white hover:bg-[#6e2323]"
          >
            <Calculator className="size-3.5" />
            Browse {outfitOccasion} Matches
          </Link>
          <Link
            href="/ai-stylist"
            className="inline-flex items-center rounded-full border border-[#8b2e2e] px-5 py-2 text-xs font-semibold text-[#8b2e2e] hover:bg-[#f6ebe8]"
          >
            Upload Outfit Photo in AI Stylist →
          </Link>
        </div>
      </div>
    </div>
  );
}
