"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { activeVariantQuantity, lockCart } from "@/lib/cart/cart-lines";
import {
  getOrCreateCartSession,
  ownsCart,
} from "@/lib/cart/cart-session";
import { updateCartItemSchema } from "@/lib/validations/cart";
import type { ActionResult } from "@/lib/utils";

export async function updateCartItemQuantity(
  formData: FormData,
): Promise<ActionResult<void>> {
  try {
    const owner = await getOrCreateCartSession();

    const rawData = {
      cartItemId: formData.get("cartItemId"),
      quantity: parseInt(formData.get("quantity") as string),
    };

    const validatedData = updateCartItemSchema.parse(rawData);

    const error = await prisma.$transaction(async (tx) => {
      await lockCart(tx, owner.cartId);
      const item = await tx.cartItem.findUnique({
        where: { id: validatedData.cartItemId },
        include: { cart: true, variant: true },
      });
      if (!item || !ownsCart(item.cart, owner)) return "Cart item not found";
      if (item.lineKey.startsWith("bundle:")) return "Add another complete set to increase its quantity";

      const available = item.variant.stock - item.variant.reservedStock;
      const others = item.savedForLater ? 0 : await activeVariantQuantity(tx, owner.cartId, item.variantId, item.id);
      if (others + validatedData.quantity > available) return `Only ${Math.max(0, available - others)} items available in stock`;
      await tx.cartItem.update({
        where: { id: item.id },
        data: { quantity: validatedData.quantity },
      });
      return null;
    });
    if (error) return { success: false, error };

    revalidatePath("/cart");
    revalidatePath("/", "layout");

    return { success: true, data: undefined };
  } catch (error) {
    console.error("Update cart item error:", error);
    return { success: false, error: "Failed to update cart item" };
  }
}
