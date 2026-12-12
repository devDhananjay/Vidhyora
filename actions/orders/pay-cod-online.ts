"use server";

import { revalidatePath } from "next/cache";
import type { OrderStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { AuthError, requireAuth } from "@/lib/auth-helpers";
import { razorpayService } from "@/lib/payments/razorpay-service";
import { getCommerceSettings } from "@/lib/content/commerce-settings";
import { recordEarningsForOrder } from "@/lib/payouts/record-earnings";
import type { ActionResult } from "@/lib/utils";

const BLOCKED_ORDER_STATUSES = new Set<OrderStatus>([
  "CANCELLED",
  "RETURNED",
  "REFUNDED",
]);

function canPayCodOnline(order: {
  paymentStatus: string;
  orderStatus: OrderStatus;
  payments: Array<{ provider: string; status: string }>;
}) {
  if (order.paymentStatus === "PAID" || order.paymentStatus === "REFUNDED") {
    return false;
  }
  if (BLOCKED_ORDER_STATUSES.has(order.orderStatus)) {
    return false;
  }
  return order.payments.some(
    (payment) => payment.provider === "COD" && payment.status !== "CAPTURED",
  );
}

export async function createCodOnlinePayment(
  orderId: string,
): Promise<
  ActionResult<{
    razorpayOrderId: string;
    razorpayKeyId: string;
    amount: number;
  }>
> {
  try {
    const session = await requireAuth();
    const commerce = await getCommerceSettings();

    if (!commerce.razorpayEnabled) {
      return { success: false, error: "Online payment is currently unavailable" };
    }

    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      return { success: false, error: "Payment gateway is not configured" };
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { payments: true },
    });

    if (!order || order.userId !== session.user.id) {
      return { success: false, error: "Order not found" };
    }

    if (!canPayCodOnline(order)) {
      return {
        success: false,
        error: "This order cannot be paid online anymore",
      };
    }

    const amount = Number(order.total);
    if (!(amount > 0)) {
      return { success: false, error: "Invalid order amount" };
    }

    const razorpayOrder = await razorpayService.createOrder({
      amount: Math.round(amount * 100),
      currency: "INR",
      receipt: `cod${order.orderNumber}`.slice(0, 40),
      notes: {
        existingOrderId: order.id,
        orderNumber: order.orderNumber,
        convertedFromCod: "1",
      },
    });

    const pendingOnline = order.payments.find(
      (payment) =>
        payment.provider === "RAZORPAY" && payment.status === "CREATED",
    );

    if (pendingOnline) {
      await prisma.payment.update({
        where: { id: pendingOnline.id },
        data: {
          transactionId: razorpayOrder.id,
          amount,
          metadata: {
            convertedFromCod: true,
            existingOrderId: order.id,
          },
        },
      });
    } else {
      await prisma.payment.create({
        data: {
          orderId: order.id,
          provider: "RAZORPAY",
          transactionId: razorpayOrder.id,
          amount,
          currency: "INR",
          status: "CREATED",
          metadata: {
            convertedFromCod: true,
            existingOrderId: order.id,
          },
        },
      });
    }

    if (order.paymentStatus === "PENDING") {
      await prisma.order.update({
        where: { id: order.id },
        data: { paymentStatus: "PROCESSING" },
      });
    }

    return {
      success: true,
      data: {
        razorpayOrderId: razorpayOrder.id,
        razorpayKeyId:
          process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
          process.env.RAZORPAY_KEY_ID ||
          "",
        amount,
      },
    };
  } catch (error) {
    console.error("Create COD online payment error:", error);
    if (error instanceof AuthError) {
      return { success: false, error: "Please log in to pay" };
    }
    return {
      success: false,
      error:
        error instanceof Error && error.message.startsWith("Razorpay")
          ? error.message
          : "Could not start online payment",
    };
  }
}

