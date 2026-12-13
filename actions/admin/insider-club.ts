"use server";

import { revalidatePath } from "next/cache";
import { requireSuperAdmin } from "@/lib/auth-helpers";
import { INSIDER_TIERS, insiderTiersSchema, isInsiderCoupon } from "@/lib/loyalty/insider-club";
import prisma from "@/lib/prisma";

export async function saveInsiderClub(form: FormData) {
  const session = await requireSuperAdmin();
  const tiers = insiderTiersSchema.parse(Object.fromEntries(INSIDER_TIERS.map((tier) => [tier, {
    minimumPoints: Number(form.get(`${tier}-minimumPoints`)),
    benefits: String(form.get(`${tier}-benefits`) ?? "").trim(),
    earlyAccess: String(form.get(`${tier}-earlyAccess`) ?? "").trim(),
    offerCode: String(form.get(`${tier}-offerCode`) ?? "").trim().toUpperCase(),
  }])));
  const isEnabled = form.get("approved") === "on";
  const codes = Object.values(tiers).map((tier) => tier.offerCode).filter(isInsiderCoupon);

  await prisma.$transaction(async (tx) => {
    if (codes.length && await tx.coupon.count({ where: { code: { in: codes } } }) !== codes.length) {
      throw new Error("Create each configured Insider coupon in Coupons before saving.");
    }
    await tx.insiderClubConfig.upsert({
      where: { id: "default" }, create: { tiers, isEnabled }, update: { tiers, isEnabled },
    });
    await tx.auditLog.create({ data: {
      actorId: session.user.id, actorRole: session.user.role, action: "UPDATE_INSIDER_CLUB",
      entityType: "InsiderClubConfig", entityId: "default", metadata: { tiers, isEnabled },
    } });
  });
  revalidatePath("/admin/loyalty/insider");
  revalidatePath("/account/insider");
}
