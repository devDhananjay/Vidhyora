import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

export const CHECKOUT_HOLD_TTL_MS = 30 * 60 * 1000;

export type CheckoutHoldLine = {
  variantId: string;
  quantity: number;
};

function parseLines(raw: unknown): CheckoutHoldLine[] {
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

async function applyReservedDelta(
  tx: Prisma.TransactionClient,
  lines: CheckoutHoldLine[],
  direction: "increment" | "decrement",
) {
  for (const line of lines) {
    await tx.productVariant.update({
      where: { id: line.variantId },
      data: {
        reservedStock:
          direction === "increment"
            ? { increment: line.quantity }
            : { decrement: line.quantity },
      },
    });
  }
}

async function releaseCheckoutHoldById(holdId: string) {
  await prisma.$transaction(async (tx) => {
    const hold = await tx.checkoutStockHold.findUnique({
      where: { id: holdId },
    });
    if (!hold || hold.releasedAt) return;

    const lines = parseLines(hold.lines);
    await applyReservedDelta(tx, lines, "decrement");
    await tx.checkoutStockHold.update({
      where: { id: hold.id },
      data: { releasedAt: new Date() },
    });
  });
}

/**
 * Release holds:
 * - userId set → all active holds for that user (new checkout supersedes)
 * - onlyExpired → globally expired holds (cron / housekeeping)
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
  });

  for (const hold of holds) {
    await releaseCheckoutHoldById(hold.id);
  }

  return holds.length;
}

export async function releaseCheckoutHoldByRazorpayOrderId(
  razorpayOrderId: string,
) {
  const hold = await prisma.checkoutStockHold.findUnique({
    where: { razorpayOrderId },
  });
  if (!hold || hold.releasedAt) return false;
  await releaseCheckoutHoldById(hold.id);
  return true;
}

/**
 * Reserve stock for a Razorpay payment window. Releases prior holds for the user first.
 */
export async function createCheckoutStockHold(input: {
  userId: string;
  razorpayOrderId: string;
  lines: CheckoutHoldLine[];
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

  await prisma.$transaction(async (tx) => {
    for (const line of lines) {
      const variant = await tx.productVariant.findUnique({
        where: { id: line.variantId },
        select: { stock: true, reservedStock: true },
      });
      if (!variant) {
        throw new Error("A product variant is no longer available");
      }
      const available = variant.stock - variant.reservedStock;
      if (available < line.quantity) {
        throw new Error(
          "Insufficient stock to start payment. Please refresh cart.",
        );
      }
    }

    await applyReservedDelta(tx, lines, "increment");
    await tx.checkoutStockHold.create({
      data: {
        razorpayOrderId: input.razorpayOrderId,
        userId: input.userId,
        lines,
        expiresAt,
      },
    });
  });
}

/**
 * Convert an active hold into a sale: free the reservation (caller then deducts stock).
 * Returns true if a hold was consumed.
 */
export async function consumeCheckoutStockHold(
  tx: Prisma.TransactionClient,
  razorpayOrderId: string,
): Promise<boolean> {
  const hold = await tx.checkoutStockHold.findUnique({
    where: { razorpayOrderId },
  });
  if (!hold || hold.releasedAt) return false;

  const lines = parseLines(hold.lines);
  await applyReservedDelta(tx, lines, "decrement");
  await tx.checkoutStockHold.update({
    where: { id: hold.id },
    data: { releasedAt: new Date() },
  });
  return true;
}
