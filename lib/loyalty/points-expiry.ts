import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

type PointEvent = {
  id: string;
  points: number;
  expiresAt: Date | null;
  type: string;
  orderId: string | null;
  checkoutRef: string | null;
  sourceCreditId: string | null;
};

type Lot = { creditId: string; remaining: number; expiresAt: Date | null };

function consume(lots: Lot[], points: number, sourceCreditId?: string | null) {
  const spent: Lot[] = [];
  const eligible = lots
    .filter((lot) => lot.remaining > 0 && (!sourceCreditId || lot.creditId === sourceCreditId))
    .sort((a, b) => (a.expiresAt?.getTime() ?? Infinity) - (b.expiresAt?.getTime() ?? Infinity));
  for (const lot of eligible) {
    if (points <= 0) break;
    const taken = Math.min(points, lot.remaining);
    lot.remaining -= taken;
    points -= taken;
    spent.push({ ...lot, remaining: taken });
  }
  return spent;
}

export function availablePointLots(events: PointEvent[], pointsBalance: number) {
  const lots: Lot[] = [];
  const reservations = new Map<string, Lot[]>();
  const orders = new Map<string, Lot[]>();
  const restore = (spent: Lot[] | undefined, amount: number) => {
    for (const lot of spent ?? []) {
      if (amount <= 0) break;
      const remaining = Math.min(lot.remaining, amount);
      lots.push({ ...lot, remaining });
      amount -= remaining;
    }
    return amount;
  };

  for (const event of events) {
    const { id, points, expiresAt, type, orderId, checkoutRef, sourceCreditId } = event;
    if (type === "HOLD_CHECKOUT" && checkoutRef) {
      reservations.set(checkoutRef, consume(lots, -points));
    } else if (type === "RELEASE_CHECKOUT" && checkoutRef) {
      const spent = reservations.get(checkoutRef);
      const restored = restore(spent, points);
      if (restored > 0) lots.push({ creditId: id, remaining: restored, expiresAt: null });
      reservations.delete(checkoutRef);
    } else if (type === "REDEEM_CHECKOUT" && orderId) {
      const reserved = checkoutRef ? reservations.get(checkoutRef) : undefined;
      orders.set(orderId, reserved ?? consume(lots, -points));
      if (checkoutRef) reservations.delete(checkoutRef);
    } else if (type === "RESTORE_REDEMPTION" && orderId) {
      const untracked = restore(orders.get(orderId), points);
      if (untracked > 0) lots.push({ creditId: id, remaining: untracked, expiresAt });
      orders.delete(orderId);
    } else if (points > 0) {
      lots.push({ creditId: id, remaining: points, expiresAt });
    } else if (points < 0) {
      const consumed = consume(lots, -points, sourceCreditId);
      if (sourceCreditId && type !== "EXPIRE_POINTS") {
        consume(lots, -points - consumed.reduce((sum, lot) => sum + lot.remaining, 0));
      }
    }
  }

  const tracked = lots.reduce((sum, lot) => sum + lot.remaining, 0);
  // Older checkout holds changed the balance without recording a ledger event.
  consume(lots, Math.max(0, tracked - pointsBalance));
  return lots;
}

export async function lockAndExpirePoints(tx: Prisma.TransactionClient, userId: string, now = new Date()) {
  await tx.$queryRaw`SELECT id FROM "LoyaltyAccount" WHERE "userId" = ${userId} FOR UPDATE`;
  const account = await tx.loyaltyAccount.findUnique({ where: { userId } });
  if (!account?.pointsBalance) return account;

  // Let pre-upgrade holds settle before attributing their unrecorded debits.
  const legacy = await tx.$queryRaw<Array<{ exists: boolean }>>`
    SELECT EXISTS (
      SELECT 1 FROM "CheckoutStockHold" hold
      WHERE hold."userId" = ${userId} AND hold."releasedAt" IS NULL
        AND hold.lines #> '{snapshot,reward}' IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM "RewardTransaction" event WHERE event."userId" = ${userId}
            AND event."checkoutRef" = hold."razorpayOrderId" AND event.type = 'HOLD_CHECKOUT'
        )
    ) AS "exists"
  `;
  if (legacy[0]?.exists) return account;

  const events = await tx.rewardTransaction.findMany({
    where: { userId },
    orderBy: [{ pointSequence: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }, { id: "asc" }],
    select: { id: true, points: true, expiresAt: true, type: true, orderId: true, checkoutRef: true, sourceCreditId: true },
  });
  const expired = new Map<string, number>();
  for (const lot of availablePointLots(events, account.pointsBalance)) {
    if (lot.remaining > 0 && lot.expiresAt && lot.expiresAt <= now) {
      expired.set(lot.creditId, (expired.get(lot.creditId) ?? 0) + lot.remaining);
    }
  }
  if (!expired.size) return account;

  let balanceAfter = account.pointsBalance;
  for (const [sourceCreditId, points] of expired) {
    balanceAfter -= points;
    await tx.rewardTransaction.create({
      data: { userId, points: -points, balanceAfter, sourceCreditId, type: "EXPIRE_POINTS", description: "Unused reward points expired" },
    });
  }
  return tx.loyaltyAccount.update({ where: { userId }, data: { pointsBalance: balanceAfter } });
}

export async function expireDuePoints() {
  const now = new Date();
  let cursor: string | undefined;
  let pointsExpired = 0;

  for (;;) {
    const batch: Array<{ userId: string }> = await prisma.$queryRaw`
      SELECT DISTINCT event."userId" FROM "RewardTransaction" event
      JOIN "LoyaltyAccount" account ON account."userId" = event."userId"
      WHERE event.points > 0 AND event."expiresAt" <= ${now} AND account."pointsBalance" > 0
        AND event."userId" > ${cursor ?? ""}
      ORDER BY event."userId" LIMIT 100
    `;
    if (batch.length === 0) return pointsExpired;
    for (const { userId } of batch) {
      pointsExpired += await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "LoyaltyAccount" WHERE "userId" = ${userId} FOR UPDATE`;
        const before = await tx.loyaltyAccount.findUnique({ where: { userId }, select: { pointsBalance: true } });
        const account = await lockAndExpirePoints(tx, userId, now);
        return Math.max(0, (before?.pointsBalance ?? 0) - (account?.pointsBalance ?? 0));
      });
    }
    cursor = batch.at(-1)?.userId;
  }
}
