"use client";

import { useState, useTransition } from "react";
import { updateAdminLoyaltyRules } from "@/actions/admin/loyalty-config";
import type { LoyaltyRuleSet } from "@/lib/loyalty/loyalty-engine";
import { Button } from "@/components/ui/button";
import { appAlert } from "@/components/shared/app-dialog";

export function LoyaltyConfigForm({ initial }: { initial: LoyaltyRuleSet }) {
  const [form, setForm] = useState<LoyaltyRuleSet>(initial);
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateAdminLoyaltyRules(form);
      if (res.success) {
        await appAlert("Loyalty & referral rules saved and audited.", {
          variant: "success",
        });
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="grid gap-5 rounded-2xl border bg-white p-6 sm:grid-cols-2 lg:grid-cols-3"
    >
      <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-between border-b pb-4">
        <div>
          <h2 className="text-lg font-semibold">Vidyora Loyalty Rules</h2>
          <p className="text-xs text-muted-foreground">
            Changes apply cleanly to future order credits, referrals, and tier upgrades.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={form.isEnabled}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, isEnabled: e.target.checked }))
            }
          />
          Program Enabled
        </label>
      </div>

      {(
        [
          ["pointsPer100Inr", "Points Earned per ₹100"],
          ["pointValueInr", "1 Point Value (₹)"],
          ["silverThreshold", "Silver Tier Threshold (pts)"],
          ["goldThreshold", "Gold Tier Threshold (pts)"],
          ["platinumThreshold", "Platinum Tier Threshold (pts)"],
          ["eliteThreshold", "Elite Tier Threshold (pts)"],
          ["referralBonusReferrer", "Referrer Bonus (pts)"],
          ["referralBonusReferee", "Referee Welcome Bonus (pts)"],
          ["birthdayBonusPoints", "Birthday Bonus (pts)"],
          ["pointsExpiryDays", "Points Expiry (Days)"],
        ] as const
      ).map(([key, label]) => (
        <div key={key}>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            {label}
          </label>
          <input
            type="number"
            step={key === "pointValueInr" ? "0.1" : "1"}
            value={form[key]}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                [key]: Number(e.target.value) || 0,
              }))
            }
            className="h-10 w-full rounded-lg border px-3 text-sm"
          />
        </div>
      ))}

      <div className="sm:col-span-2 lg:col-span-3 pt-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save Loyalty Configuration"}
        </Button>
      </div>
    </form>
  );
}
