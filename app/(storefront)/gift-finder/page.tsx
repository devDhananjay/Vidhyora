import { publicPageMetadata } from "@/lib/seo/page-metadata";
import type { Metadata } from "next";
import Image from "next/image";
import { GiftFinderClient } from "@/components/gift/gift-finder-client";

export const metadata: Metadata = publicPageMetadata({
  title: "Smart Gift Finder — Jewellery Gifts for Every Occasion",
  description: "Find personalized anti-tarnish and festive jewellery gifts for wife, mother, sister or girlfriend across every budget on Vidyora.",
  path: "/gift-finder",
});

export default function GiftFinderPage() {
  return (
    <div className="bg-[#faf8f6]">
      <div className="relative overflow-hidden border-b border-[#eadfd3] bg-[#2b1a16]">
        <div className="absolute inset-y-0 right-0 w-1/2 opacity-50">
          <Image src="/brand/gift-packaging.jpg" alt="" fill className="object-cover" sizes="50vw" />
        </div>
        <div className="relative mx-auto max-w-6xl px-4 py-10 md:px-8 md:py-14">
          <p className="text-[11px] font-semibold tracking-[0.2em] text-[#e4c9a5] uppercase">
            Smart Gift Finder
          </p>
          <h1 className="mt-2 max-w-xl font-serif text-4xl text-white md:text-5xl">
            Jewellery they&apos;ll actually wear
          </h1>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-white/75">
            Tell us who you&apos;re celebrating. We&apos;ll match in-stock Vidyora pieces to your budget,
            ready to wrap.
          </p>
        </div>
      </div>
      <GiftFinderClient />
    </div>
  );
}
