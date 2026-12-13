"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import prisma from "@/lib/prisma";
import { activeVariantQuantity, lockCart } from "@/lib/cart/cart-lines";
import { getOrCreateCartSession } from "@/lib/cart/cart-session";
import { addToCartSchema } from "@/lib/validations/cart";
import type { ActionResult } from "@/lib/utils";

export async function addToCart(
  formData: FormData,
): Promise<ActionResult<{ cartItemId: string }>> {
  try {
    const rawData = {
      productId: formData.get("productId"),
      variantId: formData.get("variantId"),
      quantity: parseInt(formData.get("quantity") as string) || 1,
      giftPackaging: formData.get("giftPackaging") === "true",
    };

    const validatedData = addToCartSchema.parse(rawData);

    const variant = await prisma.productVariant.findUnique({
      where: { id: validatedData.variantId },
      include: {
        product: {
          select: {
            status: true,
            approvalStatus: true,
          },
        },
      },
    });

    if (!variant || !variant.isActive || variant.productId !== validatedData.productId) {
      return { success: false, error: "Product variant not found" };
    }

    if (
      variant.product.status !== "ACTIVE" ||
      variant.product.approvalStatus !== "APPROVED"
    ) {
      return { success: false, error: "Product is not available" };
    }

    const availableStock = variant.stock - variant.reservedStock;
    if (availableStock < validatedData.quantity) {
      return {
        success: false,
        error: `Only ${availableStock} items available in stock`,
      };
    }

    const { cartId } = await getOrCreateCartSession();

    const cartItemId = await prisma.$transaction(async (tx) => {
      await lockCart(tx, cartId);
      const key = { cartId, variantId: validatedData.variantId, lineKey: "" };
      const existing = await tx.cartItem.findUnique({ where: { cartId_variantId_lineKey: key } });
      const others = await activeVariantQuantity(tx, cartId, key.variantId, existing?.id);
      if (others + (existing?.quantity ?? 0) + validatedData.quantity > availableStock) return null;
      const item = await tx.cartItem.upsert({
        where: { cartId_variantId_lineKey: key },
        create: { ...key, productId: validatedData.productId, quantity: validatedData.quantity, giftPackaging: validatedData.giftPackaging },
        update: {
          quantity: { increment: validatedData.quantity },
          savedForLater: false,
          giftPackaging: validatedData.giftPackaging || existing?.giftPackaging || false,
        },
        select: { id: true },
      });
      return item.id;
    });
    if (!cartItemId) {
      return { success: false, error: "There isn't enough stock for another item in your cart" };
    }

    revalidatePath("/cart");
    revalidatePath("/", "layout");

    return {
      success: true,
      data: { cartItemId },
    };
  } catch (error) {
    if (error instanceof ZodError) {
      return {
        success: false,
        error: error.issues[0]?.message || "Invalid cart data",
      };
    }
    console.error("Add to cart error:", error);
    return {
      success: false,
      error: "Failed to add item to cart",
    };
  }
}
