"use server";

import { createHash } from "crypto";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import prisma from "@/lib/prisma";
import { getCheckoutReward, RewardBalanceChangedError } from "@/lib/loyalty/checkout-rewards";
import { cartLineInclude } from "@/lib/cart/cart-lines";
import { pricedCartLines } from "@/lib/cart/line-pricing";
import { AuthError } from "@/lib/auth-helpers";
import { auth } from "@/lib/auth";
import { createOrderSchema, guestCheckoutAddressSchema } from "@/lib/validations/order";
import {
  ensureGuestCheckoutUser,
  GuestAccountConflictError,
} from "@/lib/checkout/guest-user";
import { getGuestCartToken } from "@/lib/cart/cart-session";
import { razorpayService } from "@/lib/payments/razorpay-service";
import { fulfillRazorpayCheckout } from "@/lib/payments/fulfill-razorpay";
import {
  cartTotals,
  CheckoutCartChangedError,
  createShopOrder,
  stockError,
  variantLabelFrom,
} from "@/lib/orders/place-order";
import { resolveCartCouponDiscount } from "@/lib/coupons/coupon-utils";
import { notifyOrderConfirmed } from "@/lib/email/transactional";
import { getCommerceSettings } from "@/lib/content/commerce-settings";
import { digitalGiftCardsEnabled, eligibleGiftCardSellers, GiftCardBalanceChangedError, reserveGiftCard, settleGiftCard } from "@/lib/gifting/digital-gift-cards";
import { giftCardChargePaise } from "@/lib/gifting/gift-card-charge";
import { recordEarningsForOrder } from "@/lib/payouts/record-earnings";
import { creditPurchaseRewards } from "@/lib/loyalty/loyalty-engine";
import { createCheckoutStockHold, releaseStaleCheckoutHolds } from "@/lib/orders/checkout-stock-hold";
import { resolveGstPercent } from "@/lib/tax/jewellery-gst";
import {
  getRequestIp,
  rateLimit,
  rateLimitMessage,
} from "@/lib/security/rate-limit";
import type { ActionResult } from "@/lib/utils";

type CreateOrderResult = {
  orderId?: string;
  orderNumber?: string;
  razorpayOrderId?: string;
  razorpayKeyId?: string;
  amount: number;
  giftQuote?: { giftPaise: number; totalPaise: number };
  addressId?: string;
};

function hashGuestToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

async function loadCheckoutCartByUser(userId: string) {
  return prisma.cart.findUnique({
    where: { userId },
    include: {
      items: {
        where: { savedForLater: false },
        include: cartLineInclude,
      },
    },
  });
}

async function loadCheckoutCartByGuestToken(guestToken: string) {
  return prisma.cart.findUnique({
    where: { guestToken },
    include: {
      items: {
        where: { savedForLater: false },
        include: cartLineInclude,
      },
    },
  });
}

function isIndiaAddress(country: string | null | undefined) {
  const value = String(country ?? "")
    .trim()
    .toUpperCase();
  return value === "IN" || value === "INDIA" || value === "";
}

