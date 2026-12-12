import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import prisma from "@/lib/prisma";
import { requireAuthOrRedirect } from "@/lib/auth-helpers";
import { AlertsManager, type AlertItemRow } from "@/components/account/alerts-manager";
import { ROUTES } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Price & Restock Alerts",
  description: "Manage your Vidyora price-drop and back-in-stock notifications.",
};

export default async function AccountAlertsPage() {
  const session = await requireAuthOrRedirect("/account/alerts");

  const rows = await prisma.productAlert.findMany({
    where: { userId: session.user.id, active: true },
    orderBy: { createdAt: "desc" },
    include: {
      product: {
        select: {
          id: true,
          slug: true,
          name: true,
          basePrice: true,
          thumbnail: true,
          images: {
            where: { kind: { not: "VIDEO" } },
            orderBy: { sortOrder: "asc" },
            take: 1,
          },
        },
      },
    },
  });

  const formatted: AlertItemRow[] = rows.map((r) => ({
    id: r.id,
    type: r.type,
    targetPrice: r.baselinePrice ? Number(r.baselinePrice) : null,
    createdAt: r.createdAt.toISOString(),
    product: {
      id: r.product.id,
      slug: r.product.slug,
      name: r.product.name,
      basePrice: Number(r.product.basePrice),
      image: r.product.images[0]?.url || r.product.thumbnail || null,
    },
  }));

  return (
    <div className="bg-[#faf8f6]">
      <div className="mx-auto max-w-4xl px-4 py-10 md:px-6 md:py-14">
        <Link
          href={ROUTES.account}
          className="inline-flex items-center gap-2 text-sm text-[#8b2e2e] hover:underline"
        >
          <ArrowLeft className="size-4" />
          Back to Account
        </Link>

        <h1 className="mt-4 font-serif text-3xl text-brand sm:text-4xl">
          Price &amp; Restock Alerts
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Track active back-in-stock and target price notifications.
        </p>

        <div className="mt-8">
          <AlertsManager initial={formatted} />
        </div>
      </div>
    </div>
  );
}
