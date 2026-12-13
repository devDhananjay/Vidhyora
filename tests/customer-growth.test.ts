import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";
import { inferTryOnJewelleryKind } from "@/lib/ar/jewellery-kind";
import prisma from "@/lib/prisma";
import { giftCardChargePaise, splitGiftCardRefund } from "@/lib/gifting/gift-card-charge";
import {
  claimGiftCardForUser, giftCardCode, giftCardCodeHash, GiftCardBalanceChangedError,
  releaseGiftCard, reserveGiftCard, restoreGiftCard, settleGiftCard,
} from "@/lib/gifting/digital-gift-cards";
import { debitCheckoutPoints, recordRedeemedPoints, releaseCheckoutPoints } from "@/lib/loyalty/checkout-rewards";
import { lockAndExpirePoints } from "@/lib/loyalty/points-expiry";
import { reverseOrderRewards } from "@/lib/loyalty/loyalty-engine";
import { canUseInsiderCoupon, DEFAULT_INSIDER_TIERS, findInsiderTier, syncInsiderMembership } from "@/lib/loyalty/insider-club";
import { POST as razorpayWebhook } from "@/app/api/payments/webhook/route";
import { RazorpayRefundRequestError, type RazorpayRefund } from "@/lib/payments/razorpay-service";
import { requestGiftCardPurchaseRefund, submitGiftCardPurchaseRefund } from "@/lib/gifting/gift-card-purchase-refunds";

test("gift card tender preserves a payable gateway remainder and refunds proportionately", () => {
  assert.equal(giftCardChargePaise(50000, 49900), 49900);
  assert.equal(giftCardChargePaise(50000, 50050), 49950);
  assert.equal(giftCardChargePaise(50000, 80000), 50000);
  assert.equal(giftCardChargePaise(50, 100), 0);
  assert.deepEqual(splitGiftCardRefund(16000, 80000, 50000), { gift: 10000, cash: 6000 });
});

test("try-on mode uses the jewellery type even when the title describes a drop charm", () => {
  assert.equal(inferTryOnJewelleryKind("Gold-Toned Multi-Charm Pendant Necklace with Mint Green Drop & Pearl", "Earrings"), "necklace");
  assert.equal(inferTryOnJewelleryKind("Earrings with a chain drop", "Jewellery"), "earring");
  assert.equal(inferTryOnJewelleryKind("Nose Ring", "Rings"), "nose");
  assert.equal(inferTryOnJewelleryKind("Floral Pink Drop", "Bangles"), "bangle");
  assert.equal(inferTryOnJewelleryKind("Gift Set", "Accessories"), null);
});

test("Insider eligibility uses lifetime points and respects tier boundaries", () => {
  assert.equal(findInsiderTier(DEFAULT_INSIDER_TIERS, 0), "SILVER");
  assert.equal(findInsiderTier(DEFAULT_INSIDER_TIERS, 999), "SILVER");
  assert.equal(findInsiderTier(DEFAULT_INSIDER_TIERS, 1000), "GOLD");
  assert.equal(findInsiderTier(DEFAULT_INSIDER_TIERS, 5000), "PLATINUM");
});

