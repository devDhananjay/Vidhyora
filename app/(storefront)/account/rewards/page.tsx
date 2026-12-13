import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAuthOrRedirect } from "@/lib/auth-helpers";
import { getMyLoyaltyOverview } from "@/actions/account/loyalty";
import { RewardsDashboard } from "@/components/account/rewards-dashboard";
import { getInsiderClubConfig } from "@/lib/loyalty/insider-club";
import { ROUTES } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Vidyora Rewards & Referrals",
  description:
    "Track your Vidyora Silver, Gold, Platinum and Elite reward points, referral bonuses and transaction ledger.",
};

export default async function RewardsPage() {
  await requireAuthOrRedirect("/account/rewards");
  const [overview, club] = await Promise.all([getMyLoyaltyOverview(), getInsiderClubConfig()]);

  return (
    <div className="bg-[#faf8f6]">
      <div className="mx-auto max-w-5xl px-4 py-10 md:px-6 md:py-14">
        <Link
          href={ROUTES.account}
          className="inline-flex items-center gap-2 text-sm text-[#8b2e2e] hover:underline"
        >
          <ArrowLeft className="size-4" />
          Back to Account
        </Link>

        <h1 className="mt-4 font-serif text-3xl text-brand sm:text-4xl">
          Vidyora Rewards
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Earn points on every verified order and invite friends for welcome bonuses.
        </p>

        {club.isEnabled && <Link className="mt-4 inline-block underline" href="/account/insider">Vidyora Insider Club</Link>}
        <div className="mt-8">
          {overview ? <RewardsDashboard initial={overview} /> : null}
        </div>
      </div>
    </div>
  );
}
