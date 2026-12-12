import assert from "node:assert/strict";
import test from "node:test";
import { parseNaturalLanguageQuery } from "@/lib/search/nl-parser";
import { splitHighlightSegments } from "@/lib/search/recent-searches";
import { buildProductWhere } from "@/lib/products/product-query";
import { COLLECTION_MAP } from "@/lib/catalog/collections";

test("parseNaturalLanguageQuery handles English, Hinglish, and budget queries", () => {
  const q1 = parseNaturalLanguageQuery("Gold finish earrings under 500");
  assert.equal(q1.maxPrice, 500);
  assert.equal(q1.item, "earrings");
  assert.ok(q1.tokens.includes("gold"));

  const q2 = parseNaturalLanguageQuery("Haldi function jhumka 1000 ke andar");
  assert.equal(q2.maxPrice, 1000);
  assert.equal(q2.item, "earrings");
  assert.equal(q2.occasion, "festive");

  const q3 = parseNaturalLanguageQuery("Daily wear anti-tarnish rings");
  assert.equal(q3.item, "rings");
  assert.equal(q3.occasion, "daily");
  assert.equal(q3.metal, "Stainless Steel");

  const q4 = parseNaturalLanguageQuery("Wedding jewellery between 1k and 3k");
  assert.equal(q4.minPrice, 1000);
  assert.equal(q4.maxPrice, 3000);
  assert.equal(q4.occasion, "wedding");
});

test("splitHighlightSegments splits query tokens without HTML injection", () => {
  const segments = splitHighlightSegments(
    "Anti-Tarnish Gold Finish Jhumka Earrings",
    "gold earrings",
  );
  assert.deepEqual(
    segments.filter((s) => s.match).map((s) => s.text.toLowerCase()),
    ["gold", "earrings"],
  );
  const fullText = segments.map((s) => s.text).join("");
  assert.equal(fullText, "Anti-Tarnish Gold Finish Jhumka Earrings");
});

test("COLLECTION_MAP provides valid SEO landing collections", () => {
  for (const slug of [
    "under-299",
    "under-499",
    "under-999",
    "office-wear",
    "college-wear",
    "haldi",
    "mehendi",
    "minimal",
  ]) {
    const def = COLLECTION_MAP[slug];
    assert.ok(def, `Missing collection definition for ${slug}`);
    assert.ok(def.title.length > 0);
    assert.ok(def.metaTitle.length > 0);
    assert.ok(def.description.length > 20);
  }
});

test("buildProductWhere enforces APPROVED seller & applies NL maxPrice + inStock filters", () => {
  const where = buildProductWhere({
    q: "Office wear rings under 799",
    inStock: "true",
  });

  assert.equal(where.status, "ACTIVE");
  assert.equal(where.approvalStatus, "APPROVED");
  assert.deepEqual(where.seller, { verificationStatus: "APPROVED" });
  const serialized = JSON.stringify(where);
  assert.ok(serialized.includes("799"));
  assert.ok(serialized.includes("stock"));
});
