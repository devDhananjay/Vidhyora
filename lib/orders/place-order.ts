import type { Address, Prisma } from "@prisma/client";
import { calculateOrderTotals, generateOrderNumber } from "@/lib/orders/order-utils";
import { giftPackagingFeeForItems } from "@/lib/cart/gift-packaging";
import { DEFAULT_HSN, resolveGstPercent } from "@/lib/tax/jewellery-gst";
import { buildJewelleryBreakup } from "@/lib/orders/jewellery-breakup";
import { DEFAULT_COMMERCE_SETTINGS } from "@/lib/validations/site-settings";
import type { CommerceSettings } from "@/lib/validations/site-settings";

export type PlaceOrderLine = {
  id: string;
  productId: string;
  variantId: string;
  quantity: number;
  giftPackaging: boolean;
  product: {
    name: string;
    sellerId: string;
    tax: unknown;
    hsn: string | null;
    certificateNumber: string | null;
    attributes: unknown;
  };
  variant: {
    price: unknown;
    sku: string;
    stock: number;
    reservedStock: number;
    attributes: unknown;
  };
};

export function variantLabelFrom(attributes: unknown): string | null {
  if (!attributes || typeof attributes !== "object") return null;
  const parts = Object.entries(attributes as Record<string, unknown>)
    .filter(([, value]) => value != null && value !== "")
    .map(([key, value]) => `${key}: ${String(value)}`);
  return parts.length > 0 ? parts.join(", ") : null;
}

export function addressSnapshot(address: Address) {
  return {
    name: address.name,
    phone: address.phone,
    addressLine1: address.addressLine1,
    addressLine2: address.addressLine2,
    city: address.city,
    state: address.state,
    country: address.country,
    postalCode: address.postalCode,
    landmark: address.landmark,
    label: (address as Address & { label?: string }).label ?? "HOME",
  };
}

export function cartTotals(
  items: Array<{
    quantity: number;
    giftPackaging: boolean;
    product: { tax: unknown };
    variant: { price: unknown };
  }>,
  options?: {
    discount?: number;
    distanceKm?: number;
    freeShippingThreshold?: number;
    shippingFee?: number;
    fastDeliveryFee?: number;
  },
) {
  return calculateOrderTotals(
    items.map((item) => ({
      price: Number(item.variant.price),
      quantity: item.quantity,
      tax: resolveGstPercent(Number(item.product.tax)),
    })),
    {
      ...options,
      giftPackagingFee: giftPackagingFeeForItems(items),
    },
  );
}

export function stockError(items: PlaceOrderLine[]): string | null {
  for (const item of items) {
    const available = item.variant.stock - item.variant.reservedStock;
    if (available <= 0) {
      return `${item.product.name} is out of stock. Please remove it from your cart.`;
    }
    if (available < item.quantity) {
      return `${item.product.name} — only ${available} available. Please update quantity.`;
    }
  }
  return null;
}

