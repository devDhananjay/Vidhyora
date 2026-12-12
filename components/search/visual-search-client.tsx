"use client";

import { useRef, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { Camera, Loader2, Search, Sparkles, Upload, X } from "lucide-react";
import {
  runVisualProductSearch,
  type VisualSearchOutput,
} from "@/actions/search/visual-search";
import { appAlert } from "@/components/shared/app-dialog";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";

const CATEGORIES = ["", "Earrings", "Necklaces", "Rings", "Bangles", "Bracelets", "Mangalsutra"];

export function VisualSearchClient() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string>("");
  const [mime, setMime] = useState<"image/jpeg" | "image/png" | "image/webp">("image/jpeg");
  const [categoryHint, setCategoryHint] = useState("");
  const [maxPrice, setMaxPrice] = useState<string>("");
  const [output, setOutput] = useState<VisualSearchOutput | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSelectFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      void appAlert("Image must be under 5 MB.", { variant: "error" });
      return;
    }
    if (
      file.type !== "image/jpeg" &&
      file.type !== "image/png" &&
      file.type !== "image/webp"
    ) {
      void appAlert("Please upload a JPG, PNG, or WebP photo.", { variant: "error" });
      return;
    }

    const fileMime = file.type;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setPreview(dataUrl);
      setImageBase64(dataUrl);
      setMime(fileMime);
      setOutput(null);
    };
    reader.readAsDataURL(file);
  }

  function handleSearch() {
    if (!imageBase64) return;
    startTransition(async () => {
      const res = await runVisualProductSearch({
        imageBase64,
        imageMimeType: mime,
        categoryHint: categoryHint || undefined,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
      });
      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }
      setOutput(res.data);
    });
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8 md:py-12">
      <div className="rounded-3xl border border-[#e5d9cc] bg-white p-6 shadow-sm md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f6ebe8] px-3 py-1 text-[11px] font-semibold tracking-wider text-[#8b2e2e] uppercase">
              <Camera className="size-3.5" />
              Visual Product Search
            </span>
            <h1 className="mt-3 font-serif text-3xl text-[#2b1a16]">
              Search Jewellery by Photo
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-neutral-600">
              Snap or upload any jewellery inspiration photo to discover visually similar
              anti-tarnish, gold-finish, and ethnic designs in stock on Vidyora.
            </p>
          </div>
          <Link
            href="/ai-stylist"
            className="text-xs font-semibold text-[#8b2e2e] hover:underline"
          >
            Want styling advice for an outfit? Try AI Stylist →
          </Link>
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={handleSelectFile}
              className="hidden"
              id="visual-search-file"
            />
            {preview ? (
              <div className="relative h-60 w-full overflow-hidden rounded-2xl border border-neutral-200 bg-[#faf8f6]">
                <Image
                  src={preview}
                  alt="Uploaded jewellery reference"
                  fill
                  unoptimized
                  className="object-contain"
                />
                <button
                  type="button"
                  aria-label="Remove image"
                  onClick={() => {
                    setPreview(null);
                    setImageBase64("");
                    setOutput(null);
                    if (inputRef.current) inputRef.current.value = "";
                  }}
                  className="absolute right-2.5 top-2.5 flex size-8 items-center justify-center rounded-full bg-white shadow"
                >
                  <X className="size-4 text-neutral-700" />
                </button>
              </div>
            ) : (
              <label
                htmlFor="visual-search-file"
                className="flex h-60 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#d8c8b6] bg-[#faf8f6] p-6 text-center transition hover:border-[#8b2e2e]"
              >
                <Upload className="size-8 text-[#8b2e2e]" />
                <span className="mt-3 text-sm font-semibold text-[#2b1a16]">
                  Take Photo or Upload Jewellery Image
                </span>
                <span className="mt-1 text-xs text-neutral-500">
                  JPG, PNG, or WebP up to 5 MB · Processed securely without public retention
                </span>
              </label>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-neutral-600 uppercase">
                Optional Category Filter
              </label>
              <select
                value={categoryHint}
                onChange={(e) => setCategoryHint(e.target.value)}
                className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c || "all"} value={c}>
                    {c || "All Jewellery Categories"}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-neutral-600 uppercase">
                Max Price (₹, optional)
              </label>
              <input
                type="number"
                min={100}
                placeholder="e.g. 1500"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"
              />
            </div>

            <Button
              type="button"
              disabled={!imageBase64 || pending}
              onClick={handleSearch}
              className="h-11 w-full rounded-full bg-[#8b2e2e] text-sm font-semibold text-white hover:bg-[#702222]"
            >
              {pending ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Matching Visuals...
                </>
              ) : (
                <>
                  <Search className="mr-2 size-4" />
                  Find Visually Similar Pieces
                </>
              )}
            </Button>
          </div>

          <div className="lg:col-span-8">
            {output ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#faf8f6] px-4 py-3 text-xs text-neutral-700">
                  <span>
                    Detected finish tone:{" "}
                    <strong className="text-[#8b2e2e]">{output.detectedTone}</strong>
                    {output.detectedCategoryHint
                      ? ` · Filter: ${output.detectedCategoryHint}`
                      : ""}
                  </span>
                  <span className="text-neutral-500">
                    Showing visually similar active pieces (not guaranteed exact replicas)
                  </span>
                </div>

                {output.matches.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-neutral-200 p-10 text-center">
                    <p className="font-medium text-[#2b1a16]">
                      No visually similar in-stock items matched your filters
                    </p>
                    <p className="mt-1 text-xs text-neutral-500">
                      Try clearing the max price or category filter to explore more styles.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {output.matches.map((item) => (
                      <Link
                        key={item.id}
                        href={`/products/${item.slug}`}
                        className="group rounded-2xl border border-neutral-200 bg-white p-3 transition hover:border-[#8b2e2e]/50"
                      >
                        <div className="relative aspect-square overflow-hidden rounded-xl bg-[#faf8f6]">
                          {item.image ? (
                            <Image
                              src={item.image}
                              alt={item.name}
                              fill
                              className="object-cover transition group-hover:scale-105"
                            />
                          ) : null}
                        </div>
                        <p className="mt-2.5 text-[11px] font-medium text-[#8b2e2e]">
                          {item.similarityReason}
                        </p>
                        <h3 className="mt-0.5 line-clamp-1 text-sm font-semibold text-[#2b1a16]">
                          {item.name}
                        </h3>
                        <p className="mt-1 text-sm font-bold text-[#8b2e2e]">
                          {formatCurrency(item.price)}
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex h-full min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#e5d9cc] bg-[#faf8f6] p-8 text-center">
                <Sparkles className="size-9 text-[#8b2e2e]/60" />
                <h2 className="mt-3 font-serif text-xl text-[#2b1a16]">
                  Upload a Reference Photo to Start
                </h2>
                <p className="mt-1.5 max-w-md text-xs text-neutral-500">
                  We analyze dominant metal tones and silhouettes to match real Vidyora
                  catalogue pieces that are currently in stock.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
