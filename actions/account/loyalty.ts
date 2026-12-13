"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { lockAndExpirePoints } from "@/lib/loyalty/points-expiry";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import {
  DEFAULT_LOYALTY_RULES,
  ensureLoyaltyAccount,
  getLoyaltyRules,
  type LoyaltyRuleSet,
} from "@/lib/loyalty/loyalty-engine";
import type { ActionResult } from "@/lib/utils";

export type LoyaltyOverviewData = {
  account: {
    referralCode: string;
    tier: string;
    pointsBalance: number;
    lifetimePoints: number;
    birthdayMonth: number | null;
    anniversaryDate: string | null;
  };
  rules: LoyaltyRuleSet;
  transactions: Array<{
    id: string;
    type: string;
    points: number;
    balanceAfter: number;
    description: string;
    createdAt: string;
    expiresAt: string | null;
  }>;
  referralsCount: number;
  hasClaimedReferral: boolean;
};

export async function getMyLoyaltyOverview(): Promise<LoyaltyOverviewData | null> {
  const session = await auth();
  if (!session?.user?.id) return null;

  const rules = await getLoyaltyRules().catch(() => DEFAULT_LOYALTY_RULES);
  const existing = await ensureLoyaltyAccount(session.user.id);
  const account = existing && await safeSchemaQuery(
    () => prisma.$transaction((tx) => lockAndExpirePoints(tx, session.user.id)), existing,
  );

  if (!account) {
    return {
      account: {
        referralCode: "VID-REWARD",
        tier: "SILVER",
        pointsBalance: 0,
        lifetimePoints: 0,
        birthdayMonth: null,
        anniversaryDate: null,
      },
      rules,
      transactions: [],
      referralsCount: 0,
      hasClaimedReferral: false,
    };
  }

  const [transactions, referralsCount, received] = await Promise.all([
    safeSchemaQuery(
      () =>
        prisma.rewardTransaction.findMany({
          where: { userId: session.user.id, type: { notIn: ["HOLD_CHECKOUT", "RELEASE_CHECKOUT"] } },
          orderBy: { createdAt: "desc" },
          take: 40,
        }),
      [],
    ),
    safeSchemaQuery(
      () =>
        prisma.referral.count({
          where: { referrerId: session.user.id, status: "CREDITED" },
        }),
      0,
    ),
    safeSchemaQuery(
      () =>
        prisma.referral.findUnique({
          where: { refereeId: session.user.id },
          select: { id: true },
        }),
      null,
    ),
  ]);

  return {
    account: {
      referralCode: account.referralCode,
      tier: account.tier,
      pointsBalance: account.pointsBalance,
      lifetimePoints: account.lifetimePoints,
      birthdayMonth: account.birthdayMonth,
      anniversaryDate: account.anniversaryDate
        ? account.anniversaryDate.toISOString().slice(0, 10)
        : null,
    },
    rules,
    transactions: transactions.map((t) => ({
      id: t.id,
      type: t.type,
      points: t.points,
      balanceAfter: t.balanceAfter,
      description: t.description,
      createdAt: t.createdAt.toISOString(),
      expiresAt: t.expiresAt ? t.expiresAt.toISOString() : null,
    })),
    referralsCount,
    hasClaimedReferral: Boolean(received),
  };
}

export async function claimReferralCode(
  code: string,
): Promise<ActionResult<{ claimed: boolean }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Please sign in" };
  }

  const normalized = code.trim().toUpperCase();
  if (!/^VID-[A-Z0-9]{4,12}$/.test(normalized)) {
    return { success: false, error: "Enter a valid referral code (e.g. VID-A1B2C3)" };
  }

  try {
    await ensureLoyaltyAccount(session.user.id);

    const existingOrderCount = await prisma.order.count({
      where: { userId: session.user.id },
    });
    if (existingOrderCount > 0) {
      return {
        success: false,
        error: "Referral codes can only be applied before placing your first order.",
      };
    }

    const alreadyClaimed = await prisma.referral.findUnique({
      where: { refereeId: session.user.id },
    });
    if (alreadyClaimed) {
      return {
        success: false,
        error: "You have already applied a referral code.",
      };
    }

    const referrerAccount = await prisma.loyaltyAccount.findUnique({
      where: { referralCode: normalized },
      select: { userId: true },
    });
    if (!referrerAccount) {
      return { success: false, error: "Referral code not found" };
    }
    if (referrerAccount.userId === session.user.id) {
      return { success: false, error: "You cannot apply your own referral code" };
    }

    await prisma.referral.create({
      data: {
        referrerId: referrerAccount.userId,
        refereeId: session.user.id,
        codeUsed: normalized,
        status: "PENDING",
      },
    });

    revalidatePath("/account/rewards");
    return { success: true, data: { claimed: true } };
  } catch (error) {
    console.error("claimReferralCode error:", error);
    return { success: false, error: "Could not apply referral code right now" };
  }
}

const datesSchema = z.object({
  birthdayMonth: z.number().int().min(1).max(12).nullable(),
  anniversaryDate: z.string().nullable(),
});

export async function updateCelebrationDates(
  rawInput: z.infer<typeof datesSchema>,
): Promise<ActionResult<{ updated: boolean }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }

  const parsed = datesSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { success: false, error: "Invalid celebration dates" };
  }

  try {
    await ensureLoyaltyAccount(session.user.id);
    await prisma.loyaltyAccount.update({
      where: { userId: session.user.id },
      data: {
        birthdayMonth: parsed.data.birthdayMonth,
        anniversaryDate: parsed.data.anniversaryDate
          ? new Date(parsed.data.anniversaryDate)
          : null,
      },
    });
    revalidatePath("/account/rewards");
    return { success: true, data: { updated: true } };
  } catch (error) {
    console.error("updateCelebrationDates error:", error);
    return { success: false, error: "Could not update dates" };
  }
}