export async function createShopOrder(
  tx: Prisma.TransactionClient,
  options: {
    userId: string;
    address: Address;
    items: PlaceOrderLine[];
    cartId: string;
    paymentStatus: "PENDING" | "PAID";
    orderStatus: "ORDERED" | "CONFIRMED";
    deductStock: boolean;
    discount?: number;
    couponCode?: string | null;
    couponId?: string | null;
    hidePriceOnInvoice?: boolean;
    notes?: string | null;
    giftMessage?: string | null;
    occasionNote?: string | null;
    commerce?: Pick<
      CommerceSettings,
      "freeShippingThreshold" | "shippingFee" | "fastDeliveryFee"
    >;
    distanceKm?: number;
  },
) {
  const commerce = {
    freeShippingThreshold:
      options.commerce?.freeShippingThreshold ??
      DEFAULT_COMMERCE_SETTINGS.freeShippingThreshold,
    shippingFee:
      options.commerce?.shippingFee ?? DEFAULT_COMMERCE_SETTINGS.shippingFee,
    fastDeliveryFee: options.commerce?.fastDeliveryFee ?? 0,
  };
  const totals = cartTotals(options.items, {
    discount: options.discount,
    distanceKm: options.distanceKm,
    ...commerce,
  });
  const orderNumber = generateOrderNumber();

  for (const item of options.items) {
    if (options.deductStock) {
      const affected = await tx.$executeRaw`
        UPDATE "ProductVariant"
        SET "stock" = "stock" - ${item.quantity}
        WHERE "id" = ${item.variantId}
          AND ("stock" - "reservedStock") >= ${item.quantity}
      `;
      if (affected !== 1) {
        throw new Error(
          `${item.product.name} does not have enough available stock.`,
        );
      }
    } else {
      const affected = await tx.$executeRaw`
        UPDATE "ProductVariant"
        SET "reservedStock" = "reservedStock" + ${item.quantity}
        WHERE "id" = ${item.variantId}
          AND ("stock" - "reservedStock") >= ${item.quantity}
      `;
      if (affected !== 1) {
        throw new Error(
          `${item.product.name} does not have enough available stock.`,
        );
      }
    }
  }

  if (options.couponId && options.couponCode && totals.discount > 0) {
    const couponUpdated = await tx.$executeRaw`
      UPDATE "Coupon"
      SET "usageCount" = "usageCount" + 1
      WHERE "id" = ${options.couponId}
        AND "isActive" = true
        AND ("usageLimit" IS NULL OR "usageCount" < "usageLimit")
    `;
    if (couponUpdated !== 1) {
      throw new Error("This promo code has reached its usage limit");
    }
  }

  const fastNote =
    commerce.fastDeliveryFee > 0 ? "Fast delivery selected." : null;
  const notes = [options.notes, fastNote].filter(Boolean).join(" ") || null;

  const order = await tx.order.create({
    data: {
      orderNumber,
      userId: options.userId,
      subtotal: totals.subtotal,
      discount: totals.discount,
      shippingFee: totals.shippingFee,
      giftPackagingFee: totals.giftPackagingFee,
      tax: totals.tax,
      total: totals.total,
      couponCode: options.couponCode ?? null,
      notes: notes,
      giftMessage: options.giftMessage?.trim() || null,
      occasionNote: options.occasionNote?.trim() || null,
      hidePriceOnInvoice: Boolean(options.hidePriceOnInvoice),
      paymentStatus: options.paymentStatus,
      orderStatus: options.orderStatus,
      shippingAddress: addressSnapshot(options.address),
      billingAddress: addressSnapshot(options.address),
      items: {
        create: options.items.map((item) => {
          const unitPrice = Number(item.variant.price);
          const jewelleryBreakup = buildJewelleryBreakup({
            unitPrice,
            quantity: item.quantity,
            taxField: Number(item.product.tax),
            attributes: item.product.attributes,
          });
          return {
            productId: item.productId,
            variantId: item.variantId,
            sellerId: item.product.sellerId,
            quantity: item.quantity,
            price: unitPrice,
            tax: resolveGstPercent(Number(item.product.tax)),
            discount: 0,
            total: unitPrice * item.quantity,
            productName: item.product.name,
            sku: item.variant.sku,
            variantLabel: variantLabelFrom(item.variant.attributes),
            hsn: item.product.hsn || DEFAULT_HSN,
            certificateNumber: item.product.certificateNumber || null,
            giftPackaging: item.giftPackaging,
            jewelleryBreakup,
          };
        }),
      },
    },
    include: { items: { select: { id: true, productId: true, variantId: true } } },
  });

  // Preserve custom engraving/initials/birthstone specs onto OrderItemCustomization if migration is applied
  const cartItemIds = options.items.map((item) => item.id).filter(Boolean);
  if (cartItemIds.length > 0) {
    const hasCustomTables = await tx.$queryRaw<Array<{ exists: boolean }>>`
      SELECT (
        to_regclass('public."CartItemCustomization"') IS NOT NULL
        AND to_regclass('public."OrderItemCustomization"') IS NOT NULL
      ) AS "exists"
    `;
    if (hasCustomTables[0]?.exists) {
      const cartCustoms = await tx.cartItemCustomization.findMany({
        where: { cartItemId: { in: cartItemIds } },
        include: { cartItem: { select: { productId: true, variantId: true } } },
      });
      for (const cc of cartCustoms) {
        const targetOrderItem = order.items.find(
          (oi) =>
            oi.productId === cc.cartItem.productId &&
            oi.variantId === cc.cartItem.variantId,
        );
        if (targetOrderItem) {
          await tx.orderItemCustomization.create({
            data: {
              orderItemId: targetOrderItem.id,
              specSummary: cc.specSummary,
              extraPrice: cc.extraPrice,
              customData: cc.customData ?? {},
            },
          });
        }
      }
    }
  }

  if (options.couponId && options.couponCode && totals.discount > 0) {
    await tx.couponUsage.create({
      data: {
        couponId: options.couponId,
        userId: options.userId,
        orderId: order.id,
      },
    });
  }

  if (cartItemIds.length > 0) {
    await tx.cartItem.deleteMany({
      where: {
        id: { in: cartItemIds },
      },
    });
  }

  // Clear coupon only when the cart has no remaining checkout lines
  if (options.cartId) {
    const remaining = await tx.cartItem.count({
      where: { cartId: options.cartId, savedForLater: false },
    });
    if (remaining === 0) {
      await tx.cart.updateMany({
        where: { id: options.cartId },
        data: { couponCode: null },
      });
    }
  }

  await tx.orderStatusHistory.create({
    data: {
      orderId: order.id,
      status: options.orderStatus,
      actorId: options.userId,
    },
  });

  return { order, totals };
}
