import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { releaseGiftCard, reserveGiftCard, type GiftCardCharge } from "@/lib/gifting/digital-gift-cards";
import { debitCheckoutPoints, releaseCheckoutPoints, type CheckoutReward } from "@/lib/loyalty/checkout-rewards";

export const CHECKOUT_HOLD_TTL_MS = 30 * 60 * 1000;

export type CheckoutHoldLine = {
  variantId: string;
  quantity: number;
};

export type CheckoutSnapshotLine = {
  cartItemId: string;
  productId: string;
  variantId: string;
  sellerId: string;
  quantity: number;
  price: number;
  customization?: { specSummary: string; extraPrice: number; customData: Prisma.JsonValue } | null;
  taxPercent: number;
  productName: string;
  sku: string;
  variantLabel: string | null;
  hsn: string | null;
  certificateNumber: string | null;
  giftPackaging: boolean;
  attributes: unknown;
};

export type CheckoutSnapshot = {
  cartId: string;
  guestTokenHash?: string | null;
  distanceKm?: number;
  discount: number;
  couponCode: string | null;
  couponId: string | null;
  hidePriceOnInvoice: boolean;
  giftMessage: string | null;
  occasionNote: string | null;
  commerce: {
    freeShippingThreshold: number;
    shippingFee: number;
    fastDeliveryFee: number;
  };
  expectedTotalPaise: number;
  reward?: CheckoutReward;
  giftCard?: GiftCardCharge;
  rewardRefundRequired?: boolean;
  items: CheckoutSnapshotLine[];
};

function parseLineArray(raw: unknown): CheckoutHoldLine[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row) => {
      if (!row || typeof row !== "object") return null;
      const variantId = (row as { variantId?: unknown }).variantId;
      const quantity = (row as { quantity?: unknown }).quantity;
      if (typeof variantId !== "string" || !variantId) return null;
      const qty = Number(quantity);
      if (!Number.isFinite(qty) || qty <= 0) return null;
      return { variantId, quantity: Math.floor(qty) };
    })
    .filter((row): row is CheckoutHoldLine => Boolean(row));
}

export function parseLines(raw: unknown): CheckoutHoldLine[] {
  if (Array.isArray(raw)) return parseLineArray(raw);
  if (raw && typeof raw === "object" && "lines" in raw) {
    return parseLineArray((raw as { lines?: unknown }).lines);
  }
  return [];
}

export function parseHoldSnapshot(raw: unknown): CheckoutSnapshot | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const candidate = (raw as { snapshot?: unknown }).snapshot;
  if (!candidate || typeof candidate !== "object") return null;
  const snap = candidate as Partial<CheckoutSnapshot>;
  if (!snap.cartId || !Array.isArray(snap.items) || snap.items.length === 0) {
    return null;
  }
  return snap as CheckoutSnapshot;
}

async function applyReservedDelta(
  tx: Prisma.TransactionClient,
  lines: CheckoutHoldLine[],
  direction: "increment" | "decrement",
) {
  for (const line of lines) {
    if (direction === "increment") {
      const affected = await tx.$executeRaw`
        UPDATE "ProductVariant"
        SET "reservedStock" = "reservedStock" + ${line.quantity}
        WHERE "id" = ${line.variantId}
          AND "isActive" = true
          AND EXISTS (
            SELECT 1 FROM "Product" product
            JOIN "SellerProfile" seller ON seller."sellerId" = product."sellerId"
            WHERE product."id" = "ProductVariant"."productId"
              AND product."status" = 'ACTIVE' AND product."approvalStatus" = 'APPROVED'
              AND seller."verificationStatus" = 'APPROVED'
          )
          AND ("stock" - "reservedStock") >= ${line.quantity}
      `;
      if (affected !== 1) {
        throw new Error(
          "Insufficient stock to start payment. Please refresh cart.",
        );
      }
    } else {
      await tx.$executeRaw`
        UPDATE "ProductVariant"
        SET "reservedStock" = GREATEST(0, "reservedStock" - ${line.quantity})
        WHERE "id" = ${line.variantId}
      `;
    }
  }
}

async function releaseCheckoutHoldById(holdId: string) {
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.checkoutStockHold.updateMany({
      where: { id: holdId, releasedAt: null },
      data: { releasedAt: new Date() },
    });
    if (claimed.count !== 1) return;

    const hold = await tx.checkoutStockHold.findUnique({
      where: { id: holdId },
      select: { lines: true, userId: true, razorpayOrderId: true },
    });
    if (!hold) return;

    const lines = parseLines(hold.lines);
    await applyReservedDelta(tx, lines, "decrement");
    const snapshot = parseHoldSnapshot(hold.lines);
    const reward = snapshot?.reward;
    if (reward) await releaseCheckoutPoints(tx, hold.userId, reward.pointsUsed, hold.razorpayOrderId);
    if (snapshot?.giftCard) await releaseGiftCard(tx, hold.razorpayOrderId);
  });
}

