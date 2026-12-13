"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { activeVariantQuantity, lockCart } from "@/lib/cart/cart-lines";
import {
  getOrCreateCartSession,
  ownsCart,
} from "@/lib/cart/cart-session";
import { saveForLaterSchema } from "@/lib/validations/cart";
import type { ActionResult } from "@/lib/utils";

export async function toggleSaveForLater(
  formData: FormData,
): Promise<ActionResult<void>> {
  try {
    const owner = await getOrCreateCartSession();

    const rawData = {
      cartItemId: formData.get("cartItemId"),
      savedForLater: formData.get("savedForLater") === "true",
    };

    const validatedData = saveForLaterSchema.parse(rawData);

    const error = await prisma.$transaction(async (tx) => {
      await lockCart(tx, owner.cartId);
      const item = await tx.cartItem.findUnique({
        where: { id: validatedData.cartItemId },
        include: { cart: true, variant: true },
      });
      if (!item || !ownsCart(item.cart, owner)) return "Cart item not found";
      if (item.savedForLater && !validatedData.savedForLater) {
        const otherUnits = await activeVariantQuantity(tx, owner.cartId, item.variantId, item.id);
        if (otherUnits + item.quantity > item.variant.stock - item.variant.reservedStock) {
          return "There isn't enough stock to move this item to your cart";
        }
      }
      await tx.cartItem.update({
        where: { id: item.id },
        data: { savedForLater: validatedData.savedForLater },
      });
      return null;
    });
    if (error) return { success: false, error };

    revalidatePath("/cart");

    return { success: true, data: undefined };
  } catch (error) {
    console.error("Save for later error:", error);
    return { success: false, error: "Failed to update cart item" };
  }
}