test("local database verifies gift card capture, concurrent claims and debits, points expiry and Insider history",
  { skip: process.env.VIDYORA_RUN_GROWTH_DB_TESTS !== "1" }, async (t) => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    assert.equal(url.hostname, "127.0.0.1");
    assert.match(url.pathname, /^\/vidyora_growth_test(?:_\w+)?$/);

    const id = randomUUID().replaceAll("-", "");
    const purchaser = await prisma.user.create({ data: { email: `buyer-${id}@example.invalid` } });
    const recipient = await prisma.user.create({ data: { email: `recipient-${id}@example.invalid` } });
    const other = await prisma.user.create({ data: { email: `other-${id}@example.invalid` } });
    const order = await prisma.order.create({ data: {
      orderNumber: `QA-${id}`, userId: recipient.id, paymentStatus: "PAID", orderStatus: "CONFIRMED",
      shippingAddress: {}, billingAddress: {}, subtotal: 200, total: 200,
    } });

    const fixtureSecret = "fixture-only-no-gateway-credentials-used";
    process.env.DIGITAL_GIFT_CARD_CODE_SECRET = fixtureSecret;
    process.env.RAZORPAY_KEY_ID = "rzp_test_fixture";
    process.env.RAZORPAY_KEY_SECRET = fixtureSecret;
    process.env.RAZORPAY_WEBHOOK_SECRET = fixtureSecret;
    const gatewayOrderId = `order_${id}`;
    const gatewayPaymentId = `pay_${id}`;
    let captureStatus = "authorized";
    let refundedPaise = 0;
    t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/refunds")) {
        return Response.json({ items: refundedPaise ? [{
          id: `rfnd_${id}`, payment_id: gatewayPaymentId, amount: refundedPaise,
          currency: "INR", status: "processed",
        }] : [] });
      }
      assert.equal(url, `https://api.razorpay.com/v1/payments/${gatewayPaymentId}`);
      return Response.json({
        id: gatewayPaymentId, order_id: gatewayOrderId, status: captureStatus,
        currency: "INR", amount: 50000, amount_refunded: refundedPaise,
      });
    });
    const code = giftCardCode(id);
    await prisma.digitalGiftCard.create({ data: {
      id, purchaserId: purchaser.id, gatewayOrderId, codeHash: giftCardCodeHash(code), faceValuePaise: 50000,
    } });
    const notify = (event: string, signatureOverride?: string) => {
      const payload = event.startsWith("refund.")
        ? { refund: { entity: { id: `rfnd_${id}`, payment_id: gatewayPaymentId } } }
        : { payment: { entity: { id: gatewayPaymentId, order_id: gatewayOrderId } } };
      const body = JSON.stringify({ event, payload });
      const signature = signatureOverride ?? createHmac("sha256", fixtureSecret).update(body).digest("hex");
      return razorpayWebhook(new Request("http://localhost/api/payments/webhook", {
        method: "POST", body, headers: { "x-razorpay-signature": signature },
      }));
    };
    const card = () => prisma.digitalGiftCard.findUniqueOrThrow({ where: { id } });

    assert.equal((await notify("payment.captured", "bad")).status, 400);
    assert.equal(await claimGiftCardForUser(recipient.id, code), false);
    const { fulfillDigitalGiftCard } = await import("@/lib/gifting/digital-gift-cards");
    assert.equal(await fulfillDigitalGiftCard(gatewayOrderId, gatewayPaymentId, purchaser.id), false);
    captureStatus = "captured";
    assert.equal((await notify("payment.captured")).status, 200);
    assert.equal((await (await notify("payment.captured")).json()).duplicate, true);
    assert.equal((await card()).balancePaise, 50000);

    const claims = await Promise.all([recipient, other].map(({ id: userId }) => claimGiftCardForUser(userId, code)));
    assert.equal(claims.filter(Boolean).length, 1);
    const ownerId = (await card()).ownerId!;
    const reserve = (checkoutRef: string, amountPaise: number) =>
      prisma.$transaction((tx) => reserveGiftCard(tx, ownerId, checkoutRef, { cardId: id, amountPaise }));
    const firstRef = `first-${id}`;
    await reserve(firstRef, 20000);
    await prisma.$transaction((tx) => settleGiftCard(tx, firstRef, order.id));
    assert.equal((await card()).balancePaise, 30000);

    const attempts = await Promise.allSettled([reserve(`a-${id}`, 20000), reserve(`b-${id}`, 20000)]);
    assert.equal(attempts.filter(({ status }) => status === "fulfilled").length, 1);
    const failed = attempts.find((outcome) => outcome.status === "rejected");
    assert(failed?.reason instanceof GiftCardBalanceChangedError);
    for (const suffix of ["a", "a", "b", "b"]) {
      await prisma.$transaction((tx) => releaseGiftCard(tx, `${suffix}-${id}`));
    }
    assert.equal((await card()).balancePaise, 30000);
    await prisma.$transaction((tx) => restoreGiftCard(tx, order.id, 5000));
    assert.equal((await card()).balancePaise, 35000);
    for (let i = 0; i < 2; i++) await prisma.$transaction((tx) => restoreGiftCard(tx, order.id));
    assert.equal((await card()).balancePaise, 50000);

    refundedPaise = 10000;
    assert.equal((await notify("refund.processed")).status, 200);
    assert.equal((await card()).suspended, true);
    assert.equal((await card()).purchaseRefundedPaise, 10000);
    await assert.rejects(reserve(`suspended-${id}`, 20000), GiftCardBalanceChangedError);

    const userId = recipient.id;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 60_000);
    const afterExpiry = new Date(expiresAt.getTime() + 1000);
    await prisma.loyaltyAccount.create({
      data: { userId, referralCode: `QA-${id}`, pointsBalance: 150, lifetimePoints: 150 },
    });
    await prisma.rewardTransaction.create({ data: {
      userId, type: "EARN_PURCHASE", points: 100, description: "Expires first", balanceAfter: 100, expiresAt,
    } });
    await prisma.rewardTransaction.create({ data: {
      userId, type: "EARN_PURCHASE", points: 50, description: "Expires later", balanceAfter: 150,
      expiresAt: new Date(now.getTime() + 600_000),
    } });
    await prisma.$transaction((tx) => debitCheckoutPoints(tx, userId, 60, firstRef));
    await prisma.$transaction((tx) => recordRedeemedPoints(tx, userId, order.id, order.orderNumber, { pointsUsed: 60, discountInr: 60 }, firstRef));
    await prisma.$transaction((tx) => debitCheckoutPoints(tx, userId, 10, gatewayOrderId));
    for (let i = 0; i < 2; i++) {
      assert.equal((await prisma.$transaction((tx) => lockAndExpirePoints(tx, userId, afterExpiry)))?.pointsBalance, 50);
    }
    await prisma.$transaction(async (tx) => {
      await releaseCheckoutPoints(tx, userId, 10, gatewayOrderId);
      await lockAndExpirePoints(tx, userId, afterExpiry);
    });
    await reverseOrderRewards({ userId, orderId: order.id, orderNumber: order.orderNumber });
    await prisma.$transaction((tx) => lockAndExpirePoints(tx, userId, afterExpiry));
    const expiry = await prisma.rewardTransaction.aggregate({ where: { userId, type: "EXPIRE_POINTS" }, _sum: { points: true } });
    assert.equal(expiry._sum.points, -100);
    assert.equal((await prisma.loyaltyAccount.findUniqueOrThrow({ where: { userId } })).pointsBalance, 50);

    const tiers = { ...DEFAULT_INSIDER_TIERS, GOLD: { ...DEFAULT_INSIDER_TIERS.GOLD, offerCode: "INSIDER-QATEST" } };
    await prisma.insiderClubConfig.upsert({
      where: { id: "default" }, create: { tiers, isEnabled: false }, update: { tiers, isEnabled: false },
    });
    assert.equal(await syncInsiderMembership(userId, { join: true }), null);
    await prisma.insiderClubConfig.update({ where: { id: "default" }, data: { isEnabled: true } });
    try {
      assert.equal(await syncInsiderMembership(userId, { join: true }), "SILVER");
      assert.equal(await canUseInsiderCoupon(userId, "INSIDER-QATEST"), false);
      await prisma.loyaltyAccount.update({ where: { userId }, data: { lifetimePoints: 1000 } });
      assert.equal(await canUseInsiderCoupon(userId, "INSIDER-QATEST"), true);
      await syncInsiderMembership(userId, { leave: true });
      assert.equal(await canUseInsiderCoupon(userId, "INSIDER-QATEST"), false);
      const events = await prisma.insiderMembershipEvent.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
      assert.deepEqual(events.map((event) => event.tier), ["SILVER", "GOLD", null]);
    } finally {
      await prisma.insiderClubConfig.update({ where: { id: "default" }, data: { isEnabled: false } });
    }
  },
);