/**
 * Release holds:
 * - userId set -> all active holds for that user (new checkout supersedes)
 * - onlyExpired -> globally expired holds (cron / housekeeping)
 */
export async function releaseStaleCheckoutHolds(options?: {
  userId?: string;
  onlyExpired?: boolean;
}) {
  const now = new Date();
  const holds = await prisma.checkoutStockHold.findMany({
    where: options?.onlyExpired
      ? {
          releasedAt: null,
          expiresAt: { lte: now },
          ...(options.userId ? { userId: options.userId } : {}),
        }
      : options?.userId
        ? { userId: options.userId, releasedAt: null }
        : { releasedAt: null, expiresAt: { lte: now } },
    select: { id: true },
  });

  for (const hold of holds) {
    await releaseCheckoutHoldById(hold.id);
  }

  return holds.length;
}

export async function getCheckoutHoldOwner(razorpayOrderId: string) {
  const hold = await prisma.checkoutStockHold.findUnique({
    where: { razorpayOrderId },
    select: {
      id: true,
      userId: true,
      releasedAt: true,
      lines: true,
    },
  });
  if (!hold) return null;
  return {
    id: hold.id,
    userId: hold.userId,
    releasedAt: hold.releasedAt,
    snapshot: parseHoldSnapshot(hold.lines),
  };
}

export async function releaseCheckoutHoldByRazorpayOrderId(
  razorpayOrderId: string,
) {
  const hold = await prisma.checkoutStockHold.findUnique({
    where: { razorpayOrderId },
    select: { id: true, releasedAt: true },
  });
  if (!hold || hold.releasedAt) return false;
  await releaseCheckoutHoldById(hold.id);
  return true;
}

/**
 * Reserve stock for a Razorpay payment window. Releases expired holds for the user first.
 */
export async function createCheckoutStockHold(input: {
  userId: string;
  razorpayOrderId: string;
  lines: CheckoutHoldLine[];
  snapshot?: CheckoutSnapshot;
  ttlMs?: number;
}) {
  const lines = input.lines.filter((line) => line.quantity > 0);
  if (lines.length === 0) {
    throw new Error("Nothing to reserve for checkout");
  }

  await releaseStaleCheckoutHolds({ userId: input.userId });

  const expiresAt = new Date(
    Date.now() + (input.ttlMs ?? CHECKOUT_HOLD_TTL_MS),
  );

  const storedLines = input.snapshot
    ? ({ lines, snapshot: input.snapshot } as unknown as Prisma.InputJsonValue)
    : (lines as unknown as Prisma.InputJsonValue);

  await prisma.$transaction(async (tx) => {
    await applyReservedDelta(tx, lines, "increment");
    if (input.snapshot?.reward) await debitCheckoutPoints(tx, input.userId, input.snapshot.reward.pointsUsed, input.razorpayOrderId);
    if (input.snapshot?.giftCard) await reserveGiftCard(tx, input.userId, input.razorpayOrderId, input.snapshot.giftCard);
    await tx.checkoutStockHold.create({
      data: {
        razorpayOrderId: input.razorpayOrderId,
        userId: input.userId,
        lines: storedLines,
        expiresAt,
      },
    });
  });
}

/**
 * Convert an active hold into a sale: free the reservation (caller then deducts stock).
 * Returns the stored checkout snapshot (even if the hold already expired/released).
 */
export async function consumeCheckoutStockHold(
  tx: Prisma.TransactionClient,
  razorpayOrderId: string,
): Promise<{ consumed: boolean; snapshot: CheckoutSnapshot | null }> {
  const hold = await tx.checkoutStockHold.findUnique({
    where: { razorpayOrderId },
  });
  if (!hold) return { consumed: false, snapshot: null };

  const snapshot = parseHoldSnapshot(hold.lines);

  if (hold.releasedAt) {
    return { consumed: false, snapshot };
  }

  const claimed = await tx.checkoutStockHold.updateMany({
    where: { id: hold.id, releasedAt: null },
    data: { releasedAt: new Date() },
  });

  if (claimed.count === 1) {
    const lines = parseLines(hold.lines);
    await applyReservedDelta(tx, lines, "decrement");
    return { consumed: true, snapshot };
  }

  return { consumed: false, snapshot };
}
