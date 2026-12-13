import Link from "next/link";
import { redirect } from "next/navigation";
import { requireSuperAdmin } from "@/lib/auth-helpers";
import prisma from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils";
import { GiftCardPurchaseRefundForm } from "@/components/admin/gift-card-purchase-refund-form";

export default async function GiftCardRefundsPage({ searchParams }: { searchParams: Promise<{ reference?: string }> }) {
  try { await requireSuperAdmin(); } catch { redirect("/admin"); }

  const { reference } = await searchParams;
  const search = reference?.trim().slice(0, 128);
  const cards = await prisma.digitalGiftCard.findMany({
    where: { gatewayPaymentId: { not: null }, ...(search ? {
      OR: [{ id: search }, { gatewayPaymentId: search }, { gatewayOrderId: search }],
    } : {}) },
    orderBy: { createdAt: "desc" }, take: 30,
    include: { purchaseRefunds: { orderBy: { createdAt: "desc" } } },
  });
  const currency = (paise: number) => formatCurrency(paise / 100);

  return <main className="space-y-4">
    <h1 className="font-serif text-3xl text-brand">Gift card purchase refunds</h1>
    <p>Use the original gift card payment. Requests can cover unused value on unclaimed or self-claimed cards.</p>
    <form className="flex flex-wrap items-end gap-2">
      <label className="text-sm">Card, Razorpay payment or order reference
        <input className="ml-2 rounded-md border px-2 py-1" name="reference" defaultValue={search} maxLength={128} />
      </label>
      <button className="rounded-md border px-3 py-1 text-sm">Find purchase</button>
    </form>
    <Link href="/admin/gift-vouchers" className="text-sm underline">Private vouchers</Link>
    {cards.length === 0 && <p>No captured card purchases found.</p>}
    {cards.map((card) => {
      const active = card.purchaseRefunds.find(({ status }) => status === "REQUESTED" || status === "PENDING");
      const canRefund = card.activatedAt && !card.suspended && card.balancePaise > 0 &&
        (!card.ownerId || card.ownerId === card.purchaserId);
      return <section key={card.id} className="space-y-2 rounded-md border bg-white p-4">
        <h2 className="font-medium">{currency(card.faceValuePaise)} gift card</h2>
        <p className="break-all text-sm">{card.gatewayPaymentId}</p>
        <p className="text-sm">Available {currency(card.suspended ? 0 : card.balancePaise)} · Refunded {currency(card.purchaseRefundedPaise)} · On hold for refund {currency(card.purchaseRefundPendingPaise)}</p>
        {card.purchaseRefunds.length > 0 && <ul className="list-disc space-y-1 pl-4 text-sm">
          {card.purchaseRefunds.map((request) => <li key={request.id}>
            {currency(request.amountPaise)} · {request.status.toLowerCase()}{request.gatewayRefundId && ` · ${request.gatewayRefundId}`}
            {request.providerError && ` · ${request.providerError}`}
          </li>)}
        </ul>}
        <GiftCardPurchaseRefundForm cardId={card.id} requestId={active?.id} canRefund={Boolean(canRefund)} />
      </section>;
    })}
  </main>;
}