export async function confirmCodOnlinePayment(input: {
  orderId: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}): Promise<ActionResult<{ orderId: string }>> {
  try {
    const session = await requireAuth();

    const order = await prisma.order.findUnique({
      where: { id: input.orderId },
      include: {
        items: true,
        payments: true,
      },
    });

    if (!order || order.userId !== session.user.id) {
      return { success: false, error: "Order not found" };
    }

    if (order.paymentStatus === "PAID") {
      return { success: true, data: { orderId: order.id } };
    }

    if (!canPayCodOnline(order) && order.paymentStatus !== "PROCESSING") {
      return {
        success: false,
        error: "This order cannot be paid online anymore",
      };
    }

    const isValid = razorpayService.verifyPaymentSignature({
      razorpay_order_id: input.razorpay_order_id,
      razorpay_payment_id: input.razorpay_payment_id,
      razorpay_signature: input.razorpay_signature,
    });

    if (!isValid) {
      return { success: false, error: "Invalid payment signature" };
    }

    const linkedPayment = order.payments.find(
      (payment) => payment.transactionId === input.razorpay_order_id,
    );
    if (!linkedPayment) {
      return { success: false, error: "Payment session not found for this order" };
    }

    // Verify captured amount with Razorpay (order total is fixed; no cart TOCTOU)
    try {
      const rpPayment = await razorpayService.getPaymentDetails(
        input.razorpay_payment_id,
      );
      const paidStatus = (rpPayment.status || "").toLowerCase();
      if (paidStatus !== "captured" && paidStatus !== "authorized") {
        return { success: false, error: "Payment is not completed yet" };
      }
      if (
        rpPayment.order_id &&
        rpPayment.order_id !== input.razorpay_order_id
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
    } catch (error) {
      console.error("confirmCodOnlinePayment Razorpay verify failed:", error);
      return { success: false, error: "Could not verify payment with Razorpay" };
    }

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE
      `;

      const freshOrder = await tx.order.findUnique({
        where: { id: order.id },
        include: { items: true },
      });
      if (!freshOrder || freshOrder.paymentStatus === "PAID") {
        return;
      }
      if (BLOCKED_ORDER_STATUSES.has(freshOrder.orderStatus)) {
        throw new Error("This order can no longer be paid online");
      }

      const claimed = await tx.payment.updateMany({
        where: { id: linkedPayment.id, status: { not: "CAPTURED" } },
        data: {
          status: "CAPTURED",
          provider: "RAZORPAY",
          providerPaymentId: input.razorpay_payment_id,
          metadata: {
            payment_id: input.razorpay_payment_id,
            signature: input.razorpay_signature,
            convertedFromCod: true,
          },
        },
      });
      if (claimed.count !== 1) {
        return;
      }

      await tx.payment.updateMany({
        where: {
          orderId: order.id,
          provider: "COD",
          status: { not: "CAPTURED" },
        },
        data: { status: "FAILED" },
      });

      const confirmInTx = freshOrder.orderStatus === "ORDERED";

      await tx.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: "PAID",
          ...(confirmInTx ? { orderStatus: "CONFIRMED" as const } : {}),
        },
      });

      if (confirmInTx) {
        for (const item of freshOrder.items) {
          await tx.$executeRaw`
            UPDATE "ProductVariant"
            SET "stock" = GREATEST(0, "stock" - ${item.quantity}),
                "reservedStock" = GREATEST(0, "reservedStock" - ${item.quantity})
            WHERE "id" = ${item.variantId}
          `;
        }

        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            status: "CONFIRMED",
            actorId: session.user.id,
            note: "Paid online (converted from COD)",
          },
        });
      } else {
        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            status: freshOrder.orderStatus,
            actorId: session.user.id,
            note: "COD order paid online via Razorpay",
          },
        });
      }
    });

    try {
      await recordEarningsForOrder(order.id);
    } catch (error) {
      console.error("Record seller earnings after COD online pay:", error);
    }

    revalidatePath("/orders");
    revalidatePath(`/orders/${order.id}`);
    revalidatePath("/seller/orders");
    revalidatePath("/admin/orders");

    return { success: true, data: { orderId: order.id } };
  } catch (error) {
    console.error("Confirm COD online payment error:", error);
    if (error instanceof AuthError) {
      return { success: false, error: "Please log in to pay" };
    }
    return { success: false, error: "Failed to confirm payment" };
  }
}
