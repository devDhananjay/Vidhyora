"use server";

import { revalidatePath } from "next/cache";
import type { OrderStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getActingSeller } from "@/lib/seller-context";
import { getNextFulfillmentStep } from "@/lib/orders/order-utils";
import {
  sellerFulfillmentSchema,
  type SellerFulfillmentInput,
} from "@/lib/validations/order";
import { recordEarningsForOrder } from "@/lib/payouts/record-earnings";
import { notifyOrderShipped } from "@/lib/email/transactional";
import type { ActionResult } from "@/lib/utils";

const STEP_RANK: Record<string, number> = {
  ORDERED: 0,
  CONFIRMED: 1,
  PACKED: 2,
  SHIPPED: 3,
  OUT_FOR_DELIVERY: 4,
  DELIVERED: 5,
};

function revalidateOrderSurfaces(orderId: string, orderItemId: string) {
  revalidatePath("/seller");
  revalidatePath("/seller/orders");
  revalidatePath(`/seller/orders/${orderItemId}`);
  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
}

function sellerStepTag(sellerId: string, status: OrderStatus) {
  return `[seller:${sellerId}:${status}]`;
}

export async function updateSellerOrderFulfillment(
  input: SellerFulfillmentInput,
): Promise<ActionResult<{ status: OrderStatus }>> {
  try {
    const acting = await getActingSeller();
    if (!acting) {
      return { success: false, error: "Seller profile not found" };
    }

    const validated = sellerFulfillmentSchema.parse(input);

    if (validated.status === "SHIPPED") {
      if (!validated.trackingNumber?.trim() || !validated.courier?.trim()) {
        return {
          success: false,
          error: "Tracking number and courier are required when shipping",
        };
      }
    }

    const initialItem = await prisma.orderItem.findFirst({
      where: {
        id: validated.orderItemId,
        sellerId: acting.sellerUserId,
      },
      select: { id: true, orderId: true },
    });

    if (!initialItem) {
      return { success: false, error: "Order not found" };
    }

    const trackingNumber = validated.trackingNumber?.trim() || null;
    const courier = validated.courier?.trim() || null;

    const txOutcome = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT id FROM "Order" WHERE id = ${initialItem.orderId} FOR UPDATE
      `;

      const order = await tx.order.findUnique({
        where: { id: initialItem.orderId },
        include: {
          items: true,
          payments: true,
          shipments: true,
          statusHistory: { orderBy: { createdAt: "asc" } },
        },
      });

      if (!order) {
        return { ok: false as const, error: "Order not found" };
      }

      const sellerIds = [...new Set(order.items.map((i) => i.sellerId))];
      if (!sellerIds.includes(acting.sellerUserId)) {
        return { ok: false as const, error: "Order not found" };
      }

      const isMultiSeller = sellerIds.length > 1;
      const myItems = order.items.filter(
        (i) => i.sellerId === acting.sellerUserId,
      );

      // Determine this seller's effective current stage
      let sellerCurrentStatus: OrderStatus = order.orderStatus;
      if (isMultiSeller) {
        const myShipment = order.shipments.find(
          (s) => s.sellerId === acting.sellerUserId,
        );
        const myConfirmed = order.statusHistory.some((h) =>
          h.note?.includes(sellerStepTag(acting.sellerUserId, "CONFIRMED")),
        );
        const myPacked = order.statusHistory.some((h) =>
          h.note?.includes(sellerStepTag(acting.sellerUserId, "PACKED")),
        );
        const myOfd = order.statusHistory.some((h) =>
          h.note?.includes(
            sellerStepTag(acting.sellerUserId, "OUT_FOR_DELIVERY"),
          ),
        );

        if (myShipment?.deliveredAt) sellerCurrentStatus = "DELIVERED";
        else if (myOfd) sellerCurrentStatus = "OUT_FOR_DELIVERY";
        else if (myShipment?.shippedAt) sellerCurrentStatus = "SHIPPED";
        else if (myPacked) sellerCurrentStatus = "PACKED";
        else if (myConfirmed || order.paymentStatus === "PAID") {
          sellerCurrentStatus =
            STEP_RANK[order.orderStatus] >= STEP_RANK.CONFIRMED
              ? "CONFIRMED"
              : "ORDERED";
          if (myConfirmed) sellerCurrentStatus = "CONFIRMED";
        } else {
          sellerCurrentStatus = "ORDERED";
        }
      }

      const next = getNextFulfillmentStep(sellerCurrentStatus);
      if (!next || next.nextStatus !== validated.status) {
        return {
          ok: false as const,
          error: "This order cannot be moved to that status yet",
        };
      }

      const isCod = order.payments.some((payment) => payment.provider === "COD");
      const note = validated.note?.trim() || next.label;
      const historyNote = isMultiSeller
        ? `${note} ${sellerStepTag(acting.sellerUserId, validated.status)}`
        : note;

      // Deduct stock ONLY for this seller's items on CONFIRMED for unpaid COD orders
      if (validated.status === "CONFIRMED" && order.paymentStatus === "PENDING") {
        const alreadyDeducted = order.statusHistory.some((h) =>
          h.note?.includes(sellerStepTag(acting.sellerUserId, "CONFIRMED")),
        );
        if (!alreadyDeducted) {
          for (const item of myItems) {
            const affected = await tx.$executeRaw`
              UPDATE "ProductVariant"
              SET "stock" = GREATEST(0, "stock" - ${item.quantity}),
                  "reservedStock" = GREATEST(0, "reservedStock" - ${item.quantity})
              WHERE "id" = ${item.variantId}
            `;
            if (affected !== 1) {
              throw new Error(`Could not deduct stock for ${item.productName}`);
            }
          }
        }
      }

      if (validated.status === "SHIPPED") {
        const existingShipment = order.shipments.find(
          (shipment) => shipment.sellerId === acting.sellerUserId,
        );
        if (existingShipment) {
          await tx.shipment.update({
            where: { id: existingShipment.id },
            data: {
              shippedAt: new Date(),
              trackingNumber:
                trackingNumber ?? existingShipment.trackingNumber,
              courier: courier ?? existingShipment.courier,
            },
          });
        } else {
          await tx.shipment.create({
            data: {
              orderId: order.id,
              sellerId: acting.sellerUserId,
              trackingNumber,
              courier,
              shippedAt: new Date(),
            },
          });
        }
      }

      if (validated.status === "DELIVERED") {
        const existingShipment = order.shipments.find(
          (shipment) => shipment.sellerId === acting.sellerUserId,
        );
        if (existingShipment) {
          await tx.shipment.update({
            where: { id: existingShipment.id },
            data: { deliveredAt: new Date() },
          });
        } else {
          await tx.shipment.create({
            data: {
              orderId: order.id,
              sellerId: acting.sellerUserId,
              deliveredAt: new Date(),
            },
          });
        }
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          status: validated.status,
          actorId: acting.session.user.id,
          note: historyNote,
        },
      });

      // Compute aggregate parent order status
      let targetOrderStatus: OrderStatus = validated.status;
      if (isMultiSeller) {
        const refreshedShipments = await tx.shipment.findMany({
          where: { orderId: order.id },
        });
        const refreshedHistory = await tx.orderStatusHistory.findMany({
          where: { orderId: order.id },
        });
        const allHaveStage = (stage: OrderStatus) =>
          sellerIds.every((sid) => {
            if (stage === "SHIPPED") {
              return refreshedShipments.some(
                (s) => s.sellerId === sid && s.shippedAt != null,
              );
            }
            if (stage === "DELIVERED") {
              return refreshedShipments.some(
                (s) => s.sellerId === sid && s.deliveredAt != null,
              );
            }
            return refreshedHistory.some((h) =>
              h.note?.includes(sellerStepTag(sid, stage)),
            );
          });

        if (allHaveStage("DELIVERED")) targetOrderStatus = "DELIVERED";
        else if (allHaveStage("OUT_FOR_DELIVERY"))
          targetOrderStatus = "OUT_FOR_DELIVERY";
        else if (allHaveStage("SHIPPED")) targetOrderStatus = "SHIPPED";
        else if (allHaveStage("PACKED")) targetOrderStatus = "PACKED";
        else if (
          STEP_RANK[order.orderStatus] >= STEP_RANK.CONFIRMED ||
          allHaveStage("CONFIRMED")
        ) {
          targetOrderStatus =
            STEP_RANK[order.orderStatus] > STEP_RANK.CONFIRMED
              ? order.orderStatus
              : "CONFIRMED";
        } else {
          targetOrderStatus = order.orderStatus;
        }
      }

      const deliveredCod =
        targetOrderStatus === "DELIVERED" &&
        isCod &&
        order.paymentStatus === "PENDING";

      if (targetOrderStatus !== order.orderStatus || deliveredCod) {
        await tx.order.update({
          where: { id: order.id },
          data: {
            orderStatus: targetOrderStatus,
            ...(deliveredCod ? { paymentStatus: "PAID" as const } : {}),
          },
        });
      }

      if (deliveredCod) {
        await tx.payment.updateMany({
          where: { orderId: order.id, provider: "COD" },
          data: { status: "CAPTURED" },
        });
      }

      return {
        ok: true as const,
        orderId: order.id,
        deliveredCod,
        status: validated.status,
      };
    });

    if (!txOutcome.ok) {
      return { success: false, error: txOutcome.error };
    }

    if (txOutcome.deliveredCod) {
      try {
        await recordEarningsForOrder(txOutcome.orderId);
      } catch (error) {
        console.error("Record seller earnings after COD delivery:", error);
      }
    }

    revalidateOrderSurfaces(txOutcome.orderId, initialItem.id);

    if (validated.status === "SHIPPED") {
      void notifyOrderShipped(txOutcome.orderId, trackingNumber).catch(
        (error) => console.error("Ship email failed:", error),
      );
    }

    return { success: true, data: { status: txOutcome.status } };
  } catch (error) {
    console.error("Update seller order fulfillment error:", error);
    return { success: false, error: "Failed to update order status" };
  }
}
