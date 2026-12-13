import { publicPageMetadata } from "@/lib/seo/page-metadata";
import type { Metadata } from "next";
import { getShoppableLooks } from "@/actions/looks/manage-looks";
import { ShopTheLookClient } from "@/components/looks/shop-the-look-client";

export const metadata: Metadata = publicPageMetadata({
  title: "Shop the Look — Complete Jewellery Sets",
  description: "Discover curated necklaces, earrings, rings and bracelet sets on Vidyora. Swap individual pieces and shop the complete look.",
  path: "/looks",
});

export default async function LooksPage() {
  const { looks, swapPool } = await getShoppableLooks();

  return (
    <div className="bg-[#faf8f6]">
      <ShopTheLookClient looks={looks} swapPool={swapPool} />
    </div>
  );
}
