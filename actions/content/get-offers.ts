"use server";

import { giftVoucherPrefix } from "@/lib/coupons/gift-vouchers";
import prisma from "@/lib/prisma";
import { scheduledCouponExpiry } from "@/lib/content/campaign-window";
import { getCouponCampaignWindows } from "@/lib/content/scheduled-campaigns";

export async function getPublicOffers() {
  const now = new Date();

  const offers = await prisma.coupon.findMany({
    where: {
      isActive: true,
      NOT: [{ code: { startsWith: giftVoucherPrefix } }, { code: { startsWith: "INSIDER-" } }],
      startDate: { lte: now },
      expiryDate: { gte: now },
    },
    orderBy: { expiryDate: "asc" },
    select: {
      id: true,
      code: true,
      description: true,
      discountType: true,
      discountValue: true,
      minimumOrderValue: true,
      maximumDiscount: true,
      expiryDate: true,
      perUserLimit: true,
    },
  });
  const windows = await getCouponCampaignWindows(offers.map((offer) => offer.code));
  return offers.flatMap((offer) => {
    const expiry = scheduledCouponExpiry(windows, offer.code, now);
    if (expiry === null) return [];
    return [{ ...offer, expiryDate: expiry && expiry < offer.expiryDate ? expiry : offer.expiryDate }];
  });
}
