import prisma from "@/lib/prisma";
import { recordEarningsForOrder } from "@/lib/payouts/record-earnings";
import {
  cartTotals,
  createShopOrder,
  stockError,
} from "@/lib/orders/place-order";
import { resolveCartCouponDiscount } from "@/lib/coupons/coupon-utils";
import { getCommerceSettings } from "@/lib/content/commerce-settings";
import { razorpayService } from "@/lib/payments/razorpay-service";
import { consumeCheckoutStockHold } from "@/lib/orders/checkout-stock-hold";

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

  const commerce = await getCommerceSettings();
  const commerceShipping = {
    freeShippingThreshold: commerce.freeShippingThreshold,
    shippingFee: commerce.shippingFee,
    fastDeliveryFee:
      commerce.fastDeliveryEnabled && noteFast ? commerce.fastDeliveryFee : 0,
  };

  let distanceKm: number | undefined;
  try {
    const addressForDistance = await prisma.address.findUnique({
      where: { id: input.addressId },
      select: { postalCode: true },
    });
    if (addressForDistance?.postalCode) {
      const { distanceKmBetweenPins, deliveryOriginPin } = await import(
        "@/lib/google/maps"
      );
      const km = await distanceKmBetweenPins(
        deliveryOriginPin(),
        addressForDistance.postalCode,
      );
      if (km != null) distanceKm = km;
    }
  } catch {
    // flat fee fallback
  }

  type TxResult = {
    orderId: string;
    orderNumber: string;
    created: boolean;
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

        await consumeCheckoutStockHold(tx, input.razorpayOrderId);

        const cart = await tx.cart.findUnique({
          where: { userId: input.userId },
          include: {
            items: {
              where: { savedForLater: false },
              include: { product: true, variant: true },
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

        const address = await tx.address.findUnique({
          where: { id: input.addressId },
        });
        if (!address || address.userId !== input.userId) {
          throw new Error("Invalid address for payment fulfillment");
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
    throw error;
  }

  if (result.created) {
    try {
      await recordEarningsForOrder(result.orderId);
    } catch (error) {
      console.error("Record seller earnings error:", error);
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
