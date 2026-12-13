import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { razorpayService } from "@/lib/payments/razorpay-service";

function isLiveRazorpayPaymentId(paymentId?: string | null) {
  if (!paymentId) return false;
  if (!paymentId.startsWith("pay_")) return false;
  if (paymentId.includes("demo")) return false;
  return true;
}

function isAlreadyRefunded(error: unknown) {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return message.includes("already") && message.includes("refund");
}

export async function refundRazorpayIfNeeded(
  paymentId: string | null | undefined,
  amountRupees: number,
) {
  if (!paymentId || !isLiveRazorpayPaymentId(paymentId)) {
    return { skipped: true as const };
  }

  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    console.warn("Razorpay not configured — recording local refund only");
    return { skipped: true as const };
  }

  try {
    await razorpayService.refundPayment(paymentId, amountRupees);
    return { skipped: false as const };
  } catch (error) {
    if (isAlreadyRefunded(error)) {
      return { skipped: false as const };
    }
    throw error;
  }
}

export async function remainingPaidItemCount(
  orderId: string,
  excludingItemId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma,
) {
  const remaining = await db.orderItem.count({
    where: {
      orderId,
      id: { not: excludingItemId },
      OR: [
        { earning: { is: null } },
        { earning: { status: { not: "REVERSED" } } },
      ],
    },
  });
  return remaining;
}

export async function refundCapturedGiftOrderPayment(paymentId: string | null, amountPaise: number, reference: string) {
  if (!amountPaise) return;
  if (!isLiveRazorpayPaymentId(paymentId) || !paymentId) throw new Error("Razorpay payment is missing for gift card order refund");
  const key = createHash("sha256").update(reference).digest("hex");
  const refund = await razorpayService.refundPayment(paymentId, amountPaise / 100, key);
  if (!refund.id || refund.amount !== amountPaise || refund.currency !== "INR" || refund.payment_id !== paymentId ||
      !["pending", "processed"].includes(refund.status)) {
    throw new Error("Razorpay did not accept the gift card order refund");
  }
}
