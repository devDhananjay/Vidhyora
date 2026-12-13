import type { Prisma } from "@prisma/client";

export const cartLineInclude = { product: true, variant: true, customization: true } as const;

export async function lockCart(tx: Prisma.TransactionClient, cartId: string) {
  await tx.$queryRaw`SELECT "id" FROM "Cart" WHERE "id" = ${cartId} FOR UPDATE`;
}

export async function activeVariantQuantity(tx: Prisma.TransactionClient, cartId: string, variantId: string, exceptId?: string) {
  const quantity = await tx.cartItem.aggregate({
    where: { cartId, variantId, savedForLater: false, ...(exceptId ? { id: { not: exceptId } } : {}) },
    _sum: { quantity: true },
  });
  return quantity._sum.quantity ?? 0;
}