test("local mixed tender settles the captured cash and gift amounts as separate payments",
  { skip: process.env.VIDYORA_RUN_GROWTH_DB_TESTS !== "1" }, async (t) => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    assert.equal(url.hostname, "127.0.0.1");
    assert.match(url.pathname, /^\/vidyora_growth_test(?:_\w+)?$/);

    const { createCheckoutStockHold } = await import("@/lib/orders/checkout-stock-hold");
    const { fulfillRazorpayCheckout } = await import("@/lib/payments/fulfill-razorpay");
    const { razorpayService } = await import("@/lib/payments/razorpay-service");
    const { refundCapturedGiftOrderPayment } = await import("@/lib/payouts/refund-return");
    const { cartTotals } = await import("@/lib/orders/place-order");
    const id = randomUUID().replaceAll("-", "");
    const user = await prisma.user.create({ data: { email: `mixed-${id}@example.invalid` } });
    const address = await prisma.address.create({ data: {
      userId: user.id, name: "Local QA", phone: "9000090000", postalCode: "400001",
      addressLine1: "123 QA Street", city: "Mumbai", state: "Maharashtra", country: "IN",
    } });
    const variant = await prisma.productVariant.findFirstOrThrow({
      where: { isActive: true, stock: { gte: 2 }, reservedStock: 0, product: {
        status: "ACTIVE", approvalStatus: "APPROVED",
        seller: { verificationStatus: "APPROVED" },
      } },
      include: { product: true },
      orderBy: { price: "asc" },
    });

    const cart = await prisma.cart.create({ data: { userId: user.id } });
    const item = await prisma.cartItem.create({ data: {
      cartId: cart.id, productId: variant.productId, variantId: variant.id, quantity: 1,
    } });
    const saved = await prisma.digitalGiftCard.create({ data: {
      purchaserId: user.id, ownerId: user.id, codeHash: `fixture-${id}`,
      gatewayOrderId: `fixture-${id}`, faceValuePaise: 15000, balancePaise: 15000, activatedAt: new Date(),
    } });
    const shipping = { freeShippingThreshold: 0, shippingFee: 0, fastDeliveryFee: 0 };
    const sale = cartTotals([{ product: variant.product, variant, quantity: 1, giftPackaging: false }], shipping);
    const orderId = `order_${id}`;
    const paymentId = `pay_${id}`;
    const netPaise = Math.round(sale.total * 100) - 10000;
    assert(netPaise >= 100);
    const card = () => prisma.digitalGiftCard.findUniqueOrThrow({ where: { id: saved.id } });

    t.mock.method(razorpayService, "getOrder", async () => ({
      id: orderId, amount: netPaise, currency: "INR", notes: { userId: user.id, addressId: address.id },
    }));
    t.mock.method(razorpayService, "getPaymentDetails", async () => ({
      id: paymentId, order_id: orderId, amount: netPaise, currency: "INR", status: "captured",
    }));
    const refund = t.mock.method(razorpayService, "refundPayment", async (_id: string, amount?: number, key?: string) => ({
      id: `rfnd_${key}`, amount: Math.round(Number(amount) * 100), payment_id: paymentId, status: "processed", currency: "INR",
    }));

    try {
      await createCheckoutStockHold({
        userId: user.id, razorpayOrderId: orderId, lines: [{ variantId: variant.id, quantity: 1 }],
        snapshot: {
          cartId: cart.id, discount: 0, couponCode: null, couponId: null, hidePriceOnInvoice: false,
          giftMessage: null, occasionNote: null, commerce: shipping, expectedTotalPaise: netPaise,
          giftCard: { cardId: saved.id, amountPaise: 10000 },
          items: [{
            cartItemId: item.id, variantId: variant.id, productId: variant.productId, sellerId: variant.product.sellerId,
            quantity: 1, price: Number(variant.price), taxPercent: Number(variant.product.tax),
            productName: variant.product.name, sku: variant.sku, variantLabel: null, hsn: variant.product.hsn,
            certificateNumber: null, giftPackaging: false, attributes: variant.product.attributes,
          }],
        },
      });
      assert.equal((await card()).balancePaise, 5000);
      const input = { userId: user.id, addressId: address.id, razorpayOrderId: orderId, razorpayPaymentId: paymentId };
      const placed = await fulfillRazorpayCheckout(input);
      assert.equal(placed.created, true);
      assert.equal((await fulfillRazorpayCheckout(input)).created, false);
      const payments = await prisma.payment.findMany({ where: { orderId: placed.orderId } });
      assert.equal(payments.length, 2);
      assert.equal(Number(payments.find((row) => row.provider === "GIFT_CARD")?.amount), 100);
      assert.equal(Number(payments.find((row) => row.provider === "RAZORPAY")?.amount), netPaise / 100);
      await refundCapturedGiftOrderPayment(paymentId, netPaise, placed.orderId);
      assert.equal(refund.mock.calls[0].arguments[1], netPaise / 100);
      await prisma.$transaction((tx) => restoreGiftCard(tx, placed.orderId));
      assert.equal((await card()).balancePaise, 15000);
    } finally {
      await prisma.productVariant.update({
        where: { id: variant.id }, data: { stock: variant.stock, reservedStock: variant.reservedStock },
      });
    }
  },
);

