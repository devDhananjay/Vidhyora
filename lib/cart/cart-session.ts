import { randomUUID } from "crypto";
import { cookies } from "next/headers";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { activeVariantQuantity, lockCart } from "@/lib/cart/cart-lines";

export const GUEST_CART_COOKIE = "vidyora-guest-cart";

const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export type CartSession = {
  cartId: string;
  userId: string | null;
  guestToken: string | null;
};

/** Read guest cart cookie (safe in RSC — does not set). */
export async function getGuestCartToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(GUEST_CART_COOKIE)?.value ?? null;
}

/** Create / refresh guest cart cookie (Server Actions / Route Handlers only). */
export async function ensureGuestCartToken(): Promise<string> {
  const store = await cookies();
  const existing = store.get(GUEST_CART_COOKIE)?.value;
  if (existing) return existing;

  const token = randomUUID();
  store.set(GUEST_CART_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
  return token;
}

export async function clearGuestCartToken() {
  const store = await cookies();
  store.delete(GUEST_CART_COOKIE);
}

/**
 * Get existing cart or create one for the current user / guest.
 * Must be called from a Server Action (may set cookie).
 */
export async function getOrCreateCartSession(): Promise<CartSession> {
  const session = await auth();

  if (session?.user?.id) {
    let cart = await prisma.cart.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    });
    if (!cart) {
      cart = await prisma.cart.create({
        data: { userId: session.user.id },
        select: { id: true },
      });
    }
    return { cartId: cart.id, userId: session.user.id, guestToken: null };
  }

  const guestToken = await ensureGuestCartToken();
  let cart = await prisma.cart.findUnique({
    where: { guestToken },
    select: { id: true },
  });
  if (!cart) {
    cart = await prisma.cart.create({
      data: { guestToken },
      select: { id: true },
    });
  }
  return { cartId: cart.id, userId: null, guestToken };
}

/** Whether a cart row belongs to the current session owner. */
export function ownsCart(
  cart: { userId: string | null; guestToken: string | null },
  owner: { userId: string | null; guestToken: string | null },
): boolean {
  if (owner.userId) return cart.userId === owner.userId;
  return Boolean(owner.guestToken && cart.guestToken === owner.guestToken);
}

/**
 * After login: merge guest cart items into the user cart, then drop guest cart + cookie.
 */
export async function mergeGuestCartIntoUser(userId: string): Promise<void> {
  const token = await getGuestCartToken();
  if (!token) return;

  const guestCart = await prisma.cart.findUnique({
    where: { guestToken: token },
    include: { items: true },
  });

  if (!guestCart) {
    await clearGuestCartToken();
    return;
  }

  if (guestCart.items.length === 0) {
    await prisma.cart.delete({ where: { id: guestCart.id } });
    await clearGuestCartToken();
    return;
  }

  const userCart = await prisma.cart.findUnique({
    where: { userId },
  });

  // No user cart yet — just attach the guest cart to the user
  if (!userCart) {
    await prisma.cart.update({
      where: { id: guestCart.id },
      data: { userId, guestToken: null },
    });
    await clearGuestCartToken();
    return;
  }

  await prisma.$transaction(async (tx) => {
    for (const id of [guestCart.id, userCart.id].sort()) await lockCart(tx, id);
    const items = await tx.cartItem.findMany({ where: { cartId: guestCart.id }, include: { variant: true } });
    for (const item of items) {
      const available = item.variant.stock - item.variant.reservedStock;
      if (item.lineKey) {
        const active = await activeVariantQuantity(tx, userCart.id, item.variantId);
        await tx.cartItem.update({
          where: { id: item.id },
          data: { cartId: userCart.id, savedForLater: item.savedForLater || active + item.quantity > available },
        });
        continue;
      }
      const existing = await tx.cartItem.findUnique({
        where: { cartId_variantId_lineKey: { cartId: userCart.id, variantId: item.variantId, lineKey: "" } },
      });
      const others = await activeVariantQuantity(tx, userCart.id, item.variantId, existing?.id);
      if (!existing) {
        await tx.cartItem.update({
          where: { id: item.id },
          data: { cartId: userCart.id, savedForLater: item.savedForLater || others + item.quantity > available },
        });
        continue;
      }
      const savedForLater = existing.savedForLater && item.savedForLater;
      const remaining = Math.max(0, available - others);
      await tx.cartItem.update({
        where: { id: existing.id },
        data: {
          quantity: savedForLater || remaining === 0 ? existing.quantity + item.quantity : Math.min(existing.quantity + item.quantity, remaining),
          giftPackaging: existing.giftPackaging || item.giftPackaging,
          savedForLater: savedForLater || remaining === 0,
        },
      });
    }

    if (guestCart.couponCode) {
      await tx.cart.updateMany({
        where: { id: userCart.id, couponCode: null },
        data: { couponCode: guestCart.couponCode },
      });
    }
    await tx.cart.delete({ where: { id: guestCart.id } });
  });
  await clearGuestCartToken();
}
