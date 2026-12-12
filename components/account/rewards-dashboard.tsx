"use client";

import { useState, useTransition } from "react";
import { Award, Calendar, Copy, Gift, Sparkles, Users } from "lucide-react";
import {
  claimReferralCode,
  updateCelebrationDates,
  type LoyaltyOverviewData,
} from "@/actions/account/loyalty";
import { Button } from "@/components/ui/button";
import { appAlert } from "@/components/shared/app-dialog";
import { showActionToast } from "@/components/shared/action-toast";

const TIER_ORDER = ["SILVER", "GOLD", "PLATINUM", "ELITE"] as const;

export function RewardsDashboard({
  initial,
}: {
  initial: LoyaltyOverviewData;
}) {
  const [data, setData] = useState<LoyaltyOverviewData>(initial);
  const [referralInput, setReferralInput] = useState("");
  const [birthdayMonth, setBirthdayMonth] = useState<string>(
    initial.account.birthdayMonth ? String(initial.account.birthdayMonth) : "",
  );
  const [anniversaryDate, setAnniversaryDate] = useState<string>(
    initial.account.anniversaryDate ?? "",
  );
  const [pending, startTransition] = useTransition();

  const { account, rules } = data;
  const nextTier =
    account.tier === "SILVER"
      ? { name: "GOLD", threshold: rules.goldThreshold }
      : account.tier === "GOLD"
        ? { name: "PLATINUM", threshold: rules.platinumThreshold }
        : account.tier === "PLATINUM"
          ? { name: "ELITE", threshold: rules.eliteThreshold }
          : null;

  const progressPct = nextTier
    ? Math.min(
        100,
        Math.round((account.lifetimePoints / Math.max(1, nextTier.threshold)) * 100),
      )
    : 100;

  async function handleCopyReferral() {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(account.referralCode);
      showActionToast({
        message: `Referral code ${account.referralCode} copied`,
        href: "/account/rewards",
        linkLabel: "Rewards",
      });
    }
  }

  function handleClaimReferral(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await claimReferralCode(referralInput);
      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }
      setData((prev) => ({ ...prev, hasClaimedReferral: true }));
      setReferralInput("");
      await appAlert(
        `Referral applied! ${rules.referralBonusReferee} welcome points will be credited after your first paid order.`,
        { variant: "success" },
      );
    });
  }

  function handleSaveDates(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateCelebrationDates({
        birthdayMonth: birthdayMonth ? Number(birthdayMonth) : null,
        anniversaryDate: anniversaryDate || null,
      });
      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }
      await appAlert("Celebration dates saved for milestone reward offers.", {
        variant: "success",
      });
    });
  }

  return (
    <div className="space-y-6">
      {/* Summary & Tier Progress */}
      <div className="grid gap-6 md:grid-cols-12">
        <div className="rounded-3xl border border-[#e5d9cc] bg-gradient-to-br from-[#3b0f14] to-[#681c23] p-6 text-white md:col-span-7">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wider uppercase">
              <Award className="size-3.5" />
              Vidyora {account.tier}
            </span>
            <span className="text-xs text-white/80">
              {rules.pointsPer100Inr} pts per ₹100 spent
            </span>
          </div>

          <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs text-white/75 uppercase">Available Balance</p>
              <p className="mt-1 font-serif text-4xl font-semibold">
                {account.pointsBalance.toLocaleString("en-IN")} pts
              </p>
              <p className="mt-1 text-xs text-white/80">
                Approx value: ₹
                {(account.pointsBalance * rules.pointValueInr).toLocaleString("en-IN")}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-white/75">Lifetime Earned</p>
              <p className="font-semibold">
                {account.lifetimePoints.toLocaleString("en-IN")} pts
              </p>
            </div>
          </div>

          <div className="mt-6">
            <div className="flex justify-between text-xs text-white/85">
              <span>{nextTier ? `Next Tier: Vidyora ${nextTier.name}` : "Top Tier Unlocked"}</span>
              <span>
                {nextTier
                  ? `${Math.max(0, nextTier.threshold - account.lifetimePoints)} pts to go`
                  : "100%"}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-[#e6c387] transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="mt-3 flex justify-between text-[10px] text-white/70">
              {TIER_ORDER.map((t) => (
                <span key={t} className={account.tier === t ? "font-bold text-white" : ""}>
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Referral Card */}
        <div className="flex flex-col justify-between rounded-3xl border border-[#e5d9cc] bg-white p-6 md:col-span-5">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8b2e2e] uppercase">
              <Users className="size-3.5" />
              Refer &amp; Earn
            </span>
            <h2 className="mt-2 font-serif text-xl text-[#2b1a16]">
              Invite Friends to Vidyora
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-neutral-600">
              Earn <strong>{rules.referralBonusReferrer} points</strong> when a friend places
              their first paid order using your code. They get{" "}
              <strong>{rules.referralBonusReferee} welcome points</strong> too!
            </p>

            <div className="mt-4 flex items-center justify-between rounded-xl border border-[#e5d9cc] bg-[#faf8f6] px-4 py-3">
              <code className="font-mono text-base font-bold tracking-wider text-[#8b2e2e]">
                {account.referralCode}
              </code>
              <button
                type="button"
                onClick={handleCopyReferral}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#2b1a16] hover:text-[#8b2e2e]"
              >
                <Copy className="size-3.5" />
                Copy
              </button>
            </div>
            <p className="mt-2 text-xs text-neutral-500">
              Successful referrals credited: <strong>{data.referralsCount}</strong>
            </p>
          </div>

          {!data.hasClaimedReferral ? (
            <form onSubmit={handleClaimReferral} className="mt-4 flex gap-2 border-t pt-4">
              <input
                type="text"
                value={referralInput}
                onChange={(e) => setReferralInput(e.target.value)}
                placeholder="Have a friend's code?"
                className="h-9 flex-1 rounded-lg border border-neutral-200 px-3 text-xs uppercase"
              />
              <Button type="submit" size="sm" disabled={pending}>
                Apply
              </Button>
            </form>
          ) : (
            <p className="mt-4 border-t pt-3 text-xs text-emerald-700">
              Referral code linked to your account.
            </p>
          )}
        </div>
      </div>

      {/* Birthday & Anniversary Bonus Dates */}
      <form
        onSubmit={handleSaveDates}
        className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-[#e5d9cc] bg-white p-5"
      >
        <div className="max-w-md">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8b2e2e] uppercase">
            <Calendar className="size-3.5" />
            Celebration Perks ({rules.birthdayBonusPoints} bonus pts eligible)
          </p>
          <p className="mt-1 text-xs text-neutral-600">
            Save your birthday month &amp; anniversary so Vidyora can unlock seasonal gifting perks.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-neutral-500">
              Birth Month
            </label>
            <select
              value={birthdayMonth}
              onChange={(e) => setBirthdayMonth(e.target.value)}
              className="h-9 rounded-lg border border-neutral-200 px-2.5 text-xs"
            >
              <option value="">Not set</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {new Date(2026, m - 1, 1).toLocaleString("en-IN", { month: "long" })}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-neutral-500">
              Anniversary
            </label>
            <input
              type="date"
              value={anniversaryDate}
              onChange={(e) => setAnniversaryDate(e.target.value)}
              className="h-9 rounded-lg border border-neutral-200 px-2.5 text-xs"
            />
          </div>
          <Button type="submit" size="sm" variant="outline" disabled={pending}>
            Save Dates
          </Button>
        </div>
      </form>

      {/* Auditable Ledger */}
      <div className="rounded-2xl border border-[#e5d9cc] bg-white p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-xl text-[#2b1a16]">Reward Ledger</h2>
          <span className="inline-flex items-center gap-1 text-xs text-neutral-500">
            <Sparkles className="size-3.5 text-[#8b2e2e]" />
            Auditable transaction history
          </span>
        </div>

        {data.transactions.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-neutral-200 py-8 text-center">
            <Gift className="mx-auto size-7 text-[#8b2e2e]/50" />
            <p className="mt-2 text-sm font-medium text-[#2b1a16]">
              No reward transactions yet
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Complete your first paid Vidyora order or invite friends to begin earning points.
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-neutral-500 uppercase">
                  <th className="py-2.5 pr-3">Date</th>
                  <th className="py-2.5 pr-3">Activity</th>
                  <th className="py-2.5 pr-3 text-right">Points</th>
                  <th className="py-2.5 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {data.transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 pr-3 text-neutral-500">
                      {new Date(tx.createdAt).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </td>
                    <td className="py-3 pr-3 font-medium text-[#2b1a16]">
                      {tx.description}
                    </td>
                    <td
                      className={`py-3 pr-3 text-right font-semibold ${
                        tx.points >= 0 ? "text-emerald-700" : "text-red-700"
                      }`}
                    >
                      {tx.points >= 0 ? `+${tx.points}` : tx.points}
                    </td>
                    <td className="py-3 text-right font-medium text-neutral-700">
                      {tx.balanceAfter}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
