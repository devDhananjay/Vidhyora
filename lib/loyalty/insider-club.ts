import { z } from "zod";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";

export const INSIDER_TIERS = ["SILVER", "GOLD", "PLATINUM"] as const;

const tierSchema = z.object({
  minimumPoints: z.number().int().min(0).max(100_000_000),
  benefits: z.string().max(1000),
  earlyAccess: z.string().max(1000),
  offerCode: z.string().regex(/^(?:INSIDER-[A-Z0-9-]{1,36})?$/),
});
export const insiderTiersSchema = z.object({ SILVER: tierSchema, GOLD: tierSchema, PLATINUM: tierSchema })
  .refine((tiers) => tiers.SILVER.minimumPoints < tiers.GOLD.minimumPoints && tiers.GOLD.minimumPoints < tiers.PLATINUM.minimumPoints,
    "Eligibility thresholds must increase from Silver to Platinum.")
  .refine((tiers) => {
    const codes = Object.values(tiers).map((tier) => tier.offerCode).filter(Boolean);
    return new Set(codes).size === codes.length;
  }, "Each tier must have a distinct exclusive offer code.");

export type InsiderTiers = z.infer<typeof insiderTiersSchema>;

export const DEFAULT_INSIDER_TIERS: InsiderTiers = {
  SILVER: { minimumPoints: 0, benefits: "", earlyAccess: "", offerCode: "" },
  GOLD: { minimumPoints: 1000, benefits: "", earlyAccess: "", offerCode: "" },
  PLATINUM: { minimumPoints: 5000, benefits: "", earlyAccess: "", offerCode: "" },
};

export function isInsiderCoupon(code: string) {
  return code.startsWith("INSIDER-");
}

export async function getInsiderClubConfig() {
  return safeSchemaQuery(async () => {
    const config = await prisma.insiderClubConfig.findUnique({ where: { id: "default" } });
    const tiers = insiderTiersSchema.safeParse(config?.tiers);
    return { tiers: tiers.data ?? DEFAULT_INSIDER_TIERS, isEnabled: Boolean(config?.isEnabled && tiers.success) };
  }, { tiers: DEFAULT_INSIDER_TIERS, isEnabled: false });
}

export function findInsiderTier(tiers: InsiderTiers, points: number) {
  return [...INSIDER_TIERS].reverse().find((tier) => points >= tiers[tier].minimumPoints) ?? null;
}

export async function syncInsiderMembership(userId: string, options?: { join?: boolean; leave?: boolean }) {
  const config = await getInsiderClubConfig();
  if (!config.isEnabled) return null;

  return prisma.$transaction(async (tx) => {
    const active = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "User" WHERE id = ${userId} AND "isActive" = true FOR UPDATE
    `;
    if (!active.length) return null;
    const account = await tx.loyaltyAccount.findUnique({
      where: { userId }, select: { lifetimePoints: true },
    });
    const latest = await tx.insiderMembershipEvent.findFirst({
      where: { userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    if (!latest?.isMember && !options?.join) return null;
    const isMember = !options?.leave;
    const tier = isMember ? findInsiderTier(config.tiers, account?.lifetimePoints ?? 0) : null;
    if (!latest || latest.tier !== tier || latest.isMember !== isMember) {
      await tx.insiderMembershipEvent.create({ data: { userId, tier, isMember, createdAt: new Date() } });
    }
    return tier;
  });
}

export async function canUseInsiderCoupon(userId: string, code: string) {
  const config = await getInsiderClubConfig();
  if (!config.isEnabled) return false;
  const tier = await syncInsiderMembership(userId);
  return Boolean(tier && config.tiers[tier].offerCode === code);
}
