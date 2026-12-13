import type { DigitalGiftCard, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { RazorpayRefundRequestError, razorpayService, type RazorpayRefund } from "@/lib/payments/razorpay-service";
import { lockGiftCard, recalculateGiftCardBalance } from "@/lib/gifting/gift-card-balance";

type Transaction = Prisma.TransactionClient;
type RefundEvent = { id: string; status: "pending" | "processed" | "failed" };
const openStatuses = ["REQUESTED", "PENDING"];
const transactionOptions = { timeout: 40_000 };

export class GiftCardRefundError extends Error {}

async function syncCardRefunds(tx: Transaction, card: DigitalGiftCard, paymentId: string, event?: RefundEvent) {
  const payment = await razorpayService.getPaymentDetails(paymentId);
  if (payment.id !== paymentId || payment.order_id !== card.gatewayOrderId ||
      payment.currency !== "INR" || payment.amount !== card.faceValuePaise ||
      !["captured", "refunded"].includes(payment.status) ||
      (card.gatewayPaymentId && card.gatewayPaymentId !== paymentId)) {
    throw new GiftCardRefundError("Razorpay payment does not match the gift card purchase.");
  }

  const refunds = await razorpayService.getPaymentRefunds(paymentId);
  const byId = new Map<string, RazorpayRefund>();
  const byReceipt = new Map<string, RazorpayRefund>();
  for (const refund of refunds) {
    if (refund.payment_id !== paymentId || refund.currency !== "INR" ||
        !Number.isSafeInteger(refund.amount) || refund.amount <= 0 || refund.amount > card.faceValuePaise ||
        !["processed", "pending", "failed"].includes(refund.status) || byId.has(refund.id)) {
      throw new GiftCardRefundError("Razorpay returned inconsistent refund records.");
    }
    byId.set(refund.id, refund);
    if (refund.receipt) byReceipt.set(refund.receipt, refund);
  }

  if (event) {
    const record = byId.get(event.id);
    if (!record || (event.status !== "pending" && record.status !== event.status)) {
      throw new GiftCardRefundError("Razorpay has not published the refund event status yet.");
    }
  }

  const processed = refunds.filter((refund) => refund.status === "processed").reduce((sum, refund) => sum + refund.amount, 0);
  let pending = refunds.filter((refund) => refund.status === "pending").reduce((sum, refund) => sum + refund.amount, 0);
  if (processed + pending > card.faceValuePaise ||
      (card.purchaseRefundVerifiedAt && processed < card.purchaseRefundedPaise) ||
      (payment.status === "refunded" && processed !== card.faceValuePaise)) {
    throw new GiftCardRefundError("Razorpay refund totals need reconciliation.");
  }

  // A rejected request can still turn up in a later provider snapshot after an
  // uncertain response. Match its original receipt before releasing any funds.
  const requests = await tx.giftCardPurchaseRefund.findMany({
    where: { cardId: card.id, status: { in: [...openStatuses, "REJECTED"] } },
  });
  for (const request of requests) {
    const refund = (request.gatewayRefundId && byId.get(request.gatewayRefundId)) || byReceipt.get(request.id);
    if (!refund) {
      if (openStatuses.includes(request.status)) pending += request.amountPaise;
      continue;
    }
    if (refund.amount !== request.amountPaise || (request.gatewayRefundId && refund.id !== request.gatewayRefundId)) {
      throw new GiftCardRefundError("Razorpay refund does not match the saved request.");
    }
    const status = refund.status.toUpperCase();
    if (status === "PENDING" && request.status === "REJECTED" && requests.some((other) =>
      other.id !== request.id && openStatuses.includes(other.status))) {
      // Keep the newer local request on hold. The unexpected provider refund
      // still counts in the card balance and can reconcile once it is final.
      continue;
    }
    await tx.giftCardPurchaseRefund.update({
      where: { id: request.id }, data: { status, gatewayRefundId: refund.id, providerError: null },
    });
  }

  await tx.digitalGiftCard.update({
    where: { id: card.id }, data: {
      activatedAt: card.activatedAt ?? new Date(),
      gatewayPaymentId: paymentId,
      purchaseRefundedPaise: processed,
      purchaseRefundPendingPaise: pending,
      purchaseRefundVerifiedAt: new Date(),
    },
  });
  await recalculateGiftCardBalance(tx, card.id);
}

async function getLockedCard(tx: Transaction, cardId: string) {
  await lockGiftCard(tx, cardId);
  return tx.digitalGiftCard.findUniqueOrThrow({ where: { id: cardId } });
}

export async function reconcileGiftCardPurchase(cardId: string, paymentId?: string, event?: RefundEvent) {
  return prisma.$transaction(async (tx) => {
    const card = await getLockedCard(tx, cardId);
    const providerId = paymentId ?? card.gatewayPaymentId;
    if (!providerId) throw new GiftCardRefundError("This card has no captured payment.");
    await syncCardRefunds(tx, card, providerId, event);
  }, transactionOptions);
}

export async function reconcileGiftCardRefundWebhook(paymentId: string, event: RefundEvent, searchOrder: boolean) {
  if (!/^pay_[A-Za-z0-9]+$/.test(paymentId) || !/^rfnd_[A-Za-z0-9]+$/.test(event.id)) return;
  const known = await prisma.digitalGiftCard.findUnique({
    where: { gatewayPaymentId: paymentId }, select: { id: true },
  });
  if (known) return reconcileGiftCardPurchase(known.id, paymentId, event);
  if (!searchOrder) return;

  const payment = await razorpayService.getPaymentDetails(paymentId);
  if (!payment.order_id) return;
  const card = await prisma.digitalGiftCard.findUnique({
    where: { gatewayOrderId: payment.order_id }, select: { id: true },
  });
  if (card) await reconcileGiftCardPurchase(card.id, paymentId, event);
}

export async function requestGiftCardPurchaseRefund(cardId: string, amountPaise: number, actor: { id: string; role: string }) {
  const request = await prisma.$transaction(async (tx) => {
    const card = await getLockedCard(tx, cardId);
    if (!card.gatewayPaymentId || !card.activatedAt) throw new GiftCardRefundError("Only captured gift card purchases can be refunded.");

    const active = await tx.giftCardPurchaseRefund.findFirst({
      where: { cardId, status: { in: openStatuses } },
    });
    if (active) throw new GiftCardRefundError("A refund is already open. Check or resume that request.");

    await syncCardRefunds(tx, card, card.gatewayPaymentId);
    const current = await tx.digitalGiftCard.findUniqueOrThrow({ where: { id: cardId } });
    if (current.ownerId && current.ownerId !== current.purchaserId) {
      throw new GiftCardRefundError("A recipient has claimed this card. Review the purchase with support before refunding.");
    }
    if (current.suspended || !Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > current.balancePaise) {
      throw new GiftCardRefundError("The refund exceeds the available balance or the card is on hold.");
    }
    if (await tx.giftCardSpend.findFirst({ where: { cardId, orderId: null, releasedAt: null }, select: { id: true } })) {
      throw new GiftCardRefundError("This card is in checkout. Wait for the checkout to complete or expire.");
    }
    const created = await tx.giftCardPurchaseRefund.create({
      data: { cardId, amountPaise, requestedById: actor.id, status: "REQUESTED" },
    });
    await tx.digitalGiftCard.update({
      where: { id: cardId }, data: { purchaseRefundPendingPaise: amountPaise, suspended: true },
    });
    await tx.auditLog.create({ data: {
      actorId: actor.id, actorRole: actor.role, action: "GIFT_CARD_PURCHASE_REFUND_REQUEST",
      entityType: "DigitalGiftCard", entityId: cardId, metadata: { requestId: created.id, amountPaise },
    } });
    return created;
  }, transactionOptions);
  return submitGiftCardPurchaseRefund(cardId, request.id);
}

export async function submitGiftCardPurchaseRefund(cardId: string, requestId: string) {
  const submitted = await prisma.$transaction(async (tx) => {
    const card = await getLockedCard(tx, cardId);
    const paymentId = card.gatewayPaymentId;
    if (!paymentId) throw new GiftCardRefundError("This card has no captured payment.");
    const where = { id: requestId, cardId };
    let request = await tx.giftCardPurchaseRefund.findFirstOrThrow({ where });
    if (!openStatuses.includes(request.status)) return request;

    await syncCardRefunds(tx, card, paymentId);
    request = await tx.giftCardPurchaseRefund.findFirstOrThrow({ where });
    if (request.status !== "REQUESTED" || request.gatewayRefundId) return request;

    const current = await tx.digitalGiftCard.findUniqueOrThrow({ where: { id: cardId } });
    if (current.balancePaise < request.amountPaise || current.purchaseRefundPendingPaise !== request.amountPaise) {
      throw new GiftCardRefundError("Another refund or purchase change needs reconciliation before this request can continue.");
    }

    let refund: RazorpayRefund;
    try {
      refund = await razorpayService.refundPayment(paymentId, request.amountPaise / 100, request.id, request.id);
    } catch (error) {
      // The gateway may have accepted the request despite an interrupted reply.
      // Reconcile by receipt before treating any rejection as final.
      await syncCardRefunds(tx, current, paymentId);
      const reconciled = await tx.giftCardPurchaseRefund.findFirstOrThrow({ where });
      if (reconciled.status !== "REQUESTED") return reconciled;
      const rejected = error instanceof RazorpayRefundRequestError &&
        error.httpStatus === 400 && !/duplicate|already|progress|idempotenc|retry/i.test(error.message);
      const providerError = rejected ? error.message.slice(0, 300) : "Delivery uncertain. Check status or resume this same request.";
      await tx.giftCardPurchaseRefund.update({
        where: { id: requestId }, data: { providerError, ...(rejected ? { status: "REJECTED" } : {}) },
      });
      if (rejected) {
        await tx.digitalGiftCard.update({
          where: { id: cardId }, data: { purchaseRefundPendingPaise: { decrement: request.amountPaise } },
        });
        await recalculateGiftCardBalance(tx, cardId);
      }
      return tx.giftCardPurchaseRefund.findFirstOrThrow({ where });
    }

    if (!refund.id || refund.payment_id !== paymentId || refund.amount !== request.amountPaise || refund.currency !== "INR" ||
        !["pending", "processed", "failed"].includes(refund.status)) {
      throw new GiftCardRefundError("Razorpay returned an uncertain refund result. Check this request before retrying.");
    }
    await tx.giftCardPurchaseRefund.update({
      where: { id: requestId }, data: { status: "PENDING", gatewayRefundId: refund.id, providerError: null },
    });
    // Keep the provider ID even if the refund list is temporarily unavailable.
    return tx.giftCardPurchaseRefund.findFirstOrThrow({ where });
  }, transactionOptions);

  if (submitted.status !== "PENDING") return submitted;
  try {
    await reconcileGiftCardPurchase(cardId);
    return prisma.giftCardPurchaseRefund.findUniqueOrThrow({ where: { id: requestId } });
  } catch {
    // The request and provider ID are durable. A webhook or status check can
    // confirm the outcome after Razorpay publishes the canonical record.
    return submitted;
  }
}

export async function reconcileOpenGiftCardPurchaseRefunds() {
  const requests = await prisma.giftCardPurchaseRefund.findMany({
    where: { status: { in: openStatuses } },
    orderBy: { updatedAt: "asc" },
    take: 2,
    select: { id: true, cardId: true },
  });
  const results = await Promise.allSettled(requests.map(async ({ cardId, id }) => {
    try {
      await reconcileGiftCardPurchase(cardId);
    } finally {
      await prisma.giftCardPurchaseRefund.updateMany({
        where: { id, status: { in: openStatuses } }, data: { updatedAt: new Date() },
      });
    }
  }));
  return {
    checked: results.filter(({ status }) => status === "fulfilled").length,
    failed: results.filter(({ status }) => status === "rejected").length,
  };
}