export async function createOrder(
  formData: FormData,
): Promise<ActionResult<CreateOrderResult>> {
  try {
    const session = await auth();
    const guestToken = session?.user?.id ? null : await getGuestCartToken();
    const ip = await getRequestIp();
    const rateKey = session?.user?.id || guestToken || ip;
    const limited = rateLimit(`checkout:${rateKey}:${ip}`, 20, 60_000);
    if (!limited.ok) {
      return { success: false, error: rateLimitMessage(limited.retryAfterSec) };
    }

    const validatedData = createOrderSchema.parse({
      addressId: formData.get("addressId") || undefined,
      paymentMethod: formData.get("paymentMethod") || "RAZORPAY",
      hidePriceOnInvoice: formData.get("hidePriceOnInvoice"),
      giftMessage: formData.get("giftMessage") || undefined,
      occasionNote: formData.get("occasionNote") || undefined,
      fastDelivery: formData.get("fastDelivery"),
      guestFullName: formData.get("guestFullName") || undefined,
      guestEmail: formData.get("guestEmail") || undefined,
      guestPhone: formData.get("guestPhone") || undefined,
      guestLine1: formData.get("guestLine1") || undefined,
      guestLine2: formData.get("guestLine2") || undefined,
      guestCity: formData.get("guestCity") || undefined,
      guestState: formData.get("guestState") || undefined,
      guestPostalCode: formData.get("guestPostalCode") || undefined,
      guestCountry: formData.get("guestCountry") || "IN",
    });

    const commerce = await getCommerceSettings();
    const giftCardId = String(formData.get("giftCardId") || "");
    const checkoutToken = String(formData.get("checkoutToken") || "");
    const expectedGiftTotal = Number(formData.get("giftOrderTotalPaise") || 0);
    const expectedGiftPaise = Number(formData.get("giftCardPaise") || 0);
    const signedInUserId = session?.user?.id;
    if (giftCardId && (!signedInUserId || !digitalGiftCardsEnabled() ||
        validatedData.paymentMethod !== "RAZORPAY" || !/^[a-z0-9-]{1,64}$/i.test(giftCardId) ||
        !/^[a-f0-9-]{36}$/i.test(checkoutToken) || !Number.isSafeInteger(expectedGiftPaise) || expectedGiftPaise <= 0 || !Number.isSafeInteger(expectedGiftTotal) || expectedGiftTotal <= 0)) {
      throw new GiftCardBalanceChangedError();
    }
    const giftCheckoutRef = giftCardId && signedInUserId
      ? `gc_${hashGuestToken(`${signedInUserId}:${checkoutToken}`)}` : null;
    if (giftCheckoutRef) {
      const paid = await prisma.payment.findUnique({
        where: { transactionId: giftCheckoutRef },
        select: { orderId: true, order: { select: { orderNumber: true } } },
      });
      if (paid) return { success: true, data: { orderId: paid.orderId, orderNumber: paid.order.orderNumber, amount: 0 } };
      await releaseStaleCheckoutHolds({ userId: signedInUserId });
    }

    let userId: string | null = session?.user?.id ?? null;
    let address: Awaited<ReturnType<typeof prisma.address.findUnique>> = null;
    let cart: Awaited<ReturnType<typeof loadCheckoutCartByUser>> = null;
    let guestTokenHash: string | null = null;

    if (userId) {
      if (validatedData.addressId) {
        address = await prisma.address.findUnique({
          where: { id: validatedData.addressId },
        });
        if (!address || address.userId !== userId) {
          return { success: false, error: "Invalid address" };
        }
      } else {
        const guest = guestCheckoutAddressSchema.parse({
          fullName: validatedData.guestFullName,
          email: validatedData.guestEmail,
          phone: validatedData.guestPhone,
          line1: validatedData.guestLine1,
          line2: validatedData.guestLine2 || "",
          city: validatedData.guestCity,
          state: validatedData.guestState,
          postalCode: validatedData.guestPostalCode,
          country: validatedData.guestCountry || "IN",
        });

        const existingCount = await prisma.address.count({ where: { userId } });
        address = await prisma.address.create({
          data: {
            userId,
            name: guest.fullName,
            phone: guest.phone,
            addressLine1: guest.line1,
            addressLine2: guest.line2 || null,
            city: guest.city,
            state: guest.state,
            postalCode: guest.postalCode,
            country: guest.country || "IN",
            isDefault: existingCount === 0,
          },
        });
      }

      cart = await loadCheckoutCartByUser(userId);
    } else {
      if (!guestToken) {
        return { success: false, error: "Cart is empty" };
      }
      cart = await loadCheckoutCartByGuestToken(guestToken);
      if (!cart || cart.items.length === 0) {
        return { success: false, error: "Cart is empty" };
      }

      const guest = guestCheckoutAddressSchema.parse({
        fullName: validatedData.guestFullName,
        email: validatedData.guestEmail,
        phone: validatedData.guestPhone,
        line1: validatedData.guestLine1,
        line2: validatedData.guestLine2 || "",
        city: validatedData.guestCity,
        state: validatedData.guestState,
        postalCode: validatedData.guestPostalCode,
        country: validatedData.guestCountry || "IN",
      });

      const user = await ensureGuestCheckoutUser({
        email: guest.email,
        name: guest.fullName,
        phone: guest.phone,
      });
      userId = user.id;
      guestTokenHash = hashGuestToken(guestToken);

      address = await prisma.address.create({
        data: {
          userId,
          name: guest.fullName,
          phone: guest.phone,
          addressLine1: guest.line1,
          addressLine2: guest.line2 || null,
          city: guest.city,
          state: guest.state,
          postalCode: guest.postalCode,
          country: guest.country || "IN",
          isDefault: false,
        },
      });
    }

    if (!userId || !address) {
      return { success: false, error: "Delivery address is required" };
    }

    if (!cart || cart.items.length === 0) {
      return { success: false, error: "Cart is empty" };
    }

    const buyNowItemId = String(formData.get("buyNowItemId") || "").trim();
    const checkoutItems = pricedCartLines(buyNowItemId
      ? cart.items.filter((item) => item.id === buyNowItemId)
      : cart.items);

    if (checkoutItems.length === 0) {
      return {
        success: false,
        error: buyNowItemId
          ? "Buy now item is no longer in your cart"
          : "Cart is empty",
      };
    }

    if (!isIndiaAddress(address.country)) {
      return {
        success: false,
        error:
          "Checkout currently supports India addresses only. Email support for international orders.",
      };
    }

    if (validatedData.paymentMethod === "RAZORPAY" && !commerce.razorpayEnabled) {
      return { success: false, error: "Online payment is temporarily unavailable" };
    }

    if (validatedData.paymentMethod === "COD" && !commerce.codEnabled) {
      return {
        success: false,
        error: "Cash on Delivery is not available. Please pay online.",
      };
    }

    const availability = stockError(checkoutItems);
    if (availability) {
      return { success: false, error: availability };
    }

    const lineSubtotal = checkoutItems.reduce(
      (sum, item) => sum + Number(item.variant.price) * item.quantity,
      0,
    );
    const applied = session?.user?.id
      ? await resolveCartCouponDiscount(cart.couponCode, userId, lineSubtotal)
      : null;
    const requestedPoints = Number(formData.get("rewardPoints") || 0);
    const expectedRewardPaise = Number(formData.get("rewardDiscountPaise") || 0);
    if (!Number.isSafeInteger(requestedPoints) || requestedPoints < 0) {
      return { success: false, error: "Invalid reward points amount" };
    }
    const reward = requestedPoints && session?.user?.id && !applied
      ? await getCheckoutReward(userId, lineSubtotal, requestedPoints)
      : null;
    if (requestedPoints && (
      !reward || reward.pointsUsed !== requestedPoints ||
      Math.round(reward.discountInr * 100) !== expectedRewardPaise
    )) {
      return { success: false, error: new RewardBalanceChangedError().message };
    }

    const couponOptions = {
      discount: reward?.discountInr ?? applied?.discount ?? 0,
      couponCode: applied?.code ?? null,
      couponId: applied?.coupon.id ?? null,
    };
    const commerceShipping = {
      freeShippingThreshold: commerce.freeShippingThreshold,
      shippingFee: commerce.shippingFee,
      fastDeliveryFee:
        commerce.fastDeliveryEnabled && validatedData.fastDelivery
          ? commerce.fastDeliveryFee
          : 0,
    };

    let distanceKm: number | undefined;
    try {
      const { distanceKmBetweenPins, deliveryOriginPin } = await import(
        "@/lib/google/maps"
      );
      const km = await distanceKmBetweenPins(
        deliveryOriginPin(),
        address.postalCode,
      );
      if (km != null) distanceKm = km;
    } catch {
      // Flat shipping fee fallback when Maps is unavailable
    }

    const totals = cartTotals(checkoutItems, {
      discount: couponOptions.discount,
      distanceKm,
      ...commerceShipping,
    });

    if (
      validatedData.paymentMethod === "COD" &&
      commerce.maxCodOrderAmount > 0 &&
      totals.total > commerce.maxCodOrderAmount
    ) {
      return {
        success: false,
        error: `COD is limited to orders up to ₹${commerce.maxCodOrderAmount}. Please pay online.`,
      };
    }

    const hidePriceOnInvoice = Boolean(validatedData.hidePriceOnInvoice);
    const giftMessage = validatedData.giftMessage || null;
    const occasionNote = validatedData.occasionNote || null;

    if (validatedData.paymentMethod === "RAZORPAY") {
      const totalPaise = Math.round(totals.total * 100);
      let amountPaise = totalPaise;
      let giftCard;
      if (giftCardId) {
        if (!eligibleGiftCardSellers(checkoutItems)) throw new GiftCardBalanceChangedError();
        const card = await prisma.digitalGiftCard.findFirst({
          where: { id: giftCardId, ownerId: userId, suspended: false, activatedAt: { not: null } },
          select: { balancePaise: true },
        });
        const amount = card ? giftCardChargePaise(card.balancePaise, totalPaise) : 0;
        if (amount <= 0) throw new GiftCardBalanceChangedError();
        if (amount !== expectedGiftPaise || totalPaise !== expectedGiftTotal) {
          return { success: true, data: { amount: (totalPaise - amount) / 100, giftQuote: { giftPaise: amount, totalPaise } } };
        }
        giftCard = { cardId: giftCardId, amountPaise: amount };
        amountPaise -= amount;
      }

      if (giftCard && giftCheckoutRef && amountPaise === 0) {
        const charge = giftCard;
        const result = await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(88442202, hashtext(${giftCheckoutRef}))::text`;
          const prior = await tx.payment.findUnique({
            where: { transactionId: giftCheckoutRef },
            select: { orderId: true, order: { select: { orderNumber: true } } },
          });
          if (prior) return { id: prior.orderId, orderNumber: prior.order.orderNumber, created: false };
          const placed = await createShopOrder(tx, {
            userId, address, items: checkoutItems, cartId: cart.id, paymentStatus: "PAID",
            orderStatus: "CONFIRMED", deductStock: true, verifyCart: true, hidePriceOnInvoice,
            giftMessage, occasionNote, commerce: commerceShipping, distanceKm,
            ...couponOptions, reward: reward ?? undefined,
          });
          await reserveGiftCard(tx, userId, giftCheckoutRef, charge);
          await settleGiftCard(tx, giftCheckoutRef, placed.order.id);
          await tx.payment.create({
            data: { orderId: placed.order.id, provider: "GIFT_CARD", transactionId: giftCheckoutRef,
              amount: charge.amountPaise / 100, currency: "INR", status: "CAPTURED" },
          });
          await recordEarningsForOrder(placed.order.id, tx);
          return { id: placed.order.id, orderNumber: placed.order.orderNumber, created: true };
        });
        if (result.created) {
          await creditPurchaseRewards({ userId, orderId: result.id, orderNumber: result.orderNumber, orderTotalInr: totalPaise / 100 })
            .catch((error) => console.error("Gift card order referral reward failed", error));
          void notifyOrderConfirmed(result.id).catch((error) => console.error("Gift card order email failed", error));
        }
        for (const path of ["/cart", "/orders", "/checkout", "/gift-cards", "/seller/orders", "/admin/orders"]) revalidatePath(path);
        return { success: true, data: { orderId: result.id, orderNumber: result.orderNumber, amount: 0 } };
      }
      const razorpayOrder = await razorpayService.createOrder({
        amount: amountPaise,
        currency: "INR",
        receipt: `chk${Date.now()}`.slice(0, 40),
        notes: {
          userId,
          addressId: address.id,
          guestTokenHash: guestTokenHash ?? "",
          couponCode: couponOptions.couponCode ?? "",
          hidePriceOnInvoice: hidePriceOnInvoice ? "1" : "0",
          giftMessage: (giftMessage ?? "").slice(0, 200),
          occasionNote: (occasionNote ?? "").slice(0, 200),
          fastDelivery: commerceShipping.fastDeliveryFee > 0 ? "1" : "0",
          buyNowItemId: buyNowItemId || "",
          expectedAmountPaise: String(amountPaise),
        },
      });

      try {
        await createCheckoutStockHold({
          userId,
          razorpayOrderId: razorpayOrder.id,
          lines: checkoutItems.map((item) => ({
            variantId: item.variantId,
            quantity: item.quantity,
          })),
          snapshot: {
            cartId: cart.id,
            guestTokenHash,
            distanceKm,
            discount: couponOptions.discount,
            couponCode: couponOptions.couponCode,
            couponId: couponOptions.couponId,
            hidePriceOnInvoice,
            giftMessage,
            occasionNote,
            commerce: commerceShipping,
            expectedTotalPaise: amountPaise,
            reward: reward ?? undefined,
            giftCard,
            items: checkoutItems.map((item) => ({
              cartItemId: item.id,
              productId: item.productId,
              variantId: item.variantId,
              sellerId: item.product.sellerId,
              quantity: item.quantity,
              price: Number(item.variant.price),
              customization: item.customization ? {
                specSummary: item.customization.specSummary,
                extraPrice: Number(item.customization.extraPrice),
                customData: item.customization.customData,
              } : null,
              taxPercent: resolveGstPercent(Number(item.product.tax)),
              productName: item.product.name,
              sku: item.variant.sku,
              variantLabel: variantLabelFrom(item.variant.attributes),
              hsn: item.product.hsn,
              certificateNumber: item.product.certificateNumber,
              giftPackaging: item.giftPackaging,
              attributes: item.product.attributes,
            })),
          },
        });
      } catch (holdError) {
        console.error("Checkout stock hold failed:", holdError);
        return {
          success: false,
          error:
            holdError instanceof Error
              ? holdError.message
              : "Could not reserve stock for payment",
        };
      }

      return {
        success: true,
        data: {
          razorpayOrderId: razorpayOrder.id,
          razorpayKeyId: process.env.RAZORPAY_KEY_ID ?? "",
          amount: amountPaise / 100,
          addressId: address.id,
        },
      };
    }

    const { order } = await prisma.$transaction(async (tx) => {
      const placed = await createShopOrder(tx, {
        userId,
        address,
        items: checkoutItems,
        cartId: cart.id,
        paymentStatus: "PENDING",
        orderStatus: "ORDERED",
        deductStock: false,
        hidePriceOnInvoice,
        giftMessage,
        occasionNote,
        commerce: commerceShipping,
        distanceKm,
        ...couponOptions,
        reward: reward ?? undefined,
      });

      await tx.payment.create({
        data: {
          orderId: placed.order.id,
          provider: "COD",
          transactionId: `cod_${placed.order.orderNumber}`,
          amount: placed.totals.total,
          currency: "INR",
          status: "CREATED",
        },
      });

      return placed;
    });

    revalidatePath("/cart");
    revalidatePath("/orders");
    revalidatePath("/checkout");
    revalidatePath("/seller");
    revalidatePath("/seller/orders");
    revalidatePath("/admin/orders");

    void notifyOrderConfirmed(order.id).catch((error) =>
      console.error("COD order email failed:", error),
    );

    return {
      success: true,
      data: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        amount: totals.total,
      },
    };
  } catch (error) {
    console.error("Create order error:", error);
    if (error instanceof CheckoutCartChangedError || error instanceof RewardBalanceChangedError || error instanceof GiftCardBalanceChangedError) {
      return { success: false, error: error.message };
    }
    if (error instanceof GuestAccountConflictError) {
      return { success: false, error: error.message };
    }
    if (error instanceof AuthError) {
      return { success: false, error: "Please log in to place an order" };
    }
    if (error instanceof ZodError) {
      return {
        success: false,
        error: error.issues[0]?.message ?? "Invalid checkout details",
      };
    }
    return {
      success: false,
      error:
        error instanceof Error &&
        (error.message.startsWith("Razorpay") ||
          error.message.includes("available stock") ||
          error.message.includes("promo code"))
          ? error.message
          : "Failed to create order",
    };
  }
}

export async function confirmRazorpayOrder(input: {
  addressId: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  hidePriceOnInvoice?: boolean;
  giftMessage?: string;
  occasionNote?: string;
  fastDelivery?: boolean;
  buyNowItemId?: string;
}): Promise<ActionResult<{ orderId: string; orderNumber: string }>> {
  try {
    const session = await auth();
    const guestToken = session?.user?.id ? null : await getGuestCartToken();

    const isValid = razorpayService.verifyPaymentSignature({
      razorpay_order_id: input.razorpay_order_id,
      razorpay_payment_id: input.razorpay_payment_id,
      razorpay_signature: input.razorpay_signature,
    });
    if (!isValid) {
      return { success: false, error: "Invalid payment signature" };
    }

    const address = await prisma.address.findUnique({
      where: { id: input.addressId },
    });
    if (!address) {
      return { success: false, error: "Invalid address" };
    }
    if (session?.user?.id && session.user.id !== address.userId) {
      return { success: false, error: "Invalid address" };
    }

    // Bind confirm to the Razorpay order notes (blocks address/user/guest swap)
    try {
      const rpOrder = await razorpayService.getOrder(input.razorpay_order_id);
      if (
        rpOrder.notes?.addressId &&
        rpOrder.notes.addressId !== address.id
      ) {
        return { success: false, error: "Payment does not match this address" };
      }
      if (
        rpOrder.notes?.userId &&
        rpOrder.notes.userId !== address.userId
      ) {
        return { success: false, error: "Payment does not match this account" };
      }
      if (!session?.user?.id) {
        const expectedGuestHash = rpOrder.notes?.guestTokenHash?.trim() || "";
        const actualGuestHash = guestToken ? hashGuestToken(guestToken) : "";
        if (!expectedGuestHash || expectedGuestHash !== actualGuestHash) {
          return {
            success: false,
            error: "Checkout session expired. Please sign in or contact support.",
          };
        }
      }
    } catch (error) {
      console.error("confirmRazorpayOrder order lookup failed:", error);
      return { success: false, error: "Could not verify payment with Razorpay" };
    }

    const result = await fulfillRazorpayCheckout({
      userId: address.userId,
      addressId: address.id,
      razorpayOrderId: input.razorpay_order_id,
      razorpayPaymentId: input.razorpay_payment_id,
      signature: input.razorpay_signature,
      hidePriceOnInvoice: Boolean(input.hidePriceOnInvoice),
      giftMessage: input.giftMessage,
      occasionNote: input.occasionNote,
      fastDelivery: Boolean(input.fastDelivery),
      buyNowItemId: input.buyNowItemId?.trim() || undefined,
    });

    if (result.created) {
      void notifyOrderConfirmed(result.orderId).catch((error) =>
        console.error("Razorpay order email failed:", error),
      );
    }

    revalidatePath("/cart");
    revalidatePath("/orders");
    revalidatePath(`/orders/${result.orderId}`);
    revalidatePath("/checkout");
    revalidatePath("/seller");
    revalidatePath("/seller/orders");
    revalidatePath("/admin/orders");

    return {
      success: true,
      data: { orderId: result.orderId, orderNumber: result.orderNumber },
    };
  } catch (error) {
    console.error("Confirm Razorpay order error:", error);
    if (error instanceof AuthError) {
      return { success: false, error: "Please log in to place an order" };
    }
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to confirm payment",
    };
  }
}
