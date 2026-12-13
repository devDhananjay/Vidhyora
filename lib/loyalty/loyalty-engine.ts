import { lockAndExpirePoints } from "@/lib/loyalty/points-expiry";
import { randomBytes } from "crypto";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { emitInAppNotification } from "@/lib/notifications/in-app";

export type LoyaltyTier = "SILVER" | "GOLD" | "PLATINUM" | "ELITE";

export type LoyaltyRuleSet = {
  pointsPer100Inr: number;
  pointValueInr: number;
  silverThreshold: number;
  goldThreshold: number;
  platinumThreshold: number;
  eliteThreshold: number;
  referralBonusReferrer: number;
  referralBonusReferee: number;
  birthdayBonusPoints: number;
  pointsExpiryDays: number;
  isEnabled: boolean;
};

export const DEFAULT_LOYALTY_RULES: LoyaltyRuleSet = {
  pointsPer100Inr: 5,
  pointValueInr: 1,
  silverThreshold: 0,
  goldThreshold: 1000,
  platinumThreshold: 5000,
  eliteThreshold: 15000,
  referralBonusReferrer: 200,
  referralBonusReferee: 100,
  birthdayBonusPoints: 150,
  pointsExpiryDays: 365,
  isEnabled: true,
};

export function resolveLoyaltyTier(
  lifetimePoints: number,
  rules: LoyaltyRuleSet = DEFAULT_LOYALTY_RULES,
): LoyaltyTier {
  if (lifetimePoints >= rules.eliteThreshold) return "ELITE";
  if (lifetimePoints >= rules.platinumThreshold) return "PLATINUM";
  if (lifetimePoints >= rules.goldThreshold) return "GOLD";
  return "SILVER";
}

export function calculateEarnedPoints(
  orderTotalInr: number,
  rules: LoyaltyRuleSet = DEFAULT_LOYALTY_RULES,
): number {
  if (!rules.isEnabled || orderTotalInr <= 0 || rules.pointsPer100Inr <= 0) {
    return 0;
  }
  return Math.max(0, Math.floor((orderTotalInr / 100) * rules.pointsPer100Inr));
}

export function calculateRedeemDiscountInr(input: {
  pointsToRedeem: number;
  availablePoints: number;
  orderSubtotalInr: number;
  rules?: LoyaltyRuleSet;
}): { pointsUsed: number; discountInr: number } {
  const rules = input.rules ?? DEFAULT_LOYALTY_RULES;
  if (!rules.isEnabled || input.pointsToRedeem <= 0 || input.availablePoints <= 0) {
    return { pointsUsed: 0, discountInr: 0 };
  }
  const maxByOrder = Math.floor((input.orderSubtotalInr * 0.25) / Math.max(rules.pointValueInr, 0.01));
  const pointsUsed = Math.max(
    0,
    Math.min(
      Math.floor(input.pointsToRedeem),
      input.availablePoints,
      maxByOrder,
    ),
  );
  const discountInr = Math.round(pointsUsed * rules.pointValueInr * 100) / 100;
  return { pointsUsed, discountInr };
}

export async function getLoyaltyRules(): Promise<LoyaltyRuleSet> {
  return safeSchemaQuery(async () => {
    const row = await prisma.loyaltyConfig.findUnique({
      where: { id: "default" },
    });
    if (!row) return DEFAULT_LOYALTY_RULES;
    return {
      pointsPer100Inr: row.pointsPer100Inr,
      pointValueInr: Number(row.pointValueInr),
      silverThreshold: row.silverThreshold,
      goldThreshold: row.goldThreshold,
      platinumThreshold: row.platinumThreshold,
      eliteThreshold: row.eliteThreshold,
      referralBonusReferrer: row.referralBonusReferrer,
      referralBonusReferee: row.referralBonusReferee,
      birthdayBonusPoints: row.birthdayBonusPoints,
      pointsExpiryDays: row.pointsExpiryDays,
      isEnabled: row.isEnabled,
    };
  }, DEFAULT_LOYALTY_RULES);
}

