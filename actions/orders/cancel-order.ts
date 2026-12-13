"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { requireAuth } from "@/lib/auth-helpers";
import { cancelOrderSchema } from "@/lib/validations/order";
import { canCancelOrder } from "@/lib/orders/order-utils";
import { notifyOrderCancelled } from "@/lib/email/transactional";
import { refundCapturedGiftOrderPayment, refundRazorpayIfNeeded } from "@/lib/payouts/refund-return";
import { restoreGiftCard } from "@/lib/gifting/digital-gift-cards";
import { reverseEarningForOrderItem } from "@/lib/payouts/record-earnings";
import { reverseOrderRewards } from "@/lib/loyalty/loyalty-engine";
import type { ActionResult } from "@/lib/utils";

export async function cancelOrder(
  formData: FormData,
): Promise<ActionResult<void>> {
  try {
    const session = await requireAuth();

    const rawData = {
      orderId: formData.get("orderId"),
      reason: formData.get("reason"),
    };

    const validatedData = cancelOrderSchema.parse(rawData);

    const existing = await prisma.order.findUnique({
      where: { id: validatedData.orderId },
      include: { items: true, payments: true },
    });

    if (!existing || existing.userId !== session.user.id) {
      return { success: false, error: "Order not found" };
    }

    if (!canCancelOrder(existing.orderStatus)) {
      return {
        success: false,
        error: "Order cannot be cancelled at this stage",
      };
    }

    const hasGiftCardSpend = existing.payments.some((payment) => payment.provider === "GIFT_CARD");
    const cancelled = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT id FROM "Order" WHERE id = ${existing.id} FOR UPDATE
      `;

      const order = await tx.order.findUnique({
        where: { id: existing.id },
        include: { items: true, payments: true },
      });

      if (!order || order.userId !== session.user.id) {
        return { ok: false as const, error: "Order not found" };
      }
      if (!canCancelOrder(order.orderStatus)) {
        return {
          ok: false as const,
          error: "Order cannot be cancelled at this stage",
        };
      }

      const isPaid = order.paymentStatus === "PAID";
      if (isPaid) {
        const cash = order.payments.find((payment) => payment.provider === "RAZORPAY" && payment.status === "CAPTURED");
        if (hasGiftCardSpend) {
          if (cash) await refundCapturedGiftOrderPayment(cash.providerPaymentId, Math.round(Number(cash.amount) * 100), `cancel:${order.id}`);
          await restoreGiftCard(tx, order.id);
        } else if (cash?.providerPaymentId) {
          await refundRazorpayIfNeeded(cash.providerPaymentId, Number(order.total));
        }
      }

      const claimed = await tx.order.updateMany({
        where: { id: order.id, orderStatus: order.orderStatus },
        data: {
          orderStatus: "CANCELLED",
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

      const restoreReserved =
        order.orderStatus === "ORDERED" && !isPaid;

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

      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          status: "CANCELLED",
          actorId: session.user.id,
          note: validatedData.reason,
        },
      });

      if (isPaid) {
        await tx.payment.updateMany({
          where: { orderId: order.id, status: "CAPTURED" },
          data: { status: "REFUNDED" },
        });
      } else {
        await tx.payment.updateMany({
          where: { orderId: order.id, status: "CREATED" },
          data: { status: "FAILED" },
        });
      }

      return { ok: true as const };
    }, { timeout: 20_000 });

    if (!cancelled.ok) {
      return { success: false, error: cancelled.error };
    }

    revalidatePath("/orders");
    revalidatePath(`/orders/${existing.id}`);
    revalidatePath("/seller/orders");
    revalidatePath("/admin/orders");

    void notifyOrderCancelled(existing.id, validatedData.reason).catch((error) =>
      console.error("Cancel order email failed:", error),
    );
    void reverseOrderRewards({
      userId: existing.userId,
      orderId: existing.id,
      orderNumber: existing.orderNumber,
    }).catch((error) => console.error("Reverse order rewards failed:", error));

    return { success: true, data: undefined };
  } catch (error) {
    console.error("Cancel order error:", error);
    return {
      success: false,
      error:
        error instanceof Error && error.message.startsWith("Razorpay")
          ? error.message
          : "Failed to cancel order",
    };
  }
}
