import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { razorpayService } from "../lib/payments/razorpay-service";
import { verifyRazorpayWebhookSignature } from "../lib/payments/razorpay";
import { authorizeCronRequest } from "../lib/security/cron-auth";
import {
  calculateOrderTotals,
  canCancelOrder,
  canPayCodOrderOnline,
  canRequestReturn,
  getNextFulfillmentStep,
} from "../lib/orders/order-utils";
import {
  parseHoldSnapshot,
  parseLines,
} from "../lib/orders/checkout-stock-hold";
import { computeCouponDiscount } from "../lib/coupons/coupon-utils";
import { matchesMagicBytes } from "../lib/storage/index";
import { buildProductWhere } from "../lib/products/product-query";
import { resolveGstPercent, taxAmountFromGross } from "../lib/tax/jewellery-gst";
import { Prisma } from "@prisma/client";

test("Razorpay payment signature verification uses constant-time HMAC comparison", () => {
  const prevSecret = process.env.RAZORPAY_KEY_SECRET;
  process.env.RAZORPAY_KEY_SECRET = "test_secret_12345";
  try {
    const orderId = "order_Test123";
    const paymentId = "pay_Test456";
    const sig = createHmac("sha256", "test_secret_12345")
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    assert.equal(
      razorpayService.verifyPaymentSignature({
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: sig,
      }),
      true,
    );
    assert.equal(
      razorpayService.verifyPaymentSignature({
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: sig.slice(0, -1) + (sig.endsWith("0") ? "1" : "0"),
      }),
      false,
    );
    assert.equal(
      razorpayService.verifyPaymentSignature({
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: "",
      }),
      false,
    );
  } finally {
    process.env.RAZORPAY_KEY_SECRET = prevSecret;
  }
});

test("Razorpay webhook signature verification rejects tampered body or invalid signature", () => {
  const prevSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = "webhook_secret_abc";
  try {
    const body = JSON.stringify({ event: "payment.captured" });
    const sig = createHmac("sha256", "webhook_secret_abc")
      .update(body)
      .digest("hex");

    assert.equal(verifyRazorpayWebhookSignature(body, sig), true);
    assert.equal(verifyRazorpayWebhookSignature(`${body} `, sig), false);
    assert.equal(verifyRazorpayWebhookSignature(body, "short"), false);
  } finally {
    process.env.RAZORPAY_WEBHOOK_SECRET = prevSecret;
  }
});

test("Cron auth rejects missing secret, query-string secret, and mismatched bearer tokens", () => {
  const prev = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "cron_super_secret";
  try {
    const queryAttempt = authorizeCronRequest(
      new Request("https://vidyora.co.in/api/cron/price-drop-alerts?secret=cron_super_secret"),
    );
    assert.equal(queryAttempt.ok, false);

    const wrongBearer = authorizeCronRequest(
      new Request("https://vidyora.co.in/api/cron/price-drop-alerts", {
        headers: { Authorization: "Bearer wrong" },
      }),
    );
    assert.equal(wrongBearer.ok, false);

    const validBearer = authorizeCronRequest(
      new Request("https://vidyora.co.in/api/cron/price-drop-alerts", {
        headers: { Authorization: "Bearer cron_super_secret" },
      }),
    );
    assert.equal(validBearer.ok, true);
  } finally {
    process.env.CRON_SECRET = prev;
  }
});

test("Order totals, GST, cancellation, return window, and COD eligibility rules", () => {
  assert.equal(resolveGstPercent(null), 3);
  assert.equal(resolveGstPercent(12), 12);
  assert.equal(taxAmountFromGross(1000, 3), 30);

  const totals = calculateOrderTotals(
    [{ price: 500, quantity: 2, tax: 3 }],
    {
      discount: 100,
      freeShippingThreshold: 999,
      shippingFee: 79,
      giftPackagingFee: 49,
    },
  );
  assert.equal(totals.subtotal, 1000);
  assert.equal(totals.discount, 100);
  assert.equal(totals.tax, 27); // 3% of (1000 - 100)
  assert.equal(totals.shippingFee, 0); // subtotal >= 999
  assert.equal(totals.giftPackagingFee, 49);
  assert.equal(totals.total, 976);

  assert.equal(canCancelOrder("ORDERED"), true);
  assert.equal(canCancelOrder("CONFIRMED"), true);
  assert.equal(canCancelOrder("SHIPPED"), false);

  const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
  assert.equal(canRequestReturn("DELIVERED", twoDaysAgo, 5), true);
  assert.equal(canRequestReturn("DELIVERED", tenDaysAgo, 5), false);
  assert.equal(canRequestReturn("SHIPPED", twoDaysAgo, 5), false);

  assert.equal(
    canPayCodOrderOnline({
      paymentStatus: "PENDING",
      orderStatus: "ORDERED",
      payments: [{ provider: "COD", status: "CREATED" }],
    }),
    true,
  );
  assert.equal(
    canPayCodOrderOnline({
      paymentStatus: "PAID",
      orderStatus: "DELIVERED",
      payments: [{ provider: "COD", status: "CAPTURED" }],
    }),
    false,
  );
  assert.equal(getNextFulfillmentStep("ORDERED")?.nextStatus, "CONFIRMED");
  assert.equal(getNextFulfillmentStep("DELIVERED"), null);
});

test("CheckoutStockHold supports legacy array and deterministic snapshot payloads", () => {
  const legacy = [{ variantId: "var_1", quantity: 2 }];
  assert.deepEqual(parseLines(legacy), legacy);
  assert.equal(parseHoldSnapshot(legacy), null);

  const withSnap = {
    lines: [{ variantId: "var_2", quantity: 1 }],
    snapshot: {
      cartId: "cart_1",
      expectedTotalPaise: 49900,
      items: [{ cartItemId: "ci_1", variantId: "var_2", quantity: 1 }],
    },
  };
  assert.deepEqual(parseLines(withSnap), [{ variantId: "var_2", quantity: 1 }]);
  assert.equal(parseHoldSnapshot(withSnap)?.cartId, "cart_1");
});

test("Coupon computation enforces minimum order value and safety percentage cap", () => {
  const coupon = {
    discountType: "PERCENTAGE" as const,
    discountValue: new Prisma.Decimal(15),
    minimumOrderValue: new Prisma.Decimal(500),
    maximumDiscount: null,
  };
  assert.equal(computeCouponDiscount(coupon, 400), 0);
  assert.equal(computeCouponDiscount(coupon, 1000), 150);
  assert.equal(computeCouponDiscount(coupon, 5000), 250);
});

test("Storage magic-byte validator blocks spoofed HTML/SVG disguised as JPEG/PNG", () => {
  const fakeJpg = Buffer.from("<svg onload=alert(1)>", "utf8");
  assert.equal(matchesMagicBytes(fakeJpg, "image/jpeg"), false);

  const realJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  assert.equal(matchesMagicBytes(realJpg, "image/jpeg"), true);

  const realPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(matchesMagicBytes(realPng, "image/png"), true);

  const realPdf = Buffer.from("%PDF-1.7\n", "utf8");
  assert.equal(matchesMagicBytes(realPdf, "application/pdf"), true);
});

test("Storefront product query enforces ACTIVE, APPROVED, and APPROVED seller", () => {
  const where = buildProductWhere({ q: "ring" });
  assert.equal(where.status, "ACTIVE");
  assert.equal(where.approvalStatus, "APPROVED");
  assert.deepEqual(where.seller, { verificationStatus: "APPROVED" });
});
