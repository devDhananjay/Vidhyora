"use server";

import { getSiteUrl } from "@/lib/site-url";
import { addCartSelections } from "@/lib/cart/add-selections";
import { getOrCreateCartSession } from "@/lib/cart/cart-session";
import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/utils";
import {
  getOrCreateWishlistSession,
  getWishlistSessionId,
} from "@/lib/wishlist/wishlist-session";

export async function addToWishlist(
  productId: string,
): Promise<ActionResult<void>> {
  try {
    const { getIntegrationsSettings } = await import(
      "@/lib/content/integrations-settings"
    );
    const integrations = await getIntegrationsSettings();
    const { auth } = await import("@/lib/auth");
    const session = await auth();
    if (!integrations.guestWishlistEnabled && !session?.user?.id) {
      return {
        success: false,
        error: "Please sign in to save favourites",
      };
    }

    const owner = await getOrCreateWishlistSession();

    const existing = await prisma.wishlistItem.findFirst({
      where: {
        wishlistId: owner.wishlistId,
        productId,
      },
    });

    if (existing) {
      return {
        success: true,
        data: undefined,
      };
    }

    const variant = await prisma.productVariant.findFirst({
      where: { productId, isActive: true },
      select: { id: true },
      orderBy: { price: "asc" },
    });

    await prisma.wishlistItem.create({
      data: {
        wishlistId: owner.wishlistId,
        productId,
        variantId: variant?.id,
      },
    });

    revalidatePath("/wishlist");
    revalidatePath("/products");

    return {
      success: true,
      data: undefined,
    };
  } catch (error) {
    console.error("Add to wishlist error:", error);
    return {
      success: false,
      error: "Failed to add to wishlist",
    };
  }
}

export async function removeFromWishlist(
  productId: string,
): Promise<ActionResult<void>> {
  try {
    const wishlistId = await getWishlistSessionId();
    if (!wishlistId) {
      return {
        success: false,
        error: "Wishlist not found",
      };
    }

    await prisma.wishlistItem.deleteMany({
      where: {
        wishlistId,
        productId,
      },
    });

    revalidatePath("/wishlist");
    revalidatePath("/products");

    return {
      success: true,
      data: undefined,
    };
  } catch (error) {
    console.error("Remove from wishlist error:", error);
    return {
      success: false,
      error: "Failed to remove from wishlist",
    };
  }
}

export async function getWishlistProductIds() {
  const wishlistId = await getWishlistSessionId();
  if (!wishlistId) return [];

  const items = await prisma.wishlistItem.findMany({
    where: { wishlistId },
    select: { productId: true },
  });

  return items.map((item) => item.productId);
}

export async function getWishlist() {
  try {
    const wishlistId = await getWishlistSessionId();
    if (!wishlistId) return { items: [], shareToken: null as string | null };

    const wishlist = await prisma.wishlist.findUnique({
      where: { id: wishlistId },
      select: {
        shareToken: true,
        items: {
          include: {
            product: {
              include: {
                variants: {
                  where: { isActive: true },
                  orderBy: { price: "asc" },
                  take: 1,
                },
              },
            },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    return {
      items: wishlist?.items || [],
      shareToken: wishlist?.shareToken || null,
    };
  } catch (error) {
    console.error("Get wishlist error:", error);
    return { items: [], shareToken: null };
  }
}

export async function enableWishlistShare(): Promise<
  ActionResult<{ shareUrl: string; shareToken: string }>
> {
  try {
    const wishlistId = await getWishlistSessionId();
    if (!wishlistId) return { success: false, error: "Save a piece before creating a share link." };

    const token = await prisma.$transaction(async (tx) => {
      await tx.wishlist.updateMany({
        where: { id: wishlistId, shareToken: null, items: { some: {} } },
        data: { shareToken: `w${crypto.randomUUID().replace(/-/g, "")}` },
      });
      const wishlist = await tx.wishlist.findUnique({ where: { id: wishlistId }, select: { shareToken: true } });
      return wishlist?.shareToken ?? null;
    });
    if (!token) return { success: false, error: "Save a piece before creating a share link." };

    revalidatePath("/wishlist");
    return { success: true, data: { shareToken: token, shareUrl: `${getSiteUrl()}/w/${token}` } };
  } catch (error) {
    console.error("Enable wishlist share error:", error);
    return { success: false, error: "Failed to create share link" };
  }
}

export async function disableWishlistShare(): Promise<ActionResult<void>> {
  try {
    const wishlistId = await getWishlistSessionId();
    if (!wishlistId) {
      return { success: false, error: "Wishlist not found" };
    }
    await prisma.wishlist.update({
      where: { id: wishlistId },
      data: { shareToken: null },
    });
    revalidatePath("/wishlist");
    return { success: true, data: undefined };
  } catch (error) {
    console.error("Disable wishlist share error:", error);
    return { success: false, error: "Failed to disable sharing" };
  }
}

export async function getSharedWishlist(token: string) {
  if (typeof token !== "string" || !/^w(?:[a-f0-9]{16}|[a-f0-9]{32})$/.test(token)) return null;
  const wishlist = await prisma.wishlist.findUnique({
    where: { shareToken: token },
    select: {
      id: true,
      items: {
        where: { product: { status: "ACTIVE", approvalStatus: "APPROVED", seller: { verificationStatus: "APPROVED" } } },
        include: {
          product: {
            include: {
              variants: {
                where: { isActive: true },
                orderBy: { price: "asc" },
                take: 1,
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!wishlist) return null;
  return { items: wishlist.items };
}

export async function addWishlistToCart(): Promise<ActionResult<{ addedCount: number; skippedCount: number }>> {
  try {
    const wishlistId = await getWishlistSessionId();
    if (!wishlistId) return { success: false, error: "Your wishlist is empty." };
    const rows = await prisma.wishlistItem.findMany({
      where: {
        wishlistId,
        product: { status: "ACTIVE", approvalStatus: "APPROVED", seller: { verificationStatus: "APPROVED" } },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 51,
      select: {
        productId: true, variantId: true,
        variant: { select: { id: true, productId: true, isActive: true, stock: true, reservedStock: true } },
        product: { select: { variants: {
          where: { isActive: true, stock: { gt: prisma.productVariant.fields.reservedStock } },
          orderBy: [{ price: "asc" }, { id: "asc" }], take: 1, select: { id: true },
        } } },
      },
    });
    if (rows.length > 50) return { success: false, error: "Add individually when your wishlist has more than 50 items." };
    const total = await prisma.wishlistItem.count({ where: { wishlistId } });
    const chosen = new Map<string, { variantId: string; productId: string }>();
    for (const row of rows) {
      const preferred = row.variant;
      const variantId = row.variantId
        ? (preferred?.isActive && preferred.productId === row.productId &&
            preferred.stock > preferred.reservedStock ? preferred.id : null)
        : row.product.variants[0]?.id;
      if (variantId && !chosen.has(row.productId)) chosen.set(row.productId, { productId: row.productId, variantId });
    }
    if (!chosen.size) return { success: false, error: "No saved variants are available right now." };

    const { cartId } = await getOrCreateCartSession();
    const result = await addCartSelections(cartId, [...chosen.values()]);
    if (!result.success) return result;
    revalidatePath("/cart");
    revalidatePath("/checkout");
    return { success: true, data: { addedCount: result.data.addedCount, skippedCount: Math.max(0, total - chosen.size) } };
  } catch (error) {
    console.error("Wishlist cart update failed", error);
    return { success: false, error: "Could not add saved pieces to the bag." };
  }
}
