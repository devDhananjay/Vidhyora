import prisma from "@/lib/prisma";
import { GiftCardBalanceChangedError, settleGiftCard } from "@/lib/gifting/digital-gift-cards";
import { RewardBalanceChangedError } from "@/lib/loyalty/checkout-rewards";
import { cartLineInclude } from "@/lib/cart/cart-lines";
import { recordEarningsForOrder } from "@/lib/payouts/record-earnings";
import { creditPurchaseRewards } from "@/lib/loyalty/loyalty-engine";
import {
  cartTotals,
  createShopOrder,
  stockError,
  type PlaceOrderLine,
} from "@/lib/orders/place-order";
import { resolveCartCouponDiscount } from "@/lib/coupons/coupon-utils";
import { getCommerceSettings } from "@/lib/content/commerce-settings";
import { razorpayService } from "@/lib/payments/razorpay-service";
import {
  consumeCheckoutStockHold,
  parseHoldSnapshot,
  releaseCheckoutHoldByRazorpayOrderId,
  type CheckoutSnapshot,
} from "@/lib/orders/checkout-stock-hold";
import { refundCapturedGiftOrderPayment, refundRazorpayIfNeeded } from "@/lib/payouts/refund-return";

type FulfillInput = {
  userId: string;
  addressId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  signature?: string;
  hidePriceOnInvoice?: boolean;
  giftMessage?: string | null;
  occasionNote?: string | null;
  fastDelivery?: boolean;
  buyNowItemId?: string;
};

function isUniqueConstraintError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

function buildSnapshotOrderLines(snapshot: CheckoutSnapshot): PlaceOrderLine[] {
  return snapshot.items.map((item) => ({
    id: item.cartItemId,
    productId: item.productId,
    variantId: item.variantId,
    quantity: item.quantity,
    giftPackaging: item.giftPackaging,
    customization: item.customization,
    product: {
      name: item.productName,
      sellerId: item.sellerId,
      tax: item.taxPercent,
      hsn: item.hsn,
      certificateNumber: item.certificateNumber,
      attributes: item.attributes,
    },
    variant: {
      price: item.price,
      sku: item.sku,
      stock: item.quantity,
      reservedStock: 0,
      attributes: item.variantLabel
        ? Object.fromEntries(
            item.variantLabel
              .split(",")
              .map((part) => part.split(":").map((s) => s.trim()))
              .filter(([k, v]) => k && v),
          )
        : null,
    },
  }));
}

/**
 * Idempotent: create shop order after a successful Razorpay payment
 * (used by checkout confirm + webhook).
 */
