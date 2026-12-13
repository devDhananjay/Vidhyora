"use server";

import { revalidatePath } from "next/cache";
import type { OrderStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-helpers";
import { reverseOrderRewards } from "@/lib/loyalty/loyalty-engine";
import { canCancelOrder } from "@/lib/orders/order-utils";
import { refundCapturedGiftOrderPayment, refundRazorpayIfNeeded } from "@/lib/payouts/refund-return";
import { restoreGiftCard } from "@/lib/gifting/digital-gift-cards";
import { reverseEarningForOrderItem } from "@/lib/payouts/record-earnings";
import type { ActionResult } from "@/lib/utils";

export async function adminCancelOrder(
  orderId: string,
  note?: string,
): Promise<ActionResult<void>> {
  try {
    const session = await requireAdmin();

    const existing = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, payments: true },
    });
    if (!existing) {
      return { success: false, error: "Order not found" };
    }
    if (!canCancelOrder(existing.orderStatus)) {
      return {
        success: false,
        error: "This order can no longer be cancelled",
      };
    }

    const hasGiftCardSpend = existing.payments.some((payment) => payment.provider === "GIFT_CARD");
    const cancelled = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE
      `;

      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, payments: true },
      });
      if (!order) {
        return { ok: false as const, error: "Order not found" };
      }
      if (!canCancelOrder(order.orderStatus)) {
        return {
          ok: false as const,
          error: "This order can no longer be cancelled",
        };
      }

      const isPaid = order.paymentStatus === "PAID";
      if (isPaid) {
        const cash = order.payments.find((payment) => payment.provider === "RAZORPAY" && payment.status === "CAPTURED");
        if (hasGiftCardSpend) {
          if (cash) await refundCapturedGiftOrderPayment(cash.providerPaymentId, Math.round(Number(cash.amount) * 100), `cancel:${orderId}`);
          await restoreGiftCard(tx, orderId);
        } else if (cash?.providerPaymentId) {
          await refundRazorpayIfNeeded(cash.providerPaymentId, Number(order.total));
        }
      }
      const restoreReserved = order.orderStatus === "ORDERED" && !isPaid;

      const claimed = await tx.order.updateMany({
        where: { id: orderId, orderStatus: order.orderStatus },
        data: {
          orderStatus: "CANCELLED" as OrderStatus,
          ...(isPaid
            ? { paymentStatus: "REFUNDED" as const }
            : order.paymentStatus === "PENDING"
              ? { paymentStatus: "FAILED" as const }
              : {}),
        },
      });
      if (claimed.count !== 1) {
        return { ok: false as const, error: "Order status changed concurrently" };
      }

      for (const item of order.items) {
        if (restoreReserved) {
          await tx.$executeRaw`
            UPDATE "ProductVariant"
            SET "reservedStock" = GREATEST(0, "reservedStock" - ${item.quantity})
            WHERE "id" = ${item.variantId}
          `;
        } else {
          await tx.productVariant.update({
            where: { id: item.variantId },
            data: { stock: { increment: item.quantity } },
          });
        }
        await reverseEarningForOrderItem(item.id, tx);
      }

      if (isPaid) {
        await tx.payment.updateMany({
          where: { orderId, status: "CAPTURED" },
          data: { status: "REFUNDED" },
        });
      } else {
        await tx.payment.updateMany({
          where: { orderId, status: "CREATED" },
          data: { status: "FAILED" },
        });
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId,
          status: "CANCELLED",
          actorId: session.user.id,
          note: note?.trim() || "Cancelled by platform admin",
        },
      });

      return { ok: true as const };
    }, { timeout: 20_000 });

    if (!cancelled.ok) {
      return { success: false, error: cancelled.error };
    }

    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${orderId}`);
    revalidatePath("/orders");
    revalidatePath(`/orders/${orderId}`);
    revalidatePath("/seller/orders");
    revalidatePath("/seller/payments");

    void reverseOrderRewards({ userId: existing.userId, orderId, orderNumber: existing.orderNumber })
      .catch((error) => console.error("Admin cancellation reward reversal failed", error));
    return { success: true, data: undefined };
  } catch (error) {
    console.error("adminCancelOrder error:", error);
    return {
      success: false,
      error:
        error instanceof Error && error.message.startsWith("Razorpay")
          ? error.message
          : "Failed to cancel order",
    };
  }
}
