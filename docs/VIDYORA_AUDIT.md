# VIDYORA — Complete Codebase & Functional Audit (`VIDYORA_AUDIT.md`)

**Audit Date:** 2026-12-13  
**Codebase:** `/Users/meondev/Desktop/VIDYORA` (Next.js 15.3.3 App Router, React 19.1, TypeScript 5.8, Prisma 6.8 + PostgreSQL, NextAuth v5 beta.28, Tailwind CSS v4, Razorpay, Three.js + MediaPipe, OpenAI/Gemini Vision)

---

## 1. Executive Summary

Vidyora is an active multi-vendor fashion jewellery marketplace built on Next.js App Router + PostgreSQL/Prisma with substantial existing foundations across storefront, search, PLP/PDP, Razorpay checkout, multi-vendor order splitting, seller central, super-admin CMS, live support chat, AI product listing assist, and an unmounted MediaPipe/Three.js AR try-on module.

However, the audit uncovered **critical security vulnerabilities, payment/inventory race conditions, broken TypeScript/ESLint build gates, and disconnected premium features** that must be resolved in **Phase 1** before expanding the platform.

### Baseline Health Check (Observed 2026-12-13)
- `prisma validate`: **PASS** (`prisma/schema.prisma` is valid).
- `tsc --noEmit`: **FAIL** — 20+ TypeScript errors across `actions/`, `app/`, `components/`, `lib/`, and `scripts/` (currently hidden by `typescript.ignoreBuildErrors: true` in `next.config.ts`).
- `eslint app actions components lib types`: **FAIL** — 111 problems (72 errors, 39 warnings); additionally `npm run lint` (`eslint .`) scans `tmp-*` scratch folders producing 37,950 problems.
- Automated tests: **MISSING** — No unit, integration, or E2E test suite configured in `package.json`.

---

## 2. Module-by-Module Classification

Status Legend:
- `Working` — Implemented and functioning end-to-end
- `Partial` — Implemented with bugs, incomplete wiring, or missing edge-case guards
- `Broken` — Implemented in code but non-functional or blocked in runtime
- `Missing` — Not yet implemented
- `Optimize` — Works but has performance, SEO, UX, or maintainability bottlenecks
- `External` — Requires external service credentials / provider configuration

