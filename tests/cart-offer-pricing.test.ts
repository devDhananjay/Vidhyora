import assert from "node:assert/strict";
import test from "node:test";
import { cartLineSubtotal, cartUnitPrices, pricedCartLines } from "../lib/cart/line-pricing";
import { cartTotals, stockError } from "../lib/orders/place-order";
import { parseHoldSnapshot } from "../lib/orders/checkout-stock-hold";
import { formatCurrency } from "../lib/utils";

const first = {
  id: "a",
  lineKey: "bundle:first",
  bundleSize: 2,
  bundlePercent: 12.5,
  quantity: 1,
  variant: { price: 101.01 },
};

const second = { ...first, id: "b", variant: { price: 200.02 } };
const regular = { id: "c", quantity: 1, variant: { price: 101.01 } };
const engraved = {
  ...regular,
  id: "d",
  lineKey: "personal:one",
  quantity: 2,
  customization: { extraPrice: 12.50 },
};

test("a complete set receives exactly the quoted discount in paise", () => {
  const prices = cartUnitPrices([second, first, regular]);
  assert.equal(prices.get("a"), 8838);
  assert.equal(prices.get("b"), 17502);
  assert.equal(prices.get("c"), 10101);
  assert.equal(cartLineSubtotal([second, first]), 263.40);
  assert.match(formatCurrency(263.40), /263\.4/);
});

test("removing, saving or changing the quantity of one piece removes the set discount", () => {
  assert.equal(cartLineSubtotal([first]), 101.01);
  assert.equal(cartLineSubtotal([first, { ...second, savedForLater: true }]), 101.01);
  assert.equal(cartLineSubtotal([first, { ...second, quantity: 2 }]), 501.05);
  assert.equal(cartLineSubtotal([first, { ...second, lineKey: "bundle:other" }]), 301.03);
});

test("crafting fees and set discounts flow into checkout once", () => {
  const lines = [first, second, regular, engraved].map((item) => ({
    ...item,
    giftPackaging: false,
    product: { tax: 3 },
  }));
  const priced = pricedCartLines(lines);
  assert.equal(cartLineSubtotal(lines), 591.43);
  assert.equal(cartTotals(priced).subtotal.toFixed(2), "591.43");
  assert.equal(parseHoldSnapshot({
    snapshot: { cartId: "cart", items: [{ price: priced[3].variant.price, customization: { specSummary: "engraved" } }] },
  })?.items[0].price, 113.51);
});

test("checkout considers the same variant's combined stock across distinct lines", () => {
  const item = {
    id: "a",
    productId: "p",
    variantId: "v",
    quantity: 2,
    giftPackaging: false,
    product: { name: "Ring", sellerId: "s", tax: 3, hsn: null, certificateNumber: null, attributes: {} },
    variant: { price: 100, sku: "sku", stock: 4, reservedStock: 1, attributes: {} },
  };
  assert.equal(stockError([item]), null);
  assert.match(stockError([item, { ...item, id: "b" }]) ?? "", /only 3 available/);
});
