import test from "node:test";
import assert from "node:assert/strict";
import { makeMerchantItems, merchantItemXml } from "@/lib/merchant/feed";
import { safeAnalyticsPath } from "@/lib/analytics/storefront";
import { describeQuizStyle, faceShapeGuide, styleQuizSchema } from "@/lib/tools/style-quiz";

const product = {
  id: "p123", name: "Petal & Leaf", slug: "petal-leaf", description: "A ring <with a setting>.",
  brand: "Vidyora", thumbnail: "/uploads/products/main.jpg", category: { name: "Rings" },
  images: [{ url: "/uploads/products/variant.jpg", variantId: "v1", kind: "IMAGE" }],
  attributes: { metal: "Stainless Steel" },
  variants: [
    { id: "v1", sku: "S#16", price: 349, compareAtPrice: 499, stock: 2, reservedStock: 2, attributes: { size: "16", gtin: "4006381333931" } },
    { id: "v2", sku: "S#18", price: 399, stock: 2, reservedStock: 0, attributes: { size: "18", gtin: "4006381333930" } },
  ],
};

test("Merchant XML uses SKU-specific price, images, status and catalogue identifiers", () => {
  const { items, issues } = makeMerchantItems(product, "https://vidyora.co.in");
  assert.equal(issues.length, 0);
  assert.equal(items.length, 2);
  assert.deepEqual(items.map((item) => item.availability), ["out_of_stock", "in_stock"]);
  assert.match(items[0].link, /\?variant=S%2316$/);
  assert.match(items[0].image, /variant\.jpg$/);
  assert.match(items[1].image, /main\.jpg$/);
  assert.equal(items[0].group, "p123");
  assert.equal(items[0].gtin, "4006381333931");
  assert.equal(items[1].gtin, undefined);
  const xml = merchantItemXml(items[0]);
  assert.match(xml, /<g:sale_price>349\.00 INR<\/g:sale_price>/);
  assert.match(xml, /<g:price>499\.00 INR<\/g:price>/);
  assert.match(xml, /Petal &amp; Leaf/);
  assert.match(xml, /&lt;with a setting&gt;/);
  assert.doesNotMatch(xml, /identifier_exists/);
});

test("Merchant feed reports incomplete or ambiguous product data without inventing variants", () => {
  const duplicateSize = { ...product, variants: product.variants.map((v) => ({ ...v, attributes: { size: "16" } })) };
  assert.equal(makeMerchantItems(duplicateSize, "https://vidyora.co.in").items.length, 0);
  assert.match(makeMerchantItems(duplicateSize, "https://vidyora.co.in").issues[0].reason, /distinct/);
  const noImages = { ...product, thumbnail: null, images: [] };
  assert.equal(makeMerchantItems(noImages, "https://vidyora.co.in").issues.length, 2);
});

test("Analytics receives public paths only and never a URL that contains a query", () => {
  assert.equal(safeAnalyticsPath("/products/petal-leaf"), "/products/petal-leaf");
  assert.equal(safeAnalyticsPath("/search"), "/search");
  for (const path of ["/search?q=name", "/admin/products", "/account", "/orders/id", "/order-confirmed", "/w/token"]) {
    assert.equal(safeAnalyticsPath(path), undefined);
  }
});

test("Manual jewellery discovery validates all seven style answers and has six face shapes", () => {
  const answers = styleQuizSchema.parse({
    style: "Classic", occasion: "Office", colour: "Any", material: "Stainless Steel", budget: "1000",
    jewelleryType: "rings", usage: "Most days",
  });
  assert.match(describeQuizStyle(answers).name, /Classic style for office/);
  assert.equal(styleQuizSchema.safeParse({ ...answers, budget: "99999999" }).success, false);
  assert.equal(new Set(faceShapeGuide.map((shape) => shape.name)).size, 6);
});

test("Magazine hides drafts and scheduled articles until their publication time", async () => {
  const { isPublicBlogPost, magazineFilter, articlePublishedAt } = await import("@/lib/content/blog-publication");
  const legacy = {
    slug: "care", title: "Caring for rings", excerpt: "A practical guide", date: "13 December 2026",
    category: "Care", readMinutes: 3, image: "/image.jpg", paragraphs: ["Store rings individually."],
  };
  const release = "2026-12-13T18:00:00+05:30";
  const scheduled = { ...legacy, slug: "future", status: "scheduled" as const, publishAt: release };
  const draft = { ...legacy, slug: "draft", status: "draft" as const };
  const now = Date.parse("2026-12-13T12:30:00Z");
  assert.equal(isPublicBlogPost(draft, now), false);
  assert.equal(isPublicBlogPost(scheduled, now - 1), false);
  assert.equal(isPublicBlogPost(scheduled, now), true);
  assert.equal(isPublicBlogPost({ ...scheduled, publishAt: undefined }, now), false);
  assert.equal(isPublicBlogPost(legacy, now), true);
  assert.equal(articlePublishedAt(scheduled), "2026-12-13T12:30:00.000Z");
  assert.deepEqual(magazineFilter([legacy], "practical rings", "Care"), [legacy]);
  assert.deepEqual(magazineFilter([legacy], "rings", "Wedding"), []);
});
