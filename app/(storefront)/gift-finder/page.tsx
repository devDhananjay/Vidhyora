import { publicPageMetadata } from "@/lib/seo/page-metadata";
import type { Metadata } from "next";
import { GiftFinderClient } from "@/components/gift/gift-finder-client";

export const metadata: Metadata = publicPageMetadata({
  title: "Smart Gift Finder — Jewellery Gifts for Every Occasion",
  description: "Find personalized anti-tarnish and festive jewellery gifts for wife, mother, sister or girlfriend across every budget on Vidyora.",
  path: "/gift-finder",
});

export default function GiftFinderPage() {
  return (
    <div className="bg-[#faf8f6]">
      <div className="border-b border-[#ead7c0] bg-[#3d1418]">
        <div className="mx-auto max-w-6xl px-4 py-12 md:px-8 md:py-16">
          <p className="text-[11px] font-semibold tracking-[0.28em] text-[#d4af37] uppercase">
            Smart Gift Finder
          </p>
          <h1 className="mt-3 max-w-2xl font-serif text-4xl leading-tight text-[#f6ead7] md:text-5xl">
            Jewellery they&apos;ll actually wear
          </h1>
          <span className="mt-5 block h-px w-14 bg-[#d4af37]" />
          <p className="mt-5 max-w-lg text-sm leading-relaxed text-[#e4c9a5]">
            Tell us who you&apos;re celebrating. We match in-stock Vidyora pieces to your budget,
            ready to wrap.
          </p>
        </div>
      </div>
      <GiftFinderClient />
    </div>
  );
}
