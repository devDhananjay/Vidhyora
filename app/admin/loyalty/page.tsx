import Link from "next/link";
import { isSuperAdmin } from "@/lib/roles";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth-helpers";
import { getAdminLoyaltyRules } from "@/actions/admin/loyalty-config";
import { LoyaltyConfigForm } from "@/components/admin/loyalty-config-form";

export const metadata: Metadata = {
  title: "Loyalty & Referral Configuration | Vidyora Admin",
};

export default async function AdminLoyaltyPage() {
  const session = await requireAdmin();
  const rules = await getAdminLoyaltyRules();

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="font-serif text-2xl text-brand">
          Loyalty, Membership Tiers &amp; Referrals
        </h1>
        <p className="text-sm text-muted-foreground">
          Configure Vidyora Silver, Gold, Platinum and Elite point rates and referral incentives.
        </p>
      </div>
      {isSuperAdmin(session.user.role) && <Link className="inline-block underline" href="/admin/loyalty/insider">Configure Insider Club</Link>}
      <LoyaltyConfigForm initial={rules} />
    </div>
  );
}
