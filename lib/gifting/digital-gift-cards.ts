import { createHash, createHmac } from "node:crypto";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { lockGiftCard, recalculateGiftCardBalance } from "@/lib/gifting/gift-card-balance";
import { reconcileGiftCardPurchase } from "@/lib/gifting/gift-card-purchase-refunds";
import { razorpayService } from "@/lib/payments/razorpay-service";

export const GIFT_CARD_VALUES = [500, 1000, 2000, 5000] as const;

export function digitalGiftCardsEnabled() {
  const mode = process.env.DIGITAL_GIFT_CARDS_MODE;
  return (mode === "test" || mode === "live") &&
    Boolean(process.env.RAZORPAY_KEY_ID?.startsWith(`rzp_${mode}_`)) &&
    Boolean(process.env.RAZORPAY_KEY_SECRET) &&
    Boolean(process.env.RAZORPAY_WEBHOOK_SECRET) &&
    (process.env.DIGITAL_GIFT_CARD_CODE_SECRET?.length ?? 0) >= 32 &&
    Boolean(process.env.DIGITAL_GIFT_CARD_SELLER_IDS?.trim());
}

export function eligibleGiftCardSellers(items: Array<{ product: { sellerId: string } }>) {
  const eligible = new Set(process.env.DIGITAL_GIFT_CARD_SELLER_IDS?.split(",").map((id) => id.trim()).filter(Boolean));
  return items.length > 0 && items.every(({ product }) => eligible.has(product.sellerId));
}

export function giftCardCode(id: string) {
  const secret = process.env.DIGITAL_GIFT_CARD_CODE_SECRET;
  if (!secret || secret.length < 32) throw new Error("Gift card code key is unavailable");
  return `VIDGC-${createHmac("sha256", secret).update(id).digest("hex").slice(0, 32).toUpperCase()}`;
}

export function giftCardCodeHash(code: string) {
  return createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
}

export async function claimGiftCardForUser(userId: string, code: string) {
  const claimed = await prisma.digitalGiftCard.updateMany({
    where: { codeHash: giftCardCodeHash(code), suspended: false, activatedAt: { not: null },
      OR: [{ ownerId: null }, { ownerId: userId }] },
    data: { ownerId: userId },
  });
  return claimed.count === 1;
}

export async function fulfillDigitalGiftCard(gatewayOrderId: string, gatewayPaymentId: string, purchaserId?: string) {
  const card = await prisma.digitalGiftCard.findUnique({ where: { gatewayOrderId } });
  if (!card || (purchaserId && card.purchaserId !== purchaserId)) return false;
  if (card.gatewayPaymentId) {
    if (card.gatewayPaymentId !== gatewayPaymentId) throw new Error("Gift card payment does not match");
    return true;
  }

  const payment = await razorpayService.getPaymentDetails(gatewayPaymentId);
  if (payment.id !== gatewayPaymentId || payment.order_id !== gatewayOrderId ||
      payment.amount !== card.faceValuePaise || payment.currency !== "INR") {
    throw new Error("Gift card payment does not match");
  }
  if (payment.status !== "captured" && payment.status !== "refunded") {
    if (purchaserId) return false;
    throw new Error("Gift card payment has not been captured");
  }

  if (payment.status === "refunded" || (payment.amount_refunded ?? 0) > 0) {
    await reconcileGiftCardPurchase(card.id, gatewayPaymentId);
    return true;
  }
  await prisma.digitalGiftCard.updateMany({
    where: { id: card.id, gatewayPaymentId: null },
    data: { gatewayPaymentId, activatedAt: new Date(), balancePaise: card.faceValuePaise },
  });
  return true;
}

export class GiftCardBalanceChangedError extends Error {
  constructor() {
    super("Your gift card payment changed. Review checkout and try again.");
    this.name = "GiftCardBalanceChangedError";
  }
}

export type GiftCardCharge = { cardId: string; amountPaise: number };

type Transaction = Prisma.TransactionClient;

export async function reserveGiftCard(tx: Transaction, userId: string, checkoutRef: string, charge: GiftCardCharge) {
  const changed = await tx.digitalGiftCard.updateMany({
    where: {
      id: charge.cardId, ownerId: userId, suspended: false, activatedAt: { not: null },
      balancePaise: { gte: charge.amountPaise },
    },
    data: { balancePaise: { decrement: charge.amountPaise } },
  });
  if (!changed.count) throw new GiftCardBalanceChangedError();
  await tx.giftCardSpend.create({ data: { checkoutRef, ...charge } });
}

export async function releaseGiftCard(tx: Transaction, checkoutRef: string) {
  const spend = await tx.giftCardSpend.findUnique({ where: { checkoutRef } });
  if (!spend) return;
  const released = await tx.giftCardSpend.updateMany({
    where: { id: spend.id, releasedAt: null, orderId: null },
    data: { releasedAt: new Date(), restoredPaise: spend.amountPaise },
  });
  if (released.count) {
    await lockGiftCard(tx, spend.cardId);
    await recalculateGiftCardBalance(tx, spend.cardId);
  }
}

export async function settleGiftCard(tx: Transaction, checkoutRef: string, orderId: string) {
  const settled = await tx.giftCardSpend.updateMany({
    where: { checkoutRef, releasedAt: null, orderId: null }, data: { orderId },
  });
  if (!settled.count) throw new GiftCardBalanceChangedError();
  const card = await tx.$queryRaw<Array<{ suspended: boolean }>>`
    SELECT card.suspended FROM "DigitalGiftCard" card JOIN "GiftCardSpend" spend ON spend."cardId" = card.id
    WHERE spend."checkoutRef" = ${checkoutRef} FOR UPDATE OF card
  `;
  if (card[0]?.suspended !== false) throw new GiftCardBalanceChangedError();
}

export async function restoreGiftCard(tx: Transaction, orderId: string, amountPaise?: number) {
  const spend = await tx.giftCardSpend.findUnique({ where: { orderId } });
  if (!spend) return;
  const remaining = spend.amountPaise - spend.restoredPaise;
  const restore = Math.min(remaining, amountPaise ?? remaining);
  if (restore <= 0) return;
  const changed = await tx.giftCardSpend.updateMany({
    where: { id: spend.id, restoredPaise: spend.restoredPaise },
    data: { restoredPaise: { increment: restore } },
  });
  if (!changed.count) throw new GiftCardBalanceChangedError();
  await lockGiftCard(tx, spend.cardId);
  await recalculateGiftCardBalance(tx, spend.cardId);
}
