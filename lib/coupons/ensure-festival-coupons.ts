import prisma from "@/lib/prisma";
import {
  assertMarginSafeCoupon,
  getActiveFestivalCouponCampaigns,
  type FestivalCouponDef,
} from "@/lib/content/festival-banners";

async function upsertCoupon(
  coupon: FestivalCouponDef,
  startDate: Date,
  expiryDate: Date,
) {
  assertMarginSafeCoupon(coupon);
  await prisma.coupon.upsert({
    where: { code: coupon.code },
    create: {
      code: coupon.code,
      description: coupon.description,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      minimumOrderValue: coupon.minimumOrderValue,
      maximumDiscount: coupon.maximumDiscount,
      startDate,
      expiryDate,
      usageLimit: coupon.usageLimit,
      perUserLimit: coupon.perUserLimit,
      isActive: true,
    },
    update: {
      description: coupon.description,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      minimumOrderValue: coupon.minimumOrderValue,
      maximumDiscount: coupon.maximumDiscount,
      startDate,
      expiryDate,
      usageLimit: coupon.usageLimit,
      perUserLimit: coupon.perUserLimit,
      isActive: true,
    },
  });
}

/**
 * Upsert coupons whose redemption window is open.
 */
export async function ensureActiveFestivalCoupons(now: Date = new Date()) {
  const active = getActiveFestivalCouponCampaigns(now);
  if (active.length === 0) return { upserted: [] as string[] };

  const upserted: string[] = [];
  for (const campaign of active) {
    try {
      await upsertCoupon(
        campaign.coupon,
        new Date(campaign.couponStartsAt ?? campaign.visibleFrom),
        new Date(campaign.visibleUntil),
      );
      upserted.push(campaign.coupon.code);
    } catch (error) {
      console.error("ensureActiveFestivalCoupons", campaign.coupon.code, error);
    }
  }
  return { upserted };
}
