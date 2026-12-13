import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { activeVariantQuantity, lockCart } from "@/lib/cart/cart-lines";
import type { ActionResult } from "@/lib/utils";

const variantWithProduct = {
  product: { select: {
    sellerId: true, status: true, approvalStatus: true,
    seller: { select: { verificationStatus: true } },
    category: { select: { slug: true, isActive: true, parent: { select: { slug: true } } } },
  } },
} satisfies Prisma.ProductVariantInclude;

type CheckedVariant = Prisma.ProductVariantGetPayload<{ include: typeof variantWithProduct }>;
type Selection = { productId: string; variantId: string };
type BundleOptions = { percent: number; giftPackaging?: boolean };

export async function addCartSelections(
  cartId: string,
  selections: Selection[],
  resolveOptions?: (
    tx: Prisma.TransactionClient, variants: CheckedVariant[],
  ) => Promise<ActionResult<BundleOptions>> | ActionResult<BundleOptions>,
): Promise<ActionResult<{ addedCount: number }>> {
  if (!selections.length) return { success: false, error: "Select jewellery to add to the bag." };
  return prisma.$transaction(async (tx) => {
    await lockCart(tx, cartId);
    const variants = await tx.productVariant.findMany({
      where: { id: { in: selections.map(({ variantId }) => variantId) } },
      include: variantWithProduct,
    });
    const byId = new Map(variants.map((variant) => [variant.id, variant]));
    const quantities = new Map<string, number>();
    for (const selection of selections) {
      const variant = byId.get(selection.variantId);
      if (!variant?.isActive || variant.productId !== selection.productId ||
          variant.product.status !== "ACTIVE" || variant.product.approvalStatus !== "APPROVED" ||
          variant.product.seller.verificationStatus !== "APPROVED") {
        return { success: false, error: "One of these pieces is no longer available." };
      }
      quantities.set(variant.id, (quantities.get(variant.id) ?? 0) + 1);
    }

    const options = resolveOptions && await resolveOptions(tx, variants);
    if (options && !options.success) return options;
    const { percent, giftPackaging } = options?.data ?? { percent: 0 };
    const lineKey = percent > 0 ? `bundle:${randomUUID()}` : "";
    const planned: Array<{ variant: CheckedVariant; quantity: number; giftPackaging: boolean }> = [];

    for (const [variantId, count] of quantities) {
      const variant = byId.get(variantId)!;
      const key = { cartId, variantId, lineKey };
      const existing = lineKey ? null : await tx.cartItem.findUnique({ where: { cartId_variantId_lineKey: key } });
      const others = await activeVariantQuantity(tx, cartId, variantId, existing?.id);
      const quantity = count + (existing?.quantity ?? 0);
      if (others + quantity > variant.stock - variant.reservedStock) {
        return { success: false, error: "There is insufficient stock for one or more selected pieces." };
      }
      planned.push({ variant, quantity, giftPackaging: Boolean(giftPackaging || existing?.giftPackaging) });
    }

    for (const line of planned) {
      const key = { cartId, variantId: line.variant.id, lineKey };
      await tx.cartItem.upsert({
        where: { cartId_variantId_lineKey: key },
        create: {
          ...key, productId: line.variant.productId, quantity: line.quantity, giftPackaging: line.giftPackaging,
          bundlePercent: percent || null, bundleSize: percent ? selections.length : null,
        },
        update: { quantity: line.quantity, savedForLater: false, giftPackaging: line.giftPackaging },
      });
    }
    return { success: true, data: { addedCount: selections.length } };
  });
}