| Area / Feature | Status | Priority | Key Findings & File References |
|---|---|---|---|
| **Authentication & RBAC** | Partial | P0 | NextAuth v5 + bcrypt + middleware RBAC + signed impersonation exist (`lib/auth.ts`, `middleware.ts`). **Bugs:** JWT `jwt()` callback never re-checks `User.isActive` or `User.role` in DB after login (`lib/auth.ts:291-316`); `allowDangerousEmailAccountLinking: true` lacks `email_verified` check (`lib/auth.config.ts:51`); `phone-otp` provider remains active with `OTP_DEV_BYPASS` support (`lib/auth.ts:79-85,175-183`). |
| **Guest Checkout & Cart Merge** | **Broken (Critical Security)** | P0 | `actions/orders/create-order.ts:91-135,395-397` + `lib/checkout/guest-user.ts:7-40` allow any unauthenticated caller submitting an existing user's email/phone without `addressId` to merge carts into the victim's account, insert a `isDefault: true` address on the victim's account, and compute Razorpay totals over the victim's cart! |
| **Uploaded File Access (`/uploads`)** | **Broken (Critical Security)** | P0 | `app/uploads/[...path]/route.ts:24-100` serves `public/uploads/kyc/{sellerId}/*` (GST/PAN documents) and `public/uploads/support-chat/{threadId}/*` publicly with zero authentication and `Cache-Control: public, max-age=31536000, immutable`. |
| **Multi-Seller Order Isolation** | **Broken (Critical)** | P0 | `actions/seller/manage-orders.ts:46-188` lets one seller update `order.orderStatus` for the entire multi-seller `Order` and decrements `stock`/`reservedStock` for **all** sellers' items on `CONFIRMED`. |
| **Seller Verification Gate** | Partial (Security) | P0 | `actions/seller/manage-products.ts`, `actions/admin/manage-sellers.ts:118-147`, `lib/products/product-query.ts:462-472` do not enforce `verificationStatus === "APPROVED"` when creating/publishing products or settling payouts, nor deactivate rejected sellers. |
| **Razorpay Payment & Holds** | Partial (P0 Reliability) | P0 | Webhook HMAC + `ProcessedWebhook` + advisory lock exist (`app/api/payments/webhook/route.ts`, `lib/payments/fulfill-razorpay.ts`). **Gaps:** `verifyPaymentSignature` uses `===` instead of `timingSafeEqual` (`lib/payments/razorpay-service.ts:80`); `releaseCheckoutHold` lacks auth/ownership check (`actions/orders/release-checkout-hold.ts:13-38`); `fulfillRazorpayCheckout` re-reads live cart & Google Maps distance after capture instead of snapshotting at order creation; COD->Online conversion & webhook lack transactional `updateMany` guards against double stock decrement; `cancelOrder` marks DB `REFUNDED` without calling Razorpay refund API (`actions/orders/cancel-order.ts:78-83`). |
| **Inventory & Stock Concurrency** | Partial | P0 | `checkout-stock-hold.ts:120-146` and `place-order.ts:113-125` do check-then-increment without atomic `WHERE stock - reservedStock >= qty` or `FOR UPDATE`. Seller/Admin stock editors allow setting `stock < reservedStock`. |
| **Cart (`addToCart`)** | Partial | P0 | `actions/cart/add-to-cart.ts:23-98` does not verify `variant.productId === productId`. |
| **Returns & Refunds** | Partial | P0 | `actions/orders/return-request.ts:68` uses `order.updatedAt` instead of shipment `deliveredAt`; partial returns mark whole order `RETURNED` blocking remaining items (`actions/admin/manage-returns.ts:274-294`); refund calculation ignores prorated coupon discount and lacks transactional status lock before calling Razorpay refund. |
| **Seller Payouts** | Partial | P1 | `actions/admin/manage-payouts.ts:156-194` reads `AVAILABLE` earnings outside `$transaction` (double payout race); `actions/seller/get-payments.ts:12` runs global `syncUnrecordedEarnings()` on every read. |
| **TypeScript & ESLint Build Gates** | Broken | P0 | `next.config.ts:65-70` ignores TS and ESLint errors during build; 20+ TS errors and 72 ESLint errors exist in source. |
| **Virtual Try-On (Vidyora Mirror)** | Broken / Unwired | P0/P3 | `components/products/live-try-on.tsx` + `components/ar/*` exist with MediaPipe & Three.js, **but**: (1) `LiveTryOnButton` is never rendered in `how-it-sits-aid.tsx` or PDP; (2) `next.config.ts:21-22` sets `Permissions-Policy: camera=(), microphone=()` blocking camera & mic; (3) CSP in `next.config.ts:36,40` blocks MediaPipe WASM CDN (`cdn.jsdelivr.net` + `'wasm-unsafe-eval'`); (4) `public/models/` GLB files do not exist. |
| **Voice Search** | Broken (Header Policy) | P1 | `lib/hooks/use-voice-search.ts` & `voice-search-button.tsx` work in code, but `Permissions-Policy: microphone=()` in `next.config.ts:22` blocks microphone access in production. |
| **Image Delivery (`next/image`)** | Partial | P0 | `next.config.ts:71-86` only whitelists 3 domains (`images.unsplash.com`, `placehold.co`, `lh3.googleusercontent.com`); S3/R2/CDN images on `<Image>` without `unoptimized` crash at runtime. |
| **Search & Discovery** | Partial | P1 | Typeahead (`/api/search/suggest`), typo aliases, multi-facet `buildProductWhere`, relevance ranking exist. **Bugs:** Page 4+ breaks when `useRelevance=true` (`list-products-page.ts:86-97`, `product-search.ts:72-113`); missing search history, analytics logging, Hinglish/natural-language price/occasion parsing, zero-result recommendations, result highlighting. |
| **Product Facets Performance** | Optimize | P1 | `lib/products/product-facets.ts:167-276` loads all active approved products + full descriptions into memory on every PLP request. |
| **PDP Variant Selection** | Partial | P1 | `components/products/product-purchase-panel.tsx:125-138` ignores other selected axes on multi-attribute products. `page.tsx:279` & `product-gallery.tsx:604` show `"Fine jewellery"` / `"Certified piece"` regardless of material/certificate. |
| **Storefront UI / Mobile / A11y** | Optimize | P1 | `ChooseYourLook` overflows on narrow mobile (`choose-your-look.tsx:53`); `HeroBannerSlider` inactive slides remain keyboard-focusable; `TanishqFilterBar` drawer lacks `role="dialog"` / Escape / focus trap; `MegaNav` lacks Escape close & `aria-expanded`; hardcoded colors break dark mode tokens. |
| **AI Product Assist (Seller)** | Working / External | P2 | `lib/ai/product-vision.ts` & `actions/seller/ai-product-assist.ts` work when OpenAI/Gemini API keys are set; rate limiter is in-memory only. |
| **Customer Reviews & Q&A** | Partial | P2 | Verified purchase reviews, helpful votes, moderation exist. **Gaps:** `getUserReviews(userId)` has no auth check (`actions/reviews/get-reviews.ts:86-105`), no review media URL validation, no seller responses, no product Q&A persistence/UI, no video reviews. |
| **SEO & Structured Data** | Working / Optimize | P2 | `robots.ts`, `sitemap.ts`, JSON-LD (`Product`, `Organization`, `WebSite`, `Breadcrumb`, `FAQ`, `Article`) exist. Needs landing pages for price/occasion queries & Studio tools indexing. |
| **PWA & Mobile App Experience** | Missing | P2 | Icons exist in `public/`, but no `manifest.webmanifest`, service worker, offline fallback, or mobile bottom nav. |
| **AI Stylist (`/ai-stylist`)** | Missing | P3 | Not implemented. |
| **Visual Search (Search by Image)** | Missing | P3 | Not implemented. |
| **Shop the Look** | Missing | P3 | Homepage `ChooseYourLook` only links to PLP filter URLs; no multi-product look builder/bundle cart. |
| **Gift Finder (`/gift-finder`)** | Missing | P3 | Not implemented. |
| **Jewellery Studio Tools (`/tools`)** | Missing | P3 | Only static `SizeGuideDialog` tables exist; no interactive calculators (Ring, Bangle, Necklace, Gold Price, Budget, Birthstone, Care, Outfit Matcher). |
| **Digital Jewellery Box** | Missing | P3 | Not implemented. |
| **Loyalty, Rewards & Referrals** | Missing | P4 | No reward ledger, tiers, or referral models exist. |
| **Bridal Studio (`/bridal-studio`)** | Missing | P5 | Only static homepage moodboard & `/collections/wedding` exist. |
| **Vidyora Reels (`/reels`)** | Missing | P5 | Only 3-card static `StyleStories` exists. |
| **Personalized Jewellery Builder** | Missing | P5 | Not implemented. |
| **CSV Exports & Analytics** | Partial | P1/P5 | CSV lacks formula-injection sanitization; seller analytics exports full order total instead of seller item total; missing funnel analytics (AI, AR, search, reels). |

