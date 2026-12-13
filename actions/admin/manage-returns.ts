"use server";

import prisma from "@/lib/prisma";
import { requireAuth, requireAdmin } from "@/lib/auth-helpers";
import { isPlatformAdmin } from "@/lib/roles";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/utils";
import { reverseEarningForOrderItem } from "@/lib/payouts/record-earnings";
import {
  refundRazorpayIfNeeded,
  refundCapturedGiftOrderPayment,
  remainingPaidItemCount,
} from "@/lib/payouts/refund-return";
import { notifyReturnStatus } from "@/lib/email/transactional";
import { restoreGiftCard } from "@/lib/gifting/digital-gift-cards";
import { splitGiftCardRefund } from "@/lib/gifting/gift-card-charge";
import { reverseOrderRewards } from "@/lib/loyalty/loyalty-engine";

const RETURN_INCLUDE = {
  user: {
    select: { name: true, email: true },
  },
  orderItem: {
    include: {
      product: {
        select: {
          name: true,
          thumbnail: true,
          seller: {
            select: { businessName: true, sellerId: true },
          },
        },
      },
      order: {
        select: { id: true, orderNumber: true },
      },
    },
  },
} as const;

export async function getAllReturnRequests() {
  try {
    await requireAdmin();

    return prisma.returnRequest.findMany({
      include: RETURN_INCLUDE,
      orderBy: { requestedAt: "desc" },
    });
  } catch (error) {
    console.error("Get all return requests error:", error);
    return [];
  }
}

async function canModerate(requestSellerId: string) {
  const session = await requireAuth();
  if (isPlatformAdmin(session.user.role)) {
    return { ok: true as const, session };
  }
  if (session.user.role === "SELLER" && session.user.id === requestSellerId) {
    return { ok: true as const, session };
  }
  return { ok: false as const, session };
}

export async function approveReturnRequest(
  id: string,
): Promise<ActionResult<void>> {
  try {
    const request = await prisma.returnRequest.findUnique({
      where: { id },
      include: { orderItem: true },
    });
    if (!request) {
      return { success: false, error: "Return request not found" };
    }

    const access = await canModerate(request.orderItem.sellerId);
    if (!access.ok) {
      return { success: false, error: "You cannot moderate this request" };
    }

    if (request.status !== "PENDING") {
      return { success: false, error: "Only pending requests can be approved" };
    }

    await prisma.$transaction([
      prisma.returnRequest.update({
        where: { id },
        data: {
          status: "APPROVED",
          approvedAt: new Date(),
          rejectedAt: null,
        },
      }),
      prisma.order.update({
        where: { id: request.orderItem.orderId },
        data: {
          orderStatus:
            request.type === "RETURN" ? "RETURN_APPROVED" : "RETURN_APPROVED",
        },
      }),
    ]);

    revalidatePath("/admin/returns");
    revalidatePath("/seller/returns");
    revalidatePath("/admin");

    void notifyReturnStatus(id, "Approved").catch((error) =>
      console.error("Return approve email failed:", error),
    );

    return { success: true, data: undefined };
  } catch (error) {
    console.error("Approve return error:", error);
    return { success: false, error: "Failed to approve request" };
  }
}

export async function rejectReturnRequest(
  id: string,
  note: string,
): Promise<ActionResult<void>> {
  try {
    const reason = note.trim();
    if (!reason) {
      return { success: false, error: "Please provide a reason for rejection" };
    }

    const request = await prisma.returnRequest.findUnique({
      where: { id },
      include: { orderItem: true },
    });
    if (!request) {
      return { success: false, error: "Return request not found" };
    }

    const access = await canModerate(request.orderItem.sellerId);
    if (!access.ok) {
      return { success: false, error: "You cannot moderate this request" };
    }

    if (request.status !== "PENDING" && request.status !== "APPROVED") {
      return { success: false, error: "This request cannot be rejected" };
    }

    await prisma.returnRequest.update({
      where: { id },
      data: {
        status: "REJECTED",
        rejectedAt: new Date(),
        adminNote: reason,
      },
    });

    revalidatePath("/admin/returns");
    revalidatePath("/seller/returns");
    revalidatePath("/admin");

    void notifyReturnStatus(id, "Rejected", reason).catch((error) =>
      console.error("Return reject email failed:", error),
    );

    return { success: true, data: undefined };
  } catch (error) {
    console.error("Reject return error:", error);
    return { success: false, error: "Failed to reject request" };
  }
}

export async function markReturnPickedUp(
  id: string,
): Promise<ActionResult<void>> {
  try {
    const request = await prisma.returnRequest.findUnique({
      where: { id },
      include: { orderItem: true },
    });
    if (!request) {
      return { success: false, error: "Return request not found" };
    }

    const access = await canModerate(request.orderItem.sellerId);
    if (!access.ok) {
      return { success: false, error: "You cannot moderate this request" };
    }

    if (request.status !== "APPROVED") {
      return {
        success: false,
        error: "Only approved returns can be marked picked up",
      };
    }

    await prisma.returnRequest.update({
      where: { id },
      data: { status: "PICKED_UP" },
    });

    revalidatePath("/admin/returns");
    revalidatePath("/seller/returns");
    revalidatePath("/admin");

    return { success: true, data: undefined };
  } catch (error) {
    console.error("Mark return picked up error:", error);
    return { success: false, error: "Failed to update pickup status" };
  }
}

