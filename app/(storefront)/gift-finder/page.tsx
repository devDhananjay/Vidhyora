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
      <GiftFinderClient />
    </div>
  );
}
