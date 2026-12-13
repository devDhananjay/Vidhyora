import assert from "node:assert/strict";
import test from "node:test";
import { comboInputSchema, comboTypeOf, previewCombo } from "@/lib/cart/combo";
import { parseAppointmentTime, safeMeetingLink } from "@/lib/consultation/appointments";
import { parseMetadataTsv, withMetadataUpdates } from "@/lib/seo/bulk-metadata";
import { outfitSchema, suggestOutfitFinish } from "@/lib/tools/outfit-matcher";

test("combo quote rounds in paise and rejects duplicate products", () => {
  assert.deepEqual(previewCombo([199.99, 399.99], 10), {
    subtotalPaise: 59998, discountPaise: 6000, totalPaise: 53998,
  });
  assert.equal(previewCombo([199.99], 10).discountPaise, 0);
  assert.equal(comboTypeOf({ slug: "studs" }), "earrings");
  assert.equal(comboTypeOf({ slug: "statement", parent: { slug: "necklaces" } }), "necklaces");
  assert.equal(comboTypeOf({ slug: "gift-card" }), null);
  assert.equal(comboInputSchema.safeParse({
    items: [{ productId: "same", variantId: "size-1" }, { productId: "same", variantId: "size-2" }],
    giftPackaging: true, quotedDiscountPercent: 10, quotedSubtotalPaise: 10000,
  }).success, false);
});

test("SEO TSV distinguishes unchanged values and explicit clearing and rejects duplicate slugs", () => {
  const [row, next] = parseMetadataTsv("slug\ttitle\tdescription\nfirst\tEdited title\t\nsecond\t[clear]\tNext description");
  assert.deepEqual(withMetadataUpdates({ metaTitle: "Old", metaDescription: "Keep" }, row), {
    metaTitle: "Edited title", metaDescription: "Keep",
  });
  assert.equal(next.metaTitle, null);
  assert.throws(() => parseMetadataTsv("slug\ttitle\tdescription\nfirst\tA\tB\nfirst\tC\tD"), /row 3/);
});

test("consultation time inputs are strict IST and meeting links match permitted providers", () => {
  assert.equal(parseAppointmentTime("2026-12-15T10:30")?.toISOString(), "2026-12-15T05:00:00.000Z");
  assert.equal(parseAppointmentTime("2026-02-31T10:30"), null);
  assert.equal(parseAppointmentTime("2026-12-15T10:09"), null);
  assert.equal(safeMeetingLink("https://meet.google.com/abc-defg-hij"), "https://meet.google.com/abc-defg-hij");
  assert.equal(safeMeetingLink("https://in.zoom.us/j/123456789?pwd=booking"), "https://in.zoom.us/j/123456789?pwd=booking");
  assert.equal(safeMeetingLink("https://meet.google.com.example.invalid/abc-defg-hij"), null);
  assert.equal(safeMeetingLink("https://user@zoom.us/j/123456789"), null);
});

test("outfit styling respects an explicit finish and picks a tone for automatic matches", () => {
  const answers = outfitSchema.parse({
    colour: "Navy", outfit: "Saree", occasion: "Daily", finish: "Auto", budget: "500", style: "Minimal",
  });
  assert.equal(suggestOutfitFinish(answers), "Silver tone");
  assert.equal(suggestOutfitFinish({ ...answers, finish: "Gold tone" }), "Gold tone");
});

test("comparison accepts repeated query parameters safely and reads recorded attributes only", async () => {
  const { comparisonIds, comparisonAttribute } = await import("@/lib/products/compare-specifications");
  assert.deepEqual(comparisonIds(["a,a,b,c,d,e", "ignored"]), ["a", "b", "c", "d"]);
  assert.equal(comparisonAttribute({ "Stone Type": "Cubic zirconia" }, "stonetype"), "Cubic zirconia");
  assert.equal(comparisonAttribute({ stone: {} }, "stone"), undefined);
});
