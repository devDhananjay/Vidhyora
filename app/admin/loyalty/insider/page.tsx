import { requireSuperAdmin } from "@/lib/auth-helpers";
import { getInsiderClubConfig, INSIDER_TIERS } from "@/lib/loyalty/insider-club";
import { saveInsiderClub } from "@/actions/admin/insider-club";
import { Button } from "@/components/ui/button";

export default async function AdminInsiderClub() {
  await requireSuperAdmin();
  const config = await getInsiderClubConfig();

  return (
    <main className="max-w-3xl space-y-5 p-6">
      <h1 className="font-serif text-2xl text-brand">Vidyora Insider Club</h1>
      <form action={saveInsiderClub} className="space-y-5">
        {INSIDER_TIERS.map((tier) => (
          <fieldset className="space-y-3 rounded-lg border px-4 pb-4" key={tier}>
            <legend className="px-2 font-medium">{tier}</legend>
            <label className="block text-sm">Minimum lifetime points
              <input className="block rounded border p-2" name={`${tier}-minimumPoints`} type="number" required min={0} defaultValue={config.tiers[tier].minimumPoints} />
            </label>
            <label className="block text-sm">Member benefits
              <textarea className="block w-full rounded border p-2" name={`${tier}-benefits`} maxLength={1000} defaultValue={config.tiers[tier].benefits} />
            </label>
            <label className="block text-sm">Early access announcement
              <textarea className="block w-full rounded border p-2" name={`${tier}-earlyAccess`} maxLength={1000} defaultValue={config.tiers[tier].earlyAccess} />
            </label>
            <label className="block text-sm">Exclusive coupon code
              <input className="block rounded border p-2" name={`${tier}-offerCode`} pattern="INSIDER-[A-Z0-9\x2d]{1,36}" placeholder="INSIDER-…" defaultValue={config.tiers[tier].offerCode} />
            </label>
          </fieldset>
        ))}
        <label className="flex items-center gap-2 text-sm font-medium">
          <input name="approved" type="checkbox" defaultChecked={config.isEnabled} />
          Benefits have business approval. Enable Insider Club.
        </label>
        <Button>Save membership settings</Button>
      </form>
    </main>
  );
}
