import { publicPageMetadata } from "@/lib/seo/page-metadata";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { getBridalStudioData } from "@/actions/bridal/bridal-studio";
import { BridalStudioClient } from "@/components/bridal/bridal-studio-client";

export const metadata: Metadata = publicPageMetadata({
  title: "Vidyora Bridal Studio — Wedding Jewellery Planner",
  description: "Plan Haldi, Mehendi, Sangeet, Engagement and Wedding bridal jewellery budgets, collaborative moodboards and regional sets.",
  path: "/bridal-studio",
});

export default async function BridalStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ share?: string }>;
}) {
  const { share } = await searchParams;
  const [session, data] = await Promise.all([
    auth(),
    getBridalStudioData(share),
  ]);

  return (
    <div className="bg-[#faf8f6]">
      <BridalStudioClient
        initial={data}
        isSignedIn={Boolean(session?.user?.id)}
      />
    </div>
  );
}
