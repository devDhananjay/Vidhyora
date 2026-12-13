import { publicPageMetadata } from "@/lib/seo/page-metadata";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { getApprovedReels } from "@/actions/reels/manage-reels";
import { ReelsFeedClient } from "@/components/reels/reels-feed-client";

export const metadata: Metadata = publicPageMetadata({
  title: "Vidyora Reels — Shoppable Jewellery Videos",
  description: "Watch short jewellery styling reels and add featured earrings, necklaces, bangles and rings directly to your bag.",
  path: "/reels",
});

export default async function ReelsPage() {
  const [session, reels] = await Promise.all([auth(), getApprovedReels()]);

  return (
    <div className="bg-[#faf8f6]">
      <div className="mx-auto max-w-4xl px-4 py-8 md:px-8 md:py-12">
        <div className="mb-8 text-center">
          <p className="text-xs font-semibold tracking-[0.2em] text-[#8b2e2e] uppercase">
            Vidyora Reels
          </p>
          <h1 className="mt-2 font-serif text-3xl text-[#2b1a16] md:text-4xl">
            Watch, Style &amp; Shop in Motion
          </h1>
          <p className="mt-1.5 text-sm text-neutral-600">
            Curated and seller-verified showcase videos with instant product tagging.
          </p>
        </div>

        <ReelsFeedClient
          reels={reels}
          isSignedIn={Boolean(session?.user?.id)}
        />
      </div>
    </div>
  );
}
