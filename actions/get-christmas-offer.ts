"use server";

import prisma from "@/lib/prisma";
import { getActiveFestivalCouponCampaigns } from "@/lib/content/festival-banners";

export async function getChristmasOffer() {
  const now = new Date();
  const campaign = getActiveFestivalCouponCampaigns(now).find(({ festival }) => festival === "Christmas");
  if (!campaign) return null;

  const coupon = await prisma.coupon.findUnique({
    where: { code: campaign.coupon.code },
  });
  if (
    !coupon?.isActive || now < coupon.startDate || now > coupon.expiryDate ||
    (coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit)
  ) {
    return null;
  }

  return {
    code: coupon.code,
    discountType: coupon.discountType,
    amount: Number(coupon.discountValue),
    maximum: coupon.maximumDiscount === null ? null : Number(coupon.maximumDiscount),
    minimum: Number(coupon.minimumOrderValue),
    endsAt: coupon.expiryDate.toISOString(),
  };
}