export async function ensureLoyaltyAccount(userId: string) {
  return safeSchemaQuery(async () => {
    const code = `VID-${randomBytes(5).toString("hex").toUpperCase()}`;
    return prisma.loyaltyAccount.upsert({
      where: { userId },
      update: {},
      create: {
        userId,
        referralCode: code,
        tier: "SILVER",
        pointsBalance: 0,
        lifetimePoints: 0,
      },
    });
  }, null);
}

/**
 * Auditable idempotent reward credit on paid/confirmed order.
 */
export async function creditPurchaseRewards(input: {
  userId: string;
  orderId: string;
  orderNumber: string;
  orderTotalInr: number;
}): Promise<number> {
  return safeSchemaQuery(async () => {
    const rules = await getLoyaltyRules();
    if (!rules.isEnabled) return 0;

    const points = calculateEarnedPoints(input.orderTotalInr, rules);

    await ensureLoyaltyAccount(input.userId);
    const expiresAt = new Date(
      Date.now() + rules.pointsExpiryDays * 24 * 60 * 60 * 1000,
    );

    const credited = points > 0 ? await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "LoyaltyAccount" WHERE "userId" = ${input.userId} FOR UPDATE`;
      const alreadyCredited = await tx.rewardTransaction.findFirst({
        where: { orderId: input.orderId, type: "EARN_PURCHASE" }, select: { id: true },
      });
      if (alreadyCredited) return 0;
      const order = await tx.order.findUnique({
        where: { id: input.orderId }, select: { userId: true, orderStatus: true, paymentStatus: true },
      });
      if (order?.userId !== input.userId || order.paymentStatus !== "PAID" ||
          ["CANCELLED", "REFUNDED", "RETURNED"].includes(order.orderStatus)) return 0;


      const account = await tx.loyaltyAccount.findUnique({
        where: { userId: input.userId },
      });
      if (!account) return 0;

      const nextBalance = account.pointsBalance + points;
      const nextLifetime = account.lifetimePoints + points;
      const nextTier = resolveLoyaltyTier(nextLifetime, rules);

      await tx.loyaltyAccount.update({
        where: { userId: input.userId },
        data: {
          pointsBalance: nextBalance,
          lifetimePoints: nextLifetime,
          tier: nextTier,
        },
      });

      await tx.rewardTransaction.create({
        data: {
          userId: input.userId,
          type: "EARN_PURCHASE",
          points,
          balanceAfter: nextBalance,
          orderId: input.orderId,
          description: `Earned on order ${input.orderNumber}`,
          expiresAt,
        },
      });

      return points;
    }) : 0;

    if (credited > 0) {
      await emitInAppNotification({
        userId: input.userId,
        type: "REWARD_EARNED",
        title: `You earned ${credited} Vidyora Points`,
        body: `Order ${input.orderNumber} credited ${credited} reward points to your Vidyora Rewards account.`,
        href: "/account/rewards",
      });
    }

    // Also credit pending referral if this was referee's first order
    await creditReferralOnEligibleOrder(input.userId, input.orderId, rules);

    return credited;
  }, 0);
}

/**
 * Auditable idempotent reward reversal when an order is cancelled or fully refunded.
 */
export async function reverseOrderRewards(input: {
  userId: string;
  orderId: string;
  orderNumber: string;
}): Promise<number> {
  return safeSchemaQuery(async () => {
    const rules = await getLoyaltyRules();
    const reversed = await prisma.$transaction(async (tx) => {
      const account = await lockAndExpirePoints(tx, input.userId);
      if (!account) return 0;

      const events = await tx.rewardTransaction.findMany({
        where: { userId: input.userId, orderId: input.orderId, type: {
          in: ["EARN_PURCHASE", "REVERSAL_CANCEL_RETURN", "REDEEM_CHECKOUT", "RESTORE_REDEMPTION"],
        } },
      });
      const redeemed = events.find((event) => event.type === "REDEEM_CHECKOUT");
      const existingEarn = events.find((event) => event.type === "EARN_PURCHASE");
      const restore = redeemed && !events.some((event) => event.type === "RESTORE_REDEMPTION")
        ? -redeemed.points : 0;
      const reverse = existingEarn && !events.some((event) => event.type === "REVERSAL_CANCEL_RETURN")
        ? existingEarn.points : 0;
      if (!restore && !reverse) return 0;

      if (restore) {
        const restored = await tx.loyaltyAccount.update({
          where: { userId: input.userId }, data: { pointsBalance: { increment: restore } },
        });
        await tx.rewardTransaction.create({ data: {
          userId: input.userId, orderId: input.orderId, type: "RESTORE_REDEMPTION",
          points: restore, balanceAfter: restored.pointsBalance, description: `Restored points for order ${input.orderNumber}`,
        } });
      }
      const current = restore ? await lockAndExpirePoints(tx, input.userId) : account;
      if (!current || !reverse || !existingEarn) return 0;

      const expired = await tx.rewardTransaction.aggregate({
        where: { userId: input.userId, type: "EXPIRE_POINTS", sourceCreditId: existingEarn.id }, _sum: { points: true },
      });
      const deduction = Math.min(current.pointsBalance, Math.max(0, reverse + (expired._sum.points ?? 0)));
      const balanceAfter = current.pointsBalance - deduction;
      const lifetimePoints = Math.max(0, current.lifetimePoints - reverse);
      await tx.loyaltyAccount.update({
        where: { userId: input.userId },
        data: { pointsBalance: balanceAfter, lifetimePoints, tier: resolveLoyaltyTier(lifetimePoints, rules) },
      });
      await tx.rewardTransaction.create({ data: {
        userId: input.userId, orderId: input.orderId, type: "REVERSAL_CANCEL_RETURN",
        points: -deduction, balanceAfter, sourceCreditId: existingEarn.id,
        description: `Reversed earned points for order ${input.orderNumber}`,
      } });
      return deduction;
    });
    await reverseReferralRewards(input.userId, input.orderId, rules);
    return reversed;
  }, 0);
}

async function lockReferralOrder(tx: import("@prisma/client").Prisma.TransactionClient, orderId: string, referralId: string) {
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "Referral" WHERE id = ${referralId} FOR UPDATE`;
}

async function reverseReferralRewards(refereeId: string, orderId: string, rules: LoyaltyRuleSet) {
  const referral = await prisma.referral.findUnique({ where: { refereeId } });
  if (!referral || referral.orderId !== orderId || referral.status !== "CREDITED") return;
  await prisma.$transaction(async (tx) => {
    await lockReferralOrder(tx, orderId, referral.id);
    const updated = await tx.referral.updateMany({
      where: { id: referral.id, orderId, status: "CREDITED" }, data: { status: "REVERSED" },
    });
    if (!updated.count) return;
    const credits = await tx.rewardTransaction.findMany({
      orderBy: { userId: "asc" },
      where: { referralId: referral.id, orderId, type: { in: ["REFERRAL_BONUS", "REFERRAL_WELCOME"] } },
      select: { id: true, points: true, userId: true },
    });
    for (const credit of credits) {
      const points = credit.points;
      if (points <= 0) continue;
      const account = await lockAndExpirePoints(tx, credit.userId);
      if (!account) continue;
      const expired = await tx.rewardTransaction.aggregate({
        where: { userId: credit.userId, type: "EXPIRE_POINTS", sourceCreditId: credit.id }, _sum: { points: true },
      });
      const deducted = Math.min(account.pointsBalance, Math.max(0, points + (expired._sum.points ?? 0)));
      const balance = account.pointsBalance - deducted;
      const lifetime = Math.max(0, account.lifetimePoints - points);
      await tx.loyaltyAccount.update({ where: { userId: credit.userId }, data: {
        pointsBalance: balance, lifetimePoints: lifetime, tier: resolveLoyaltyTier(lifetime, rules),
      } });
      await tx.rewardTransaction.create({ data: {
        userId: credit.userId, orderId, referralId: referral.id, type: "REFERRAL_REVERSAL", sourceCreditId: credit.id,
        points: -deducted, balanceAfter: balance, description: "Referral reward reversed following cancellation or full return",
      } });
    }
  });
}

async function creditReferralOnEligibleOrder(
  refereeUserId: string,
  orderId: string,
  rules: LoyaltyRuleSet,
) {
  const referral = await prisma.referral.findUnique({
    where: { refereeId: refereeUserId },
  });
  if (!referral || referral.status !== "PENDING" || referral.referrerId === refereeUserId ||
      (!rules.referralBonusReferrer && !rules.referralBonusReferee)) return;
  await ensureLoyaltyAccount(refereeUserId);
  await ensureLoyaltyAccount(referral.referrerId);

  const expiresAt = new Date(Date.now() + rules.pointsExpiryDays * 86_400_000);

  await prisma.$transaction(async (tx) => {
    await lockReferralOrder(tx, orderId, referral.id);
    const firstPaid = await tx.order.findFirst({
      where: {
        userId: refereeUserId, paymentStatus: "PAID",
        orderStatus: { notIn: ["CANCELLED", "REFUNDED", "RETURNED"] },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, createdAt: true },
    });
    if (firstPaid?.id !== orderId || firstPaid.createdAt < referral.createdAt) return;
    const active = await tx.user.count({ where: { id: { in: [refereeUserId, referral.referrerId] }, isActive: true } });
    if (active !== 2) return;
    for (const userId of [referral.referrerId, refereeUserId].sort()) {
      await tx.$queryRaw`SELECT id FROM "LoyaltyAccount" WHERE "userId" = ${userId} FOR UPDATE`;
    }
    const currentReferral = await tx.referral.findUnique({ where: { id: referral.id }, select: { status: true } });
    if (currentReferral?.status !== "PENDING") return;
    const referrerAcc = await tx.loyaltyAccount.findUnique({
      where: { userId: referral.referrerId },
    });
    const refereeAcc = await tx.loyaltyAccount.findUnique({
      where: { userId: refereeUserId },
    });
    if (!referrerAcc || !refereeAcc) return;

    const nextReferrerBal = referrerAcc.pointsBalance + rules.referralBonusReferrer;
    const nextReferrerLife = referrerAcc.lifetimePoints + rules.referralBonusReferrer;

    await tx.loyaltyAccount.update({
      where: { userId: referral.referrerId },
      data: {
        pointsBalance: nextReferrerBal,
        lifetimePoints: nextReferrerLife,
        tier: resolveLoyaltyTier(nextReferrerLife, rules),
      },
    });
    await tx.rewardTransaction.create({
      data: {
        userId: referral.referrerId,
        type: "REFERRAL_BONUS",
        points: rules.referralBonusReferrer,
        balanceAfter: nextReferrerBal,
        orderId,
        referralId: referral.id,
        expiresAt,
        description: "Referral bonus for inviting a friend",
      },
    });

    const nextRefereeBal = refereeAcc.pointsBalance + rules.referralBonusReferee;
    const nextRefereeLife = refereeAcc.lifetimePoints + rules.referralBonusReferee;

    await tx.loyaltyAccount.update({
      where: { userId: refereeUserId },
      data: {
        pointsBalance: nextRefereeBal,
        lifetimePoints: nextRefereeLife,
        tier: resolveLoyaltyTier(nextRefereeLife, rules),
      },
    });
    await tx.rewardTransaction.create({
      data: {
        userId: refereeUserId,
        type: "REFERRAL_WELCOME",
        points: rules.referralBonusReferee,
        balanceAfter: nextRefereeBal,
        orderId,
        referralId: referral.id,
        expiresAt,
        description: "Referral first-order welcome bonus",
      },
    });

    await tx.referral.update({
      where: { id: referral.id },
      data: {
        status: "CREDITED",
        orderId,
        rewardCreditedAt: new Date(),
      },
    });
  });
}