export async function completeReturnRequest(
  id: string,
): Promise<ActionResult<void>> {
  try {
    const initial = await prisma.returnRequest.findUnique({
      where: { id },
      include: {
        orderItem: {
          select: { sellerId: true, orderId: true },
        },
      },
    });
    if (!initial) {
      return { success: false, error: "Return request not found" };
    }

    const access = await canModerate(initial.orderItem.sellerId);
    if (!access.ok) {
      return { success: false, error: "You cannot moderate this request" };
    }

    const outcome = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT id FROM "Order" WHERE id = ${initial.orderItem.orderId} FOR UPDATE`;
        await tx.$executeRaw`
          SELECT id FROM "ReturnRequest" WHERE id = ${id} FOR UPDATE
        `;

        const request = await tx.returnRequest.findUnique({
          where: { id },
          include: {
            orderItem: {
              include: {
                earning: true,
                order: {
                  include: { payments: true },
                },
              },
            },
          },
        });
        if (!request) {
          return { ok: false as const, error: "Return request not found" };
        }
        if (request.status === "COMPLETED") {
          return { ok: true as const };
        }
        if (request.status !== "APPROVED" && request.status !== "PICKED_UP") {
          return {
            ok: false as const,
            error: "Approve (and optionally pick up) before completing",
          };
        }

        const claimed = await tx.returnRequest.updateMany({
          where: { id, status: { in: ["APPROVED", "PICKED_UP"] } },
          data: {
            status: "COMPLETED",
            completedAt: new Date(),
          },
        });
        if (claimed.count !== 1) {
          return {
            ok: false as const,
            error: "Return request was already processed",
          };
        }

        const item = request.orderItem;
        const isReturn = request.type === "RETURN";

        if (isReturn) {
          const itemTotal = Number(item.total);
          const orderSubtotal = Number(item.order.subtotal);
          const orderDiscount = Number(item.order.discount);
          const proratedDiscount =
            orderSubtotal > 0 ? orderDiscount * (itemTotal / orderSubtotal) : 0;
          const refundAmount = Math.max(
            0,
            Math.round((itemTotal - proratedDiscount + Number.EPSILON) * 100) /
              100,
          );

          const razorpayPayment = item.order.payments.find(
            (payment) =>
              payment.provider === "RAZORPAY" && payment.status === "CAPTURED",
          );
          const remaining = await remainingPaidItemCount(item.orderId, item.id, tx);
          const giftTender = item.order.payments.some((payment) => payment.provider === "GIFT_CARD");
          if (giftTender) {
            const spend = await tx.giftCardSpend.findUniqueOrThrow({ where: { orderId: item.orderId } });
            const total = Math.round(Number(item.order.total) * 100);
            const returnedValuePaise = remaining === 0 ? total :
              Math.min(total, spend.returnedValuePaise + Math.round(refundAmount * 100));
            const split = splitGiftCardRefund(returnedValuePaise, total, spend.amountPaise);
            // Accumulate sub-rupee gateway refunds and keep at least one rupee for the final refund.
            const maxCash = total - spend.amountPaise;
            let cashTarget = split.cash;
            if (remaining > 0) cashTarget = Math.min(maxCash, Math.max(0, maxCash - 100), cashTarget - cashTarget % 100);
            const cash = cashTarget - spend.cashRefundedPaise;
            if (cash > 0) await refundCapturedGiftOrderPayment(razorpayPayment?.providerPaymentId ?? null, cash, `return:${id}`);
            await restoreGiftCard(tx, item.orderId, split.gift - spend.restoredPaise);
            await tx.giftCardSpend.update({
              where: { id: spend.id },
              data: { returnedValuePaise, cashRefundedPaise: cashTarget },
            });
          } else if (razorpayPayment && refundAmount > 0) {
            await refundRazorpayIfNeeded(razorpayPayment.providerPaymentId, refundAmount);
          }

          await reverseEarningForOrderItem(item.id, tx);
          await tx.productVariant.update({
            where: { id: item.variantId },
            data: { stock: { increment: item.quantity } },
          });

          const paymentStatus =
            remaining > 0 ? "PARTIALLY_REFUNDED" : "REFUNDED";
          await tx.order.update({
            where: { id: item.orderId },
            data: {
              orderStatus: remaining > 0 ? "RETURNED" : "REFUNDED",
              paymentStatus,
            },
          });

          if (remaining === 0) {
            await tx.payment.updateMany({
              where: { orderId: item.orderId, status: "CAPTURED" },
              data: { status: "REFUNDED" },
            });
          }
          return {
            ok: true as const,
            fullRefundUser:
              remaining === 0
                ? {
                    userId: item.order.userId,
                    orderId: item.orderId,
                    orderNumber: item.order.orderNumber,
                  }
                : null,
          };
        } else {
          await tx.order.update({
            where: { id: item.orderId },
            data: { orderStatus: "DELIVERED" },
          });
        }

        return { ok: true as const, fullRefundUser: null };
      },
      { timeout: 20000 },
    );

    if (!outcome.ok) {
      return { success: false, error: outcome.error };
    }

    if (outcome.fullRefundUser) {
      void reverseOrderRewards(outcome.fullRefundUser).catch((err) =>
        console.error("Return reward reversal failed:", err),
      );
    }

    revalidatePath("/admin/returns");
    revalidatePath("/seller/returns");
    revalidatePath("/seller/payments");
    revalidatePath("/admin/payouts");
    revalidatePath("/admin");

    return { success: true, data: undefined };
  } catch (error) {
    console.error("Complete return error:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to complete request",
    };
  }
}
