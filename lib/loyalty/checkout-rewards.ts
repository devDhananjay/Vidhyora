import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { lockAndExpirePoints } from "@/lib/loyalty/points-expiry";
import { calculateRedeemDiscountInr, getLoyaltyRules } from "@/lib/loyalty/loyalty-engine";

export type CheckoutReward = { pointsUsed: number; discountInr: number };

export class RewardBalanceChangedError extends Error {
  constructor() {
    super("Your reward points balance changed. Refresh checkout and try again.");
    this.name = "RewardBalanceChangedError";
  }
}

export async function getCheckoutReward(
  userId: string,
  subtotal: number,
  requestedPoints = Number.MAX_SAFE_INTEGER,
): Promise<CheckoutReward | null> {
  const [account, rules] = await Promise.all([
    safeSchemaQuery(
      () => prisma.$transaction((tx) => lockAndExpirePoints(tx, userId)),
      null,
    ),
    getLoyaltyRules(),
  ]);
  const reward = calculateRedeemDiscountInr({
    pointsToRedeem: requestedPoints,
    availablePoints: account?.pointsBalance ?? 0,
    orderSubtotalInr: subtotal,
    rules,
  });
  return reward.pointsUsed > 0 && reward.discountInr > 0 ? reward : null;
}

export async function debitCheckoutPoints(tx: Prisma.TransactionClient, userId: string, points: number, checkoutRef?: string) {
  const current = await lockAndExpirePoints(tx, userId);
  if (!current || current.pointsBalance < points) throw new RewardBalanceChangedError();
  const account = await tx.loyaltyAccount.update({
    where: { userId }, data: { pointsBalance: { decrement: points } },
  });
  if (checkoutRef) {
    await tx.rewardTransaction.create({ data: {
      userId, type: "HOLD_CHECKOUT", checkoutRef, points: -points, balanceAfter: account.pointsBalance,
      description: "Points reserved for checkout",
    } });
  }
}

export async function releaseCheckoutPoints(tx: Prisma.TransactionClient, userId: string, points: number, checkoutRef: string) {
  const account = await tx.loyaltyAccount.update({
    where: { userId }, data: { pointsBalance: { increment: points } },
  });
  const recorded = await tx.rewardTransaction.findFirst({
    where: { userId, checkoutRef, type: "HOLD_CHECKOUT" }, select: { id: true },
  });
  if (recorded) {
    await tx.rewardTransaction.create({ data: {
      userId, type: "RELEASE_CHECKOUT", checkoutRef, points, balanceAfter: account.pointsBalance,
      description: "Points released after checkout expired",
    } });
  }
  await lockAndExpirePoints(tx, userId);
}

export async function recordRedeemedPoints(
  tx: Prisma.TransactionClient,
  userId: string,
  orderId: string,
  orderNumber: string,
  reward: CheckoutReward,
  checkoutRef?: string,
) {
  const account = await tx.loyaltyAccount.findUniqueOrThrow({
    where: { userId }, select: { pointsBalance: true },
  });
  await tx.rewardTransaction.create({
    data: {
      userId, orderId, checkoutRef, type: "REDEEM_CHECKOUT", points: -reward.pointsUsed,
      balanceAfter: account.pointsBalance,
      description: `Redeemed on order ${orderNumber}`,
    },
  });
}
