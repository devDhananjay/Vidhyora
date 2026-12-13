import assert from "node:assert/strict";
import test from "node:test";
import { parseCampaignTime, scheduledCouponExpiry } from "../lib/content/campaign-window";

test("campaign admin times use IST and reject invalid dates", () => {
  assert.equal(parseCampaignTime("2026-12-13T10:30")?.toISOString(), "2026-12-13T05:00:00.000Z");
  assert.equal(parseCampaignTime("2026-02-31T10:30"), null);
});

test("linked coupons require a live active schedule and expire at its end", () => {
  const startsAt = new Date("2026-12-13T05:00Z");
  const endsAt = new Date("2026-12-13T06:00Z");
  const window = { couponCode: "festive", startsAt, endsAt, isActive: true };
  assert.equal(scheduledCouponExpiry([window], "FESTIVE", new Date("2026-12-13T04:59Z")), null);
  assert.equal(scheduledCouponExpiry([window], "FESTIVE", startsAt), endsAt);
  assert.equal(scheduledCouponExpiry([window], "FESTIVE", endsAt), null);
  assert.equal(scheduledCouponExpiry([{ ...window, isActive: false }], "FESTIVE", startsAt), null);
  assert.equal(scheduledCouponExpiry([window], "OTHER", startsAt), undefined);
});
