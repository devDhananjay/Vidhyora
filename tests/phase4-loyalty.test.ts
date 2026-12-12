import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateEarnedPoints,
  calculateRedeemDiscountInr,
  DEFAULT_LOYALTY_RULES,
  resolveLoyaltyTier,
} from "@/lib/loyalty/loyalty-engine";

test("resolveLoyaltyTier promotes cleanly across Silver, Gold, Platinum, Elite", () => {
  assert.equal(resolveLoyaltyTier(0, DEFAULT_LOYALTY_RULES), "SILVER");
  assert.equal(resolveLoyaltyTier(999, DEFAULT_LOYALTY_RULES), "SILVER");
  assert.equal(resolveLoyaltyTier(1000, DEFAULT_LOYALTY_RULES), "GOLD");
  assert.equal(resolveLoyaltyTier(5000, DEFAULT_LOYALTY_RULES), "PLATINUM");
  assert.equal(resolveLoyaltyTier(15000, DEFAULT_LOYALTY_RULES), "ELITE");
});

test("calculateEarnedPoints respects rule rate and disabled state", () => {
  assert.equal(calculateEarnedPoints(2400, DEFAULT_LOYALTY_RULES), 120);
  assert.equal(
    calculateEarnedPoints(2400, { ...DEFAULT_LOYALTY_RULES, isEnabled: false }),
    0,
  );
  assert.equal(calculateEarnedPoints(-500, DEFAULT_LOYALTY_RULES), 0);
});

test("calculateRedeemDiscountInr enforces balance and 25% order cap", () => {
  const res = calculateRedeemDiscountInr({
    pointsToRedeem: 500,
    availablePoints: 1000,
    orderSubtotalInr: 1000,
    rules: DEFAULT_LOYALTY_RULES,
  });
  // Max redeemable on ₹1000 order is 25% -> 250 points / ₹250
  assert.equal(res.pointsUsed, 250);
  assert.equal(res.discountInr, 250);
});