---

## 3. Detailed Security & Reliability Findings (P0)

1. **`actions/orders/create-order.ts` & `lib/checkout/guest-user.ts`**: Guest checkout resolves existing users by email/phone and mutates their cart, default address, and checkout total without authentication or ownership verification.
2. **`app/uploads/[...path]/route.ts`**: Unrestricted public access to `uploads/kyc/**` and `uploads/support-chat/**`. Must block direct access to private prefixes (`kyc/`, `support-chat/`) and serve them only via authenticated/authorized API endpoints.
3. **`actions/seller/manage-orders.ts`**: Seller fulfillment mutates parent `Order.orderStatus` and all sellers' inventory even on multi-seller orders, and lacks atomic transaction state guards.
4. **`lib/auth.ts` & `lib/auth.config.ts`**: JWT never refreshes `isActive` or `role`; `allowDangerousEmailAccountLinking: true` omits `email_verified` guard; `phone-otp` provider stays registered when disabled.
5. **`lib/payments/fulfill-razorpay.ts` & `actions/orders/create-order.ts`**: Checkout payload (items, amounts, shipping fee, address) must be snapshotted on the `CheckoutStockHold` (or `PaymentIntent` record) at Razorpay order creation so fulfillment is deterministic and never fails post-capture due to cart changes or Maps fluctuations.
6. **`actions/orders/cancel-order.ts` & `actions/admin/manage-orders.ts`**: Customer/Admin cancel flows must use atomic status transitions inside `$transaction`, release `reservedStock` or restore `stock`, trigger actual Razorpay refunds for captured payments, and reverse `SellerEarning` records.
7. **`lib/orders/checkout-stock-hold.ts` & `lib/orders/place-order.ts`**: Must use atomic conditional updates (`UPDATE ... WHERE stock - reservedStock >= qty` / row locking) to eliminate overselling races.
8. **`next.config.ts`**: Must allow `camera=(self), microphone=(self)` in `Permissions-Policy`, allow MediaPipe WASM in CSP (`'wasm-unsafe-eval'` + `https://cdn.jsdelivr.net`), configure image domains safely (or `unoptimized` / remotePattern for storage), and re-enable TS & ESLint checks after fixing all errors.
