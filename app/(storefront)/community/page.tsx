import { publicPageMetadata } from "@/lib/seo/page-metadata";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { getCommunityLooks } from "@/actions/community/manage-looks";
import { CommunityGallery } from "@/components/community/community-gallery";

export const metadata: Metadata = publicPageMetadata({
  title: "Vidyora Community — Styled by Customers",
  description: "Explore real customer jewellery looks and styling inspiration shared by the Vidyora community.",
  path: "/community",
});

export default async function CommunityPage() {
  const [session, looks] = await Promise.all([auth(), getCommunityLooks()]);

  return (
    <div className="bg-[#faf8f6]">
      <div className="mx-auto max-w-6xl px-4 py-10 md:px-8 md:py-14">
        <CommunityGallery
          initialLooks={looks}
          isSignedIn={Boolean(session?.user?.id)}
        />
      </div>
    </div>
  );
}
