import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { digitalGiftCardsEnabled, giftCardCode, giftCardCodeHash, GIFT_CARD_VALUES } from "@/lib/gifting/digital-gift-cards";
import { CheckGiftCardPayment, GiftCardForms } from "@/components/checkout/gift-card-forms";
import { formatCurrency } from "@/lib/utils";

export const metadata: Metadata = { title: "Digital Gift Cards", robots: { index: false, follow: true } };

export default async function DigitalGiftCardsPage() {
  const salesEnabled = digitalGiftCardsEnabled();

  const session = await auth();
  const userId = session?.user?.id;
  const cards = userId ? await safeSchemaQuery(() => prisma.digitalGiftCard.findMany({
    where: { OR: [{ purchaserId: userId }, { ownerId: userId }] },
    orderBy: { createdAt: "desc" },
  }), []) : [];
  if (!salesEnabled && cards.length === 0) notFound();

  return (
    <main className="container mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-serif text-4xl text-brand">Vidyora Gift Cards</h1>
      {salesEnabled && <>
        <p className="mt-3 text-muted-foreground">Share a digital gift card with someone you love. They can claim it with their Vidyora account and use the balance across eligible orders.</p>
        {userId ? <GiftCardForms values={GIFT_CARD_VALUES} /> :
          <Link className="mt-6 inline-block underline underline-offset-4" href="/login?callbackUrl=/gift-cards">Sign in to buy or claim a gift card</Link>}
      </>}
      {cards.length ? (
        <section className="mt-10">
          <h2 className="mb-4 font-serif text-2xl text-brand">Your gift cards</h2>
          <ul className="space-y-3">
            {cards.map((card) => {
              const purchasedByYou = card.purchaserId === userId;
              const fullyRefunded = card.purchaseRefundedPaise === card.faceValuePaise;
              const originalCode = salesEnabled && !card.ownerId && card.purchaserId === userId && card.activatedAt && !card.suspended ? giftCardCode(card.id) : null;
              const shareable = originalCode && giftCardCodeHash(originalCode) === card.codeHash ? originalCode : null;
              return (
                <li key={card.id} className="rounded-lg border p-4 text-sm">
                  <p className="font-medium">{formatCurrency(card.faceValuePaise / 100)} gift card</p>
                  {purchasedByYou && card.purchaseRefundedPaise > 0 &&
                    <p>Refunded to original payment {formatCurrency(card.purchaseRefundedPaise / 100)}</p>}
                  {purchasedByYou && card.purchaseRefundPendingPaise > 0 && <p>Refund status under review</p>}
                  {fullyRefunded ? <p>Gift card closed</p> :
                    card.suspended ? <p>Card on hold. Contact customer support for help.</p> :
                    card.ownerId === userId ? <p>Gift card balance {formatCurrency(card.balancePaise / 100)}</p> :
                    card.ownerId ? <p>Claimed by your recipient</p> :
                    shareable ? <p>Share this code privately <code className="block break-all font-medium">{shareable}</code></p> :
                    card.activatedAt ? <p>Contact customer support to retrieve your gift card code.</p> :
                    <><p>Awaiting payment confirmation</p><CheckGiftCardPayment id={card.id} /></>}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