export async function fulfillRazorpayCheckout(input: FulfillInput): Promise<{
  orderId: string;
  orderNumber: string;
  created: boolean;
}> {
  const existing = await prisma.payment.findUnique({
    where: { transactionId: input.razorpayOrderId },
    select: {
      orderId: true,
      order: { select: { orderNumber: true } },
    },
  });
  if (existing) {
    return {
      orderId: existing.orderId,
      orderNumber: existing.order.orderNumber,
      created: false,
    };
  }

  const [rpPayment, rpOrder] = await Promise.all([
    razorpayService.getPaymentDetails(input.razorpayPaymentId),
    razorpayService.getOrder(input.razorpayOrderId),
  ]);

  if (rpOrder.notes?.purpose === "digital_gift_card") throw new Error("This payment is for a digital gift card");
  const paidStatus = (rpPayment.status || "").toLowerCase();
  if (paidStatus !== "captured" && paidStatus !== "authorized") {
    throw new Error(`Payment not successful (status: ${rpPayment.status})`);
  }

  if (rpPayment.order_id && rpPayment.order_id !== input.razorpayOrderId) {
    throw new Error("Payment does not belong to this Razorpay order");
  }

  const paidPaise = Number(rpPayment.amount);
  const orderPaise = Number(rpOrder.amount);
  if (
    !Number.isFinite(paidPaise) ||
    !Number.isFinite(orderPaise) ||
    paidPaise <= 0 ||
    paidPaise !== orderPaise
  ) {
    throw new Error(
      `Payment amount mismatch with Razorpay order (paid=${paidPaise}, order=${orderPaise})`,
    );
  }

  const noteUserId = rpOrder.notes?.userId;
  if (noteUserId && noteUserId !== input.userId) {
    throw new Error("Payment user does not match checkout session");
  }

  const noteAddressId = rpOrder.notes?.addressId;
  if (noteAddressId && noteAddressId !== input.addressId) {
    throw new Error("Payment address does not match checkout session");
  }

  const noteBuyNow = rpOrder.notes?.buyNowItemId?.trim() || "";
  const buyNowItemId = input.buyNowItemId?.trim() || noteBuyNow;
  const noteFast =
    input.fastDelivery === true || rpOrder.notes?.fastDelivery === "1";
  const hidePriceOnInvoice =
    input.hidePriceOnInvoice === true ||
    rpOrder.notes?.hidePriceOnInvoice === "1";
  const giftMessage =
    input.giftMessage?.trim() || rpOrder.notes?.giftMessage || null;
  const occasionNote =
    input.occasionNote?.trim() || rpOrder.notes?.occasionNote || null;
  const noteCoupon = rpOrder.notes?.couponCode?.trim() || null;

  type TxResult = {
    orderId: string;
    orderNumber: string;
    created: boolean;
    giftTenderPaise?: number;
  };

  let result: TxResult;

  try {
    result = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(88442201, hashtext(${input.razorpayOrderId}))
        `;

        const lockedExisting = await tx.payment.findUnique({
          where: { transactionId: input.razorpayOrderId },
          select: {
            orderId: true,
            order: { select: { orderNumber: true } },
          },
        });
        if (lockedExisting) {
          return {
            orderId: lockedExisting.orderId,
            orderNumber: lockedExisting.order.orderNumber,
            created: false,
          };
        }

        const { snapshot, consumed } = await consumeCheckoutStockHold(
          tx,
          input.razorpayOrderId,
        );

        const address = await tx.address.findUnique({
          where: { id: input.addressId },
        });
        if (!address || address.userId !== input.userId) {
          throw new Error("Invalid address for payment fulfillment");
        }

        if (snapshot) {
          if (snapshot.rewardRefundRequired) throw snapshot.giftCard ? new GiftCardBalanceChangedError() : new RewardBalanceChangedError();
          if (snapshot.giftCard && (paidStatus !== "captured" || rpPayment.currency !== "INR" ||
              rpPayment.order_id !== input.razorpayOrderId)) throw new Error("Gift card checkout is awaiting payment capture");
          if (snapshot.giftCard && !consumed) throw new GiftCardBalanceChangedError();
          if (snapshot.expectedTotalPaise !== paidPaise) {
            throw new Error(
              "Payment total mismatch against checkout snapshot.",
            );
          }

          const snapshotLines = buildSnapshotOrderLines(snapshot);
          const placed = await createShopOrder(tx, {
            userId: input.userId,
            address,
            items: snapshotLines,
            cartId: snapshot.cartId,
            paymentStatus: "PAID",
            orderStatus: "CONFIRMED",
            deductStock: true,
            hidePriceOnInvoice: snapshot.hidePriceOnInvoice,
            giftMessage: snapshot.giftMessage,
            occasionNote: snapshot.occasionNote,
            commerce: snapshot.commerce,
            distanceKm: snapshot.distanceKm,
            discount: snapshot.discount,
            couponCode: snapshot.couponCode,
            couponId: snapshot.couponId,
            reward: snapshot.reward,
            rewardCheckoutRef: consumed ? input.razorpayOrderId : undefined,
          });

          if (snapshot.giftCard) {
            if (Math.round(placed.totals.total * 100) !== paidPaise + snapshot.giftCard.amountPaise) {
              throw new GiftCardBalanceChangedError();
            }
            await settleGiftCard(tx, input.razorpayOrderId, placed.order.id);
            await tx.payment.create({ data: {
              orderId: placed.order.id, provider: "GIFT_CARD", transactionId: `gift_${input.razorpayOrderId}`,
              amount: snapshot.giftCard.amountPaise / 100, currency: "INR", status: "CAPTURED",
            } });
          }

          await tx.payment.create({
            data: {
              orderId: placed.order.id,
              provider: "RAZORPAY",
              providerPaymentId: input.razorpayPaymentId,
              transactionId: input.razorpayOrderId,
              amount: paidPaise / 100,
              currency: "INR",
              status: "CAPTURED",
              metadata: {
                payment_id: input.razorpayPaymentId,
                signature: input.signature ?? null,
                source: "fulfill_snapshot",
                razorpay_amount_paise: paidPaise,
              },
            },
          });

          return {
            orderId: placed.order.id,
            orderNumber: placed.order.orderNumber,
            created: true,
            giftTenderPaise: snapshot.giftCard?.amountPaise,
          };
        }

        // Legacy fallback when no CheckoutStockHold snapshot exists
        const commerce = await getCommerceSettings();
        const commerceShipping = {
          freeShippingThreshold: commerce.freeShippingThreshold,
          shippingFee: commerce.shippingFee,
          fastDeliveryFee:
            commerce.fastDeliveryEnabled && noteFast
              ? commerce.fastDeliveryFee
              : 0,
        };

        let distanceKm: number | undefined;
        try {
          if (address.postalCode) {
            const { distanceKmBetweenPins, deliveryOriginPin } = await import(
              "@/lib/google/maps"
            );
            const km = await distanceKmBetweenPins(
              deliveryOriginPin(),
              address.postalCode,
            );
            if (km != null) distanceKm = km;
          }
        } catch {
          // flat fee fallback
        }

        const cart = await tx.cart.findUnique({
          where: { userId: input.userId },
          include: {
            items: {
              where: { savedForLater: false },
              include: cartLineInclude,
            },
          },
        });
        if (!cart || cart.items.length === 0) {
          throw new Error("Cart is empty — cannot fulfill payment");
        }

        const checkoutItems = buyNowItemId
          ? cart.items.filter((item) => item.id === buyNowItemId)
          : cart.items;

        if (checkoutItems.length === 0) {
          throw new Error(
            buyNowItemId
              ? "Buy now item is no longer in cart — cannot fulfill payment"
              : "Cart is empty — cannot fulfill payment",
          );
        }

        const availability = stockError(checkoutItems);
        if (availability) {
          throw new Error(availability);
        }

        const lineSubtotal = checkoutItems.reduce(
          (sum, item) => sum + Number(item.variant.price) * item.quantity,
          0,
        );
        const couponCode = noteCoupon || cart.couponCode;
        const applied = await resolveCartCouponDiscount(
          couponCode,
          input.userId,
          lineSubtotal,
        );
        const couponOptions = {
          discount: applied?.discount ?? 0,
          couponCode: applied?.code ?? null,
          couponId: applied?.coupon.id ?? null,
        };

        const previewTotals = cartTotals(checkoutItems, {
          discount: couponOptions.discount,
          distanceKm,
          ...commerceShipping,
        });
        const cartPaise = Math.round(Number(previewTotals.total) * 100);

        if (cartPaise !== paidPaise) {
          console.error(
            `[fulfill] cart/payment amount mismatch user=${input.userId} cartPaise=${cartPaise} paidPaise=${paidPaise} rpOrder=${input.razorpayOrderId}`,
          );
          throw new Error(
            "Cart changed after payment started. Payment is held — contact support for refund or retry with the same cart.",
          );
        }

        const placed = await createShopOrder(tx, {
          userId: input.userId,
          address,
          items: checkoutItems,
          cartId: cart.id,
          paymentStatus: "PAID",
          orderStatus: "CONFIRMED",
          deductStock: true,
          hidePriceOnInvoice,
          giftMessage: giftMessage?.trim() || null,
          occasionNote: occasionNote?.trim() || null,
          commerce: commerceShipping,
          distanceKm,
          ...couponOptions,
        });

        await tx.payment.create({
          data: {
            orderId: placed.order.id,
            provider: "RAZORPAY",
            providerPaymentId: input.razorpayPaymentId,
            transactionId: input.razorpayOrderId,
            amount: paidPaise / 100,
            currency: "INR",
            status: "CAPTURED",
            metadata: {
              payment_id: input.razorpayPaymentId,
              signature: input.signature ?? null,
              source: "fulfill",
              razorpay_amount_paise: paidPaise,
            },
          },
        });

        return {
          orderId: placed.order.id,
          orderNumber: placed.order.orderNumber,
          created: true,
        };
      },
      { timeout: 20000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const again = await prisma.payment.findUnique({
        where: { transactionId: input.razorpayOrderId },
        select: {
          orderId: true,
          order: { select: { orderNumber: true } },
        },
      });
      if (again) {
        return {
          orderId: again.orderId,
          orderNumber: again.order.orderNumber,
          created: false,
        };
      }
    }

    if (error instanceof RewardBalanceChangedError || error instanceof GiftCardBalanceChangedError) {
      // Once a late payment is queued for refund, a later retry must not create an order.
      const completed = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(88442201, hashtext(${input.razorpayOrderId}))
        `;
        const existingPayment = await tx.payment.findUnique({
          where: { transactionId: input.razorpayOrderId },
          select: { orderId: true, order: { select: { orderNumber: true } } },
        });
        if (existingPayment) {
          return { orderId: existingPayment.orderId, orderNumber: existingPayment.order.orderNumber, created: false };
        }
        const hold = await tx.checkoutStockHold.findUnique({ where: { razorpayOrderId: input.razorpayOrderId } });
        const saved = parseHoldSnapshot(hold?.lines);
        if (hold && (saved?.reward || saved?.giftCard) && !saved.rewardRefundRequired) {
          if (typeof hold.lines !== "object" || !hold.lines || Array.isArray(hold.lines)) throw error;
          await tx.checkoutStockHold.update({
            where: { id: hold.id },
            data: { lines: { ...hold.lines, snapshot: { ...(hold.lines.snapshot as import("@prisma/client").Prisma.InputJsonObject), rewardRefundRequired: true } } },
          });
        }
        return null;
      });
      if (completed) return completed;
    }

    if (
      error instanceof RewardBalanceChangedError || error instanceof GiftCardBalanceChangedError ||
      (error instanceof Error && error.message.includes("enough available stock"))
    ) {
      try {
        const refund = error instanceof GiftCardBalanceChangedError
          ? await refundCapturedGiftOrderPayment(input.razorpayPaymentId, paidPaise, `expired-checkout:${input.razorpayOrderId}`)
            .then(() => ({ skipped: false }))
          : await refundRazorpayIfNeeded(input.razorpayPaymentId, paidPaise / 100);
        if (!refund.skipped) {
          if (error instanceof GiftCardBalanceChangedError) {
            await releaseCheckoutHoldByRazorpayOrderId(input.razorpayOrderId);
          }
          throw new Error(
            "Availability changed after your payment session expired. An automatic refund has been initiated.",
          );
        }
      } catch (refundError) {
        if (
          refundError instanceof Error &&
          refundError.message.includes("automatic refund has been initiated")
        ) {
          throw refundError;
        }
        console.error("Auto-refund after stock exhaustion failed:", refundError);
      }
    }

    throw error;
  }

  if (result.created) {
    try {
      await recordEarningsForOrder(result.orderId);
    } catch (error) {
      console.error("Record seller earnings error:", error);
    }
    try {
      await creditPurchaseRewards({
        userId: input.userId,
        orderId: result.orderId,
        orderNumber: result.orderNumber,
        orderTotalInr: (paidPaise + (result.giftTenderPaise ?? 0)) / 100,
      });
    } catch (error) {
      console.error("Credit purchase rewards error:", error);
    }
  }

  return result;
}

export function cartTotalsPreview(
  items: Array<{ variant: { price: unknown }; quantity: number }>,
  discount = 0,
) {
  return cartTotals(items as never, { discount });
}
