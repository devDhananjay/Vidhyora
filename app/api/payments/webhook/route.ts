import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyRazorpayWebhookSignature } from "@/lib/payments/razorpay";
import { fulfillRazorpayCheckout } from "@/lib/payments/fulfill-razorpay";
import { notifyOrderConfirmed } from "@/lib/email/transactional";
import {
  releaseCheckoutHoldByRazorpayOrderId,
  releaseStaleCheckoutHolds,
} from "@/lib/orders/checkout-stock-hold";

export const runtime = "nodejs";

type RazorpayWebhookBody = {
  event?: string;
  id?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        status?: string;
        notes?: Record<string, string>;
      };
    };
  };
};

export async function POST(request: Request) {
  const signature = request.headers.get("x-razorpay-signature") || "";
  const rawBody = await request.text();

  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let body: RazorpayWebhookBody;
  try {
    body = JSON.parse(rawBody) as RazorpayWebhookBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const eventType = body.event || "unknown";
  const payment = body.payload?.payment?.entity;
  const eventId =
    body.id ||
    `${eventType}:${payment?.id || "none"}:${payment?.order_id || "none"}`;

  const already = await prisma.processedWebhook.findUnique({
    where: {
      provider_eventId: { provider: "RAZORPAY", eventId },
    },
  });
  if (already) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  try {
    // Housekeeping: free expired checkout holds on every webhook hit
    void releaseStaleCheckoutHolds({ onlyExpired: true }).catch((error) =>
      console.error("[webhook] expired hold sweep failed:", error),
    );

    if (
      (eventType === "payment.failed" || eventType === "payment.cancelled") &&
      payment?.order_id
    ) {
      await releaseCheckoutHoldByRazorpayOrderId(payment.order_id);
    }

    if (
      (eventType === "payment.captured" || eventType === "order.paid") &&
      payment?.id &&
      payment.order_id
    ) {
      const notes = payment.notes || {};
      const userId = notes.userId;
      const addressId = notes.addressId;

      if (userId && addressId) {
        const result = await fulfillRazorpayCheckout({
          userId,
          addressId,
          razorpayOrderId: payment.order_id,
          razorpayPaymentId: payment.id,
          signature: "webhook",
          hidePriceOnInvoice: notes.hidePriceOnInvoice === "1",
          giftMessage: notes.giftMessage || null,
          occasionNote: notes.occasionNote || null,
          fastDelivery: notes.fastDelivery === "1",
          buyNowItemId: notes.buyNowItemId || undefined,
        });

        if (result.created) {
          void notifyOrderConfirmed(result.orderId).catch((error) =>
            console.error("Order email after webhook failed:", error),
          );
        }
      } else {
        const existing = await prisma.payment.findUnique({
          where: { transactionId: payment.order_id },
          include: {
            order: { include: { items: true } },
          },
        });
        if (
          existing &&
          existing.status !== "CAPTURED" &&
          existing.order.orderStatus !== "CANCELLED" &&
          existing.order.orderStatus !== "RETURNED" &&
          existing.order.orderStatus !== "REFUNDED"
        ) {
          const order = existing.order;

          // Amount check for COD→online captures (existing order total is fixed)
          try {
            const { razorpayService } = await import(
              "@/lib/payments/razorpay-service"
            );
            const rpPayment = await razorpayService.getPaymentDetails(
              payment.id,
            );
            const expectedPaise = Math.round(Number(order.total) * 100);
            if (Number(rpPayment.amount) !== expectedPaise) {
              console.error(
                `[webhook] COD convert amount mismatch order=${order.id} paid=${rpPayment.amount} expected=${expectedPaise}`,
              );
              return NextResponse.json(
                { ok: false, error: "Amount mismatch" },
                { status: 400 },
              );
            }
          } catch (verifyError) {
            console.error("[webhook] amount verify failed:", verifyError);
            return NextResponse.json(
              { ok: false, error: "Could not verify payment amount" },
              { status: 500 },
            );
          }

          await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`
              SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE
            `;

            const freshOrder = await tx.order.findUnique({
              where: { id: order.id },
              include: { items: true },
            });
            if (
              !freshOrder ||
              freshOrder.paymentStatus === "PAID" ||
              freshOrder.orderStatus === "CANCELLED"
            ) {
              return;
            }

            const claimed = await tx.payment.updateMany({
              where: { id: existing.id, status: { not: "CAPTURED" } },
              data: {
                status: "CAPTURED",
                provider: "RAZORPAY",
                providerPaymentId: payment.id,
              },
            });
            if (claimed.count !== 1) return;

            await tx.payment.updateMany({
              where: {
                orderId: order.id,
                provider: "COD",
                status: { not: "CAPTURED" },
              },
              data: { status: "FAILED" },
            });

            const shouldConfirm = freshOrder.orderStatus === "ORDERED";

            await tx.order.update({
              where: { id: order.id },
              data: {
                paymentStatus: "PAID",
                ...(shouldConfirm
                  ? { orderStatus: "CONFIRMED" as const }
                  : {}),
              },
            });

            if (shouldConfirm) {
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
                  note: "Paid online via Razorpay webhook (COD conversion)",
                },
              });
            }
          });
        }
      }
    }

    await prisma.processedWebhook.create({
      data: { provider: "RAZORPAY", eventId },
    });

    return NextResponse.json({ ok: true, event: eventType });
  } catch (error) {
    console.error("Razorpay webhook handler error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Handler failed",
      },
      { status: 500 },
    );
  }
}
