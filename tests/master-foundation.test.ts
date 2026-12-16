import { buildProductWhere } from "@/lib/products/product-query";
import { jewelleryCardMeta } from "@/lib/products/product-card-data";
import { fineTypeWhere, hasVerifiedFineType } from "@/lib/products/jewellery-qa";
import assert from "node:assert/strict";
import test from "node:test";
import { listingHref, listingSeo, normalizeListingQuery } from "@/lib/seo/listing-url";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { buildProductSeoMeta } from "@/lib/seo/product-meta";
import { buildSitemapIndexXml, buildSitemapXml } from "@/lib/seo/sitemap-xml";
import { homepageHeroSlideSchema } from "@/lib/validations/homepage";
import { DEFAULT_HOMEPAGE_CONFIG } from "@/lib/content/homepage-defaults";

test("clean listing pages get individual canonicals while facet URLs are noindex", () => {
  assert.equal(listingSeo("/products", { page: "2", utm_source: "instagram" }).path, "/products?page=2");
  assert.equal(listingSeo("/products", { page: "2", utm_source: "instagram" }).robots, undefined);
  assert.deepEqual(listingSeo("/products", { metal: "Stainless Steel", page: "2" }), {
    page: 2, path: "/products", robots: { index: false, follow: true },
  });
  assert.equal(listingSeo("/products", { page: ["2", "3"] }).robots?.index, false);
  assert.equal(listingSeo("/products", { page: "-2" }).page, 1);
  assert.equal(listingSeo("/products", { page: "1" }).path, "/products");
  assert.equal(normalizeListingQuery({ metal: ["Steel", "Silver"] }).metal, "Steel");
  assert.equal(listingHref("/products", 3, { sort: "price-low", page: "2" }), "/products?sort=price-low&page=3");
});

test("catalogue metadata preserves manual overrides and avoids assumed material claims", () => {
  const generated = buildProductSeoMeta({ name: "Petal Earrings", categoryName: "Earrings" });
  assert.equal(generated.title, "Petal Earrings");
  assert.doesNotMatch(generated.description, /waterproof|hypoallergenic|316L|stainless/i);
  const override = "Editor's approved product title";
  assert.equal(buildProductSeoMeta({ name: "Petal Earrings", metaTitle: override }).title, override);
});

test("JSON-LD preserves text without literal HTML markup in the script body", () => {
  const content = { name: "A pendant <3", description: "Crystals & steel" };
  const serialized = serializeJsonLd(content);
  assert.doesNotMatch(serialized, /</);
  assert.deepEqual(JSON.parse(serialized), content);
});

test("sitemap XML escapes URLs and dates only entries with supported timestamps", () => {
  const img = "https://vidyora.co.in/a.png?v=1&width=640";
  const xml = buildSitemapXml([
    { url: "https://vidyora.co.in/", images: [img] },
    { url: "https://vidyora.co.in/products/ring", lastModified: new Date("2026-12-13T08:00:00Z") },
  ]);
  assert.match(xml, /a\.png\?v=1&amp;width=640/);
  assert.equal(xml.match(/<lastmod>/g)?.length, 1);
  assert.match(xml, /<lastmod>2026-12-13<\/lastmod>/);
  assert.match(buildSitemapIndexXml(["https://vidyora.co.in/sitemap-products-1.xml"]), /<sitemapindex/);
});

test("hero schema preserves old slides and accepts an independent mobile poster", () => {
  const slide = DEFAULT_HOMEPAGE_CONFIG.hero.slides[0];
  assert.equal(homepageHeroSlideSchema.safeParse(slide).success, true);
  assert.equal(homepageHeroSlideSchema.parse({ ...slide, posterMobile: "/mobile-poster.webp" }).posterMobile, "/mobile-poster.webp");
});

test("fine jewellery facets require admin review and plating survives display normalization", () => {
  assert.equal(jewelleryCardMeta({ metal: "Rose Gold Plated" }).metal, "Rose Gold Plated");
  assert.equal(jewelleryCardMeta({ materialColour: "Gold" }).metal, undefined);
  assert.equal(jewelleryCardMeta({ materialColour: "Gold" }).label, "Gold colour");
  assert.equal(hasVerifiedFineType({ checked: { certificate: true } }, "diamond"), false);
  assert.equal(hasVerifiedFineType({ checked: { verified_diamond: true } }, "diamond"), true);
  assert.deepEqual(buildProductWhere({ category: "gold" }).AND, [fineTypeWhere("gold")]);
  assert.deepEqual(buildProductWhere({ type: "diamond" }).AND, [{ OR: [fineTypeWhere("diamond")] }]);
});

test("the payment script deduplicates concurrent loads and can retry a failed download", async (t) => {
  const { loadRazorpayScript } = await import("@/lib/payments/razorpay-checkout");
  const scripts: Array<{ onload?: (() => void) | null; onerror?: (() => void) | null; remove: () => void }> = [];
  const windowMock: { Razorpay?: new () => object } = {};
  const remove = t.mock.fn();
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const documentMock = {
    createElement: () => ({ remove }),
    body: { appendChild: (script: (typeof scripts)[number]) => scripts.push(script) },
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: windowMock });
  Object.defineProperty(globalThis, "document", { configurable: true, value: documentMock });

  try {
    const first = loadRazorpayScript();
    assert.equal(loadRazorpayScript(), first);
    assert.equal(scripts.length, 1);
    scripts[0].onerror?.();
    await assert.rejects(first, /Failed to load Razorpay/);
    assert.equal(remove.mock.callCount(), 1);

    const retry = loadRazorpayScript();
    assert.equal(scripts.length, 2);
    windowMock.Razorpay = class {};
    scripts[1].onload?.();
    await retry;
    await loadRazorpayScript();
    assert.equal(scripts.length, 2);
  } finally {
    if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (oldDocument) Object.defineProperty(globalThis, "document", oldDocument);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
