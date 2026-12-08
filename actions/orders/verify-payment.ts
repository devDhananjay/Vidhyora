"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { requireAuth, AuthError } from "@/lib/auth-helpers";
import { razorpayService } from "@/lib/payments/razorpay-service";
import type { ActionResult } from "@/lib/utils";
import { recordEarningsForOrder } from "@/lib/payouts/record-earnings";

type VerifyPaymentInput = {
  orderId: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

/**
 * Confirm an already-created order payment (legacy / COD conversion path).
 * Does not create new orders — that goes through fulfillRazorpayCheckout.
 */
export async function verifyPayment(
  data: VerifyPaymentInput,
): Promise<ActionResult<void>> {
  try {
    const session = await requireAuth();

    const order = await prisma.order.findUnique({
      where: { id: data.orderId },
      include: {
        items: true,
        payments: true,
      },
    });

    if (!order || order.userId !== session.user.id) {
      return {
        success: false,
        error: "Order not found",
      };
    }

    if (order.paymentStatus === "PAID") {
      return { success: true, data: undefined };
    }

    const linkedPayment = order.payments.find(
      (payment) => payment.transactionId === data.razorpay_order_id,
    );
    if (!linkedPayment) {
      return {
        success: false,
        error: "Payment session not found for this order",
      };
    }

    if (linkedPayment.status === "CAPTURED") {
      return { success: true, data: undefined };
    }

    const isValid = razorpayService.verifyPaymentSignature({
      razorpay_order_id: data.razorpay_order_id,
      razorpay_payment_id: data.razorpay_payment_id,
      razorpay_signature: data.razorpay_signature,
    });

    if (!isValid) {
      return {
        success: false,
        error: "Invalid payment signature",
      };
    }

    const rpPayment = await razorpayService.getPaymentDetails(
      data.razorpay_payment_id,
    );
    const paidStatus = (rpPayment.status || "").toLowerCase();
    if (paidStatus !== "captured" && paidStatus !== "authorized") {
      return { success: false, error: "Payment is not completed yet" };
    }
    if (
      rpPayment.order_id &&
      rpPayment.order_id !== data.razorpay_order_id
    ) {
      return { success: false, error: "Payment does not match this session" };
    }
    const expectedPaise = Math.round(Number(order.total) * 100);
    if (Number(rpPayment.amount) !== expectedPaise) {
      return {
        success: false,
        error: "Paid amount does not match order total",
      };
    }

    const alreadyConfirmed = order.orderStatus !== "ORDERED";

    await prisma.$transaction(async (tx) => {
      await tx.payment.update({
        where: { id: linkedPayment.id },
        data: {
          status: "CAPTURED",
          providerPaymentId: data.razorpay_payment_id,
          metadata: {
            payment_id: data.razorpay_payment_id,
            signature: data.razorpay_signature,
            razorpay_amount_paise: Number(rpPayment.amount),
          },
        },
      });

      await tx.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: "PAID",
          ...(!alreadyConfirmed
            ? { orderStatus: "CONFIRMED" as const }
            : {}),
        },
      });

      if (!alreadyConfirmed) {
        for (const item of order.items) {
          await tx.productVariant.update({
            where: { id: item.variantId },
            data: {
              stock: { decrement: item.quantity },
              reservedStock: { decrement: item.quantity },
            },
          });
        }

        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            status: "CONFIRMED",
            actorId: session.user.id,
            note: "Payment confirmed",
          },
        });
      }
    });

    try {
      await recordEarningsForOrder(order.id);
    } catch (error) {
      console.error("Record seller earnings error:", error);
    }

    revalidatePath("/orders");
    revalidatePath(`/orders/${order.id}`);

    return {
      success: true,
      data: undefined,
    };
  } catch (error) {
    console.error("Verify payment error:", error);
    if (error instanceof AuthError) {
      return { success: false, error: "Please log in" };
    }
    return {
      success: false,
      error: "Failed to verify payment",
    };
  }
}
