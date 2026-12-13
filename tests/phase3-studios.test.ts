import assert from "node:assert/strict";
import test from "node:test";
import {
  BIRTHSTONES,
  calculateBangleSize,
  calculateGoldEstimate,
  calculateRingSize,
  JEWELLERY_TOOLS,
  MATERIAL_CARE_GUIDES,
} from "@/lib/tools/jewellery-tools";

test("Jewellery tools registry includes calculators and jewellery discovery tools", () => {
  assert.equal(new Set(JEWELLERY_TOOLS.map((tool) => tool.slug)).size, JEWELLERY_TOOLS.length);
  const slugs = JEWELLERY_TOOLS.map((t) => t.slug);
  for (const required of [
    "ring-size-calculator",
    "bangle-size-finder",
    "necklace-length-visualizer",
    "gold-price-calculator",
    "wedding-budget-planner",
    "birthstone-finder",
    "jewellery-care-assistant",
    "outfit-jewellery-matcher",
    "face-shape-jewellery-finder",
    "jewellery-style-quiz",
  ]) {
    assert.ok(slugs.includes(required), `Missing tool ${required}`);
  }
});

test("calculateRingSize converts circumference and inner diameter cleanly", () => {
  const byCirc = calculateRingSize({ mode: "circumference", mm: 54.4 });
  assert.equal(byCirc.indian, 14);
  assert.equal(byCirc.us, "7");

  const byDiam = calculateRingSize({ mode: "diameter", mm: 17.3 });
  assert.equal(byDiam.indian, 14);
});

test("calculateBangleSize converts diameter and hand circumference cleanly", () => {
  const byDiam = calculateBangleSize({ mode: "diameter_mm", value: 60.3 });
  assert.equal(byDiam.indian, "2-6");

  const byHand = calculateBangleSize({ mode: "hand_cm", value: 20.0 });
  assert.equal(byHand.indian, "2-8");
});

test("calculateGoldEstimate computes purity value, making charges, and 3% GST accurately", () => {
  const res = calculateGoldEstimate({
    weightGrams: 10,
    purity: "22K",
    ratePerGram24k: 12000,
    makingChargePercent: 10,
    gstPercent: 3,
  });
  // 10 * 12000 * (22/24) = 110000
  assert.equal(res.goldValue, 110000);
  // 10% making = 11000
  assert.equal(res.makingCharges, 11000);
  // subtotal = 121000, 3% GST = 3630
  assert.equal(res.gst, 3630);
  assert.equal(res.total, 124630);
});

test("Birthstones cover all 12 months and care assistant covers key jewellery materials", () => {
  assert.equal(BIRTHSTONES.length, 12);
  assert.ok(MATERIAL_CARE_GUIDES["316l"]);
  assert.ok(MATERIAL_CARE_GUIDES.kundan);
});
