import assert from "node:assert/strict";
import test from "node:test";
import { festivalNames, seasonalSchema } from "@/lib/catalog/seasonal";
import { giftVoucherPrefix, isGiftVoucher } from "@/lib/coupons/gift-vouchers";
import { computeCouponDiscount } from "@/lib/coupons/coupon-utils";
import { Prisma } from "@prisma/client";

test("seasonal collections require real assortment identifiers, distinct slugs and local image paths", () => {
  const input = {
    slug: "diwali", title: "Diwali gifts", description: "Jewellery to wear and gift during Diwali celebrations.",
    productSlugs: ["petal-earrings", "silver-necklace"], banner: "/uploads/homepage/diwali.webp",
  };
  assert.equal(Object.keys(festivalNames).length, 13);
  assert.equal(seasonalSchema.safeParse(input).success, true);
  assert.equal(seasonalSchema.safeParse({ ...input, productSlugs: ["same", "same"] }).success, false);
  assert.equal(seasonalSchema.safeParse({ ...input, slug: "__proto__" }).success, false);
  assert.equal(seasonalSchema.safeParse({ ...input, banner: "/images/../private.jpg" }).success, false);
});

test("private gift vouchers have a separate namespace and cover their face value in one qualified purchase", () => {
  assert.equal(isGiftVoucher(` ${giftVoucherPrefix.toLowerCase()}a1 `), true);
  assert.equal(isGiftVoucher("WELCOME50"), false);
  const voucher = {
    discountType: "FIXED" as const, discountValue: new Prisma.Decimal(500),
    maximumDiscount: null, minimumOrderValue: new Prisma.Decimal(501),
  };
  assert.equal(computeCouponDiscount(voucher, 500), 0);
  assert.equal(computeCouponDiscount(voucher, 501), 500);
  assert.equal(computeCouponDiscount(voucher, 1200), 500);
});