test("gift card purchase refunds process a partial amount and keep a 400 remainder rejected",
  { skip: process.env.VIDYORA_RUN_GROWTH_DB_TESTS !== "1" }, async (t) => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    assert.equal(url.hostname, "127.0.0.1");
    assert.match(url.pathname, /^\/vidyora_growth_test(?:_\w+)?$/);

    const { razorpayService } = await import("@/lib/payments/razorpay-service");
    const id = randomUUID().replaceAll("-", "");
    const purchaser = await prisma.user.create({ data: { email: `refund-${id}@example.invalid` } });
    const paymentId = `pay_${id}`;
    const orderId = `order_${id}`;
    await prisma.digitalGiftCard.create({ data: {
      id, purchaserId: purchaser.id, ownerId: purchaser.id, gatewayOrderId: orderId, gatewayPaymentId: paymentId,
      codeHash: `refund-${id}`, faceValuePaise: 50000, balancePaise: 50000, activatedAt: new Date(),
    } });

    const providerRefunds: RazorpayRefund[] = [];
    t.mock.method(razorpayService, "getPaymentDetails", async () => ({
      id: paymentId, order_id: orderId, amount: 50000, currency: "INR",
      status: providerRefunds.some((refund) => refund.status === "processed" && refund.amount === 50000) ? "refunded" : "captured",
    }));
    t.mock.method(razorpayService, "getPaymentRefunds", async () => providerRefunds);
    t.mock.method(razorpayService, "refundPayment", async (_payment: string, amount?: number, key?: string, receipt?: string) => {
      const paise = Math.round(Number(amount) * 100);
      if (paise === 20000) throw new RazorpayRefundRequestError(400, "invalid request sent");
      const refund: RazorpayRefund = {
        id: `rfnd_${key}`, payment_id: paymentId, amount: paise, currency: "INR", status: "processed", receipt,
      };
      providerRefunds.push(refund);
      return refund;
    });

    const processed = await requestGiftCardPurchaseRefund(id, 30000, { id: purchaser.id, role: "SUPER_ADMIN" });
    assert.equal(processed.status, "PROCESSED");
    let card = await prisma.digitalGiftCard.findUniqueOrThrow({ where: { id } });
    assert.equal(card.purchaseRefundedPaise, 30000);
    assert.equal(card.purchaseRefundPendingPaise, 0);
    assert.equal(card.balancePaise, 20000);
    assert.equal(card.suspended, false);

    const rejected = await requestGiftCardPurchaseRefund(id, 20000, { id: purchaser.id, role: "SUPER_ADMIN" });
    assert.equal(rejected.status, "REJECTED");
    assert.match(rejected.providerError ?? "", /invalid request sent/i);
    card = await prisma.digitalGiftCard.findUniqueOrThrow({ where: { id } });
    assert.equal(card.purchaseRefundedPaise, 30000);
    assert.equal(card.purchaseRefundPendingPaise, 0);
    assert.equal(card.balancePaise, 20000);

    const resumed = await submitGiftCardPurchaseRefund(id, rejected.id);
    assert.equal(resumed.status, "REJECTED");
    const retry = await requestGiftCardPurchaseRefund(id, 20000, { id: purchaser.id, role: "SUPER_ADMIN" });
    assert.equal(retry.status, "REJECTED");
    card = await prisma.digitalGiftCard.findUniqueOrThrow({ where: { id } });
    assert.equal(card.purchaseRefundedPaise, 30000);
    assert.equal(card.balancePaise, 20000);
  },
);
