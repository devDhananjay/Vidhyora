"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getCommerceSettings } from "@/lib/content/commerce-settings";
import {
  claimGiftCardForUser, digitalGiftCardsEnabled, fulfillDigitalGiftCard, giftCardCode, giftCardCodeHash, GIFT_CARD_VALUES,
} from "@/lib/gifting/digital-gift-cards";
import { razorpayService, type RazorpayVerificationData } from "@/lib/payments/razorpay-service";
import { getRequestIp, rateLimit } from "@/lib/security/rate-limit";

export async function startGiftCardPurchase(valueInr: number) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || !digitalGiftCardsEnabled() || !(await getCommerceSettings()).razorpayEnabled) {
    return { error: "Gift card purchases are currently unavailable." } as const;
  }
  if (!GIFT_CARD_VALUES.some((value) => value === valueInr)) {
    return { error: "Choose a listed gift card amount." } as const;
  }
  if (!rateLimit(`gift-buy:${userId}:${await getRequestIp()}`, 8, 60_000).ok) {
    return { error: "Too many purchase attempts. Try again shortly." } as const;
  }

  try {
    const id = randomUUID();
    const amountPaise = valueInr * 100;
    const order = await razorpayService.createOrder({
      amount: amountPaise, currency: "INR", receipt: `gc_${id}`, notes: { purpose: "digital_gift_card" },
    });
    await prisma.digitalGiftCard.create({
      data: { id, purchaserId: userId, faceValuePaise: amountPaise, gatewayOrderId: order.id, codeHash: giftCardCodeHash(giftCardCode(id)) },
    });
    return { orderId: order.id, amountPaise, key: process.env.RAZORPAY_KEY_ID! } as const;
  } catch (error) {
    console.error("Gift card purchase could not start", error instanceof Error ? error.name : "");
    return { error: "Could not start payment. Try again shortly." } as const;
  }
}

export async function confirmGiftCardPurchase(input: RazorpayVerificationData) {
  const session = await auth();
  if (!session?.user?.id) return { error: "Sign in to view your purchase." };
  if (!input || !/^order_[A-Za-z0-9]+$/.test(input.razorpay_order_id) ||
      !/^pay_[A-Za-z0-9]+$/.test(input.razorpay_payment_id) ||
      !/^[a-f0-9]{64}$/.test(input.razorpay_signature)) return { error: "Invalid payment details." };
  try {
    if (!razorpayService.verifyPaymentSignature(input)) return { error: "Could not verify payment." };
    const confirmed = await fulfillDigitalGiftCard(input.razorpay_order_id, input.razorpay_payment_id, session.user.id);
    revalidatePath("/gift-cards");
    return confirmed ? { confirmed: true } : { error: "Payment is awaiting confirmation. Check your gift card history shortly." };
  } catch {
    return { error: "Payment confirmation is pending. Check your gift card history shortly." };
  }
}

export async function refreshGiftCardPayment(cardId: string) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { error: "Sign in to check your payment." };
  if (typeof cardId !== "string" || !/^[a-f0-9-]{36}$/i.test(cardId)) return { error: "Invalid gift card purchase." };
  if (!rateLimit(`gift-refresh:${userId}:${await getRequestIp()}`, 10, 60_000).ok) {
    return { error: "Too many checks. Try again shortly." };
  }
  try {
    const card = await prisma.digitalGiftCard.findFirst({
      where: { id: cardId, purchaserId: userId },
      select: { gatewayOrderId: true, activatedAt: true, suspended: true },
    });
    if (!card) return { error: "Gift card purchase was not found." };
    if (card.activatedAt || card.suspended) return { checked: true };
    const payments = await razorpayService.getOrderPayments(card.gatewayOrderId);
    const payment = payments.items.find(({ status }) => status === "captured" || status === "refunded");
    if (!payment || !(await fulfillDigitalGiftCard(card.gatewayOrderId, payment.id, userId))) {
      return { error: "Payment is awaiting confirmation. Check again shortly." };
    }
    revalidatePath("/gift-cards");
    return { checked: true };
  } catch {
    return { error: "Could not check this payment. Try again shortly." };
  }
}

export async function claimDigitalGiftCard(code: string) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { error: "Sign in to claim a gift card." };
  if (typeof code !== "string" || !/^VIDGC-[A-F0-9]{32}$/i.test(code.trim())) {
    return { error: "Enter a valid gift card code." };
  }
  if (!rateLimit(`gift-claim:${userId}:${await getRequestIp()}`, 12, 60_000).ok) {
    return { error: "Too many attempts. Try again shortly." };
  }
  if (!(await claimGiftCardForUser(userId, code))) {
    return { error: "This code is unavailable or has already been claimed." };
  }
  revalidatePath("/gift-cards");
  revalidatePath("/checkout");
  return { claimed: true };
}
