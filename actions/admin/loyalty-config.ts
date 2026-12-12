"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { isPlatformAdmin } from "@/lib/roles";
import { getLoyaltyRules, type LoyaltyRuleSet } from "@/lib/loyalty/loyalty-engine";
import type { ActionResult } from "@/lib/utils";

const loyaltyConfigSchema = z.object({
  pointsPer100Inr: z.number().int().min(0).max(50),
  pointValueInr: z.number().min(0.1).max(10),
  silverThreshold: z.number().int().min(0),
  goldThreshold: z.number().int().min(100),
  platinumThreshold: z.number().int().min(500),
  eliteThreshold: z.number().int().min(1000),
  referralBonusReferrer: z.number().int().min(0).max(5000),
  referralBonusReferee: z.number().int().min(0).max(5000),
  birthdayBonusPoints: z.number().int().min(0).max(5000),
  pointsExpiryDays: z.number().int().min(30).max(1825),
  isEnabled: z.boolean(),
});

export async function getAdminLoyaltyRules(): Promise<LoyaltyRuleSet> {
  return getLoyaltyRules();
}

export async function updateAdminLoyaltyRules(
  rawInput: z.infer<typeof loyaltyConfigSchema>,
): Promise<ActionResult<LoyaltyRuleSet>> {
  const session = await auth();
  if (!session?.user?.id || !isPlatformAdmin(session.user.role)) {
    return { success: false, error: "Super Admin access required" };
  }

  const parsed = loyaltyConfigSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid loyalty rule configuration",
    };
  }

  const d = parsed.data;
  if (
    !(
      d.silverThreshold <= d.goldThreshold &&
      d.goldThreshold <= d.platinumThreshold &&
      d.platinumThreshold <= d.eliteThreshold
    )
  ) {
    return {
      success: false,
      error: "Tier thresholds must increase from Silver to Elite.",
    };
  }

  try {
    await prisma.loyaltyConfig.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        ...d,
      },
      update: d,
    });

    await prisma.auditLog.create({
      data: {
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "UPDATE_LOYALTY_CONFIG",
        entityType: "LoyaltyConfig",
        entityId: "default",
        metadata: d,
      },
    });

    revalidatePath("/admin/loyalty");
    revalidatePath("/account/rewards");
    return { success: true, data: d };
  } catch (error) {
    console.error("updateAdminLoyaltyRules error:", error);
    return { success: false, error: "Could not save loyalty rules" };
  }
}
