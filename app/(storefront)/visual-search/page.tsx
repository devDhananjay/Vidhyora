import { publicPageMetadata } from "@/lib/seo/page-metadata";
import type { Metadata } from "next";
import { VisualSearchClient } from "@/components/search/visual-search-client";

export const metadata: Metadata = publicPageMetadata({
  title: "Visual Search — Find Jewellery by Photo",
  description: "Upload or capture a jewellery photo to find visually similar earrings, necklaces, rings and bangles on Vidyora.",
  path: "/visual-search",
});

export default function VisualSearchPage() {
  return (
    <div className="bg-[#faf8f6]">
      <VisualSearchClient />
    </div>
  );
}
