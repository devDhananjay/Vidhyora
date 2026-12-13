"use server";

import { revalidatePath } from "next/cache";
import { getOrCreateCartSession } from "@/lib/cart/cart-session";
import { addCartSelections } from "@/lib/cart/add-selections";
import { getCommerceSettings } from "@/lib/content/commerce-settings";
import { comboInputSchema, comboTypeOf, previewCombo } from "@/lib/cart/combo";
import type { ActionResult } from "@/lib/utils";

export async function addCustomCombo(raw: unknown): Promise<ActionResult<{ addedCount: number }>> {
  const parsed = comboInputSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid combo." };
  const { items, giftPackaging, quotedDiscountPercent, quotedSubtotalPaise } = parsed.data;
  try {
    const [{ cartId }, settings] = await Promise.all([getOrCreateCartSession(), getCommerceSettings()]);
    const result = await addCartSelections(cartId, items, (_tx, variants) => {
      const types = variants.map(({ product }) =>
        product.category.isActive ? comboTypeOf(product.category) : null);
      if (types.some((type) => !type) || items.length > settings.comboMaximumPieces ||
          (settings.comboDistinctCategories && new Set(types).size !== types.length)) {
        return { success: false, error: "This selection no longer meets the combo rules. Review your choices." };
      }
      const price = previewCombo(variants.map((variant) => Number(variant.price)), settings.comboDiscountPercent);
      if (settings.comboDiscountPercent !== quotedDiscountPercent || price.subtotalPaise !== quotedSubtotalPaise) {
        return { success: false, error: "The combo price changed. Refresh the page before adding it." };
      }
      return { success: true, data: { percent: settings.comboDiscountPercent, giftPackaging } };
    });
    if (result.success) {
      revalidatePath("/cart");
      revalidatePath("/checkout");
    }
    return result;
  } catch (error) {
    console.error("Custom combo cart update failed", error);
    return { success: false, error: "Could not add your combo. Please try again." };
  }
}
