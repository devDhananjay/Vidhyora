import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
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
      () => prisma.loyaltyAccount.findUnique({ where: { userId }, select: { pointsBalance: true } }),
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

export async function debitCheckoutPoints(tx: Prisma.TransactionClient, userId: string, points: number) {
  const result = await tx.loyaltyAccount.updateMany({
    where: { userId, pointsBalance: { gte: points } },
    data: { pointsBalance: { decrement: points } },
  });
  if (result.count !== 1) throw new RewardBalanceChangedError();
}

export async function releaseCheckoutPoints(tx: Prisma.TransactionClient, userId: string, points: number) {
  await tx.loyaltyAccount.update({
    where: { userId },
    data: { pointsBalance: { increment: points } },
  });
}

export async function recordRedeemedPoints(
  tx: Prisma.TransactionClient,
  userId: string,
  orderId: string,
  orderNumber: string,
  reward: CheckoutReward,
) {
  const account = await tx.loyaltyAccount.findUniqueOrThrow({
    where: { userId }, select: { pointsBalance: true },
  });
  await tx.rewardTransaction.create({
    data: {
      userId, orderId, type: "REDEEM_CHECKOUT", points: -reward.pointsUsed,
      balanceAfter: account.pointsBalance,
      description: `Redeemed on order ${orderNumber}`,
    },
  });
}
