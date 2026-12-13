import { publicPageMetadata } from "@/lib/seo/page-metadata";
import type { Metadata } from "next";
import { getVirtualTryOnCatalogue } from "@/actions/seller/tryon-calibration";
import { VidyoraMirrorStudio } from "@/components/tryon/vidyora-mirror-studio";

export const metadata: Metadata = publicPageMetadata({
  title: "Vidyora Mirror — Virtual Jewellery Try-On",
  description: "Try on Vidyora earrings, necklaces, rings and bangles virtually using live camera or photo upload.",
  path: "/virtual-try-on",
});

export default async function VirtualTryOnPage() {
  const items = await getVirtualTryOnCatalogue();

  return (
    <div className="bg-[#faf8f6]">
      <VidyoraMirrorStudio items={items} />
    </div>
  );
}
