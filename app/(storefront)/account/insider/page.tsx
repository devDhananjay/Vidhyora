import { notFound } from "next/navigation";
import { requireAuthOrRedirect } from "@/lib/auth-helpers";
import prisma from "@/lib/prisma";
import { getInsiderClubConfig, syncInsiderMembership } from "@/lib/loyalty/insider-club";
import { changeInsiderMembership } from "@/actions/account/insider-club";
import { Button } from "@/components/ui/button";

export default async function InsiderClubPage() {
  const config = await getInsiderClubConfig();
  if (!config.isEnabled) notFound();
  const session = await requireAuthOrRedirect("/account/insider");
  const tier = await syncInsiderMembership(session.user.id);
  const history = await prisma.insiderMembershipEvent.findMany({
    where: { userId: session.user.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 30,
  });

  const isMember = Boolean(history[0]?.isMember);

  return (
    <main className="container mx-auto max-w-3xl space-y-5 px-4 py-10">
      <h1 className="font-serif text-3xl text-brand">Vidyora Insider Club</h1>
      {tier ? (
        <section className="space-y-3 rounded-lg border p-5">
          <h2 className="text-lg font-medium">{tier} membership</h2>
          {config.tiers[tier].benefits && <p className="whitespace-pre-line">{config.tiers[tier].benefits}</p>}
          {config.tiers[tier].earlyAccess && <p className="whitespace-pre-line">{config.tiers[tier].earlyAccess}</p>}
          {config.tiers[tier].offerCode && <p>Member coupon <code>{config.tiers[tier].offerCode}</code></p>}
        </section>
      ) : <p>{isMember ? "Your membership is active. Earn more lifetime points to qualify for tier benefits." : "Join to see the benefits available at your lifetime points tier."}</p>}
      <form action={changeInsiderMembership}>
        <Button name="intent" value={isMember ? "leave" : "join"} variant={isMember ? "outline" : "default"}>
          {isMember ? "Leave Insider Club" : "Join Insider Club"}
        </Button>
      </form>
      {history.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-serif text-xl text-brand">Membership history</h2>
          <ul className="space-y-1">
            {history.map((event) => <li key={event.id}>{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(event.createdAt)} · {event.tier ?? (event.isMember ? "Member · tier eligibility pending" : "Membership ended")}</li>)}
          </ul>
        </section>
      )}
    </main>
  );
}
