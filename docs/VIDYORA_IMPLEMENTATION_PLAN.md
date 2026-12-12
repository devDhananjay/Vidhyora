# VIDYORA — Implementation Plan (`VIDYORA_IMPLEMENTATION_PLAN.md`)

**Strategy:** Execute phase by phase with real database persistence, strict backward compatibility, zero dummy features, preserved Vidyora brand identity (`#8b2e2e` maroon, `#2b1a16` espresso, `#faf8f6` warm cream, Bodoni Moda + Montserrat + Caveat), and verified automated checks after every phase.

---

## Phase 1 — Critical Foundation (Immediate Execution)
1. **Security & Isolation Fixes (P0):**
   - Fix guest checkout account/cart/address hijacking in `actions/orders/create-order.ts` & `lib/checkout/guest-user.ts` (isolate guest checkout cart & require auth/token verification; never attach unauthenticated guest addresses/carts to existing registered accounts or leak their cart/coupons).
   - Protect private uploads (`kyc/`, `support-chat/`) in `app/uploads/[...path]/route.ts` and introduce authorized download endpoints for KYC (seller owner + admin) and support attachments (matching thread token or admin).
   - Fix multi-seller order fulfillment isolation in `actions/seller/manage-orders.ts` (scope stock/shipment/status updates strictly to seller's `OrderItem`s / `Shipment`, compute parent `Order` status from aggregate item/shipment state, and enforce atomic transactional transitions).
   - Refresh `User.isActive` and `User.role` in `lib/auth.ts` (`jwt` callback) and enforce `email_verified === true` for Google OAuth account linking (`lib/auth.config.ts`); disable `phone-otp` Credentials login while OTP feature is disabled.
   - Enforce `sellerProfile.verificationStatus === "APPROVED"` across seller product publishing, storefront product queries, and payout settlement; deactivate rejected sellers (`actions/admin/manage-sellers.ts`).
   - Add auth + ownership checks to `releaseCheckoutHold` (`actions/orders/release-checkout-hold.ts`), `getUserReviews` (`actions/reviews/get-reviews.ts`), and `unsubscribeProductAlert` (`actions/products/product-alerts.ts`).
   - Validate `variant.productId === productId` in `actions/cart/add-to-cart.ts` and Zod-validate `/api/payments/verify` + review/return image URLs.
   - Fix CSV formula injection in seller/admin CSV exports and fix seller item total calculation.
2. **Payment & Inventory Reliability (P0):**
   - Use `crypto.timingSafeEqual` in `lib/payments/razorpay-service.ts`.
   - Snapshot checkout items, shipping, tax, discount, and address in `CheckoutStockHold` so Razorpay fulfillment (`lib/payments/fulfill-razorpay.ts`) is deterministic after capture.
   - Replace non-atomic stock checks with atomic conditional SQL updates (`stock - reservedStock >= qty`) inside `$transaction` in `checkout-stock-hold.ts` and `place-order.ts`, and guard `stock >= reservedStock` in inventory editors.
   - Make `cancelOrder`, `adminCancelOrder`, `payCodOnline`, `verifyPayment`, webhook payment handler, `completeReturnRequest`, and `settleSellerPayout` idempotent inside `$transaction` with real Razorpay refund calls and `SellerEarning` reversals.
   - Fix return window calculation (`deliveredAt` on `Shipment` instead of `order.updatedAt`), partial return order status handling, and prorated coupon refunds.
   - Honor `commerce.codEnabled` in `actions/orders/create-order.ts`.
3. **Configuration, TypeScript, ESLint & Broken Runtime Fixes (P0):**
   - Fix `Permissions-Policy` (`camera=(self), microphone=(self)`) and CSP (`cdn.jsdelivr.net` + `'wasm-unsafe-eval'`) in `next.config.ts`, plus safe image remotePattern handling.
   - Wire `LiveTryOnButton` into PDP (`how-it-sits-aid.tsx` / `product-purchase-panel.tsx`) so existing AR Try-On works end-to-end.
   - Fix search pagination bug beyond page 3 (`list-products-page.ts`, `product-search.ts`).
   - Fix multi-axis variant selection bug (`product-purchase-panel.tsx`) and remove misleading hardcoded `"Fine jewellery"` / `"Certified piece"` claims when material/certificate data is absent.
   - Fix all 20+ TypeScript errors and 72 ESLint errors across `app/`, `actions/`, `components/`, `lib/`, `scripts/`, and `types/`, configure `eslint.config.mjs` to ignore `tmp-*` / `.pydeps`, and re-enable `tsc` & `eslint` checks cleanly.
   - Add automated unit/integration test runner (`node --test` via `tsx`) covering auth/isolation, cart, payment verification, stock concurrency, and cancellation/refund logic.

## Phase 2 — Core Commerce & UX Polish
- **Design System & Accessibility:** Standardize reusable dialog/drawer/skeleton/empty-state tokens, fix mobile `ChooseYourLook` overflow, add touch swipe + focus/keyboard a11y on `HeroBannerSlider`, `MegaNav`, and `TanishqFilterBar`, respect `prefers-reduced-motion`, and fix mobile bottom floating pill / chat overlap.
- **Intelligent Search Engine:** Real-time search history, trending searches backed by DB `SearchQueryLog`, Hindi/Hinglish & natural-language query parser (budget `"under 500"`, occasion `"haldi"`, `"office wear"`, `"anti-tarnish"`), zero-result recommendations, search result highlighting, and optimized SQL/DB facet aggregation replacing full-table JS scans.
- **PLP & PDP Enhancements:** Quick product preview modal, product comparison tray (up to 4 items), verified bestseller/stock badges from real sales data, seller responses & Product Q&A (`ProductQuestion` model), and collection landing pages (`/collections/under-299`, `/collections/under-499`, `/collections/under-999`, `/collections/office-wear`, etc.).
- **Customer Dashboard & Notifications:** Centralized event-driven `Notification` model + in-app notification center, customer support ticket linkage, privacy controls & account deletion request workflow, and order tracking timeline polish.

## Phase 3 — Premium Customer Features
- **Vidyora AI Stylist (`/ai-stylist`):** Outfit upload (secure validation, consent, user delete), color/style/occasion/budget extraction (Gemini/OpenAI + rule-based fallback), verified catalogue matching, complete look generation, save/share look, one-click add-look-to-cart, history, and Super Admin AI config/analytics.
- **Vidyora Mirror (`/virtual-try-on`):** Dedicated full-screen virtual try-on studio supporting live camera + photo upload, Earrings MVP with accurate ear-lobe landmark tracking, plus Necklaces, Rings, Bangles, Nose Pins, before/after slider, capture & share, and Seller/Admin try-on asset anchor/scale calibration.
- **Visual Search:** Camera/image upload in search bar -> perceptual/embedding similarity search over active catalogue with secure upload validation and graceful fallback.
- **Shop the Look (`/looks`):** Curated & AI-generated multi-product looks, swap individual items, dynamic bundle pricing/discounts, stock validation, add entire look to cart.
- **Smart Gift Finder (`/gift-finder`):** Interactive recipient/relationship/occasion/budget/delivery-date wizard with real catalogue recommendations, gift receipt & hide-price checkout support.
- **Vidyora Jewellery Studio Tools (`/tools`):** Dedicated SEO-indexed tools for Ring Size Calculator, Bangle Size Finder, Necklace Length Visualizer, Gold Price Calculator (manual/configurable rate + timestamp, never fabricated), Wedding Jewellery Budget Planner, Birthstone Finder, Jewellery Care Assistant, and Outfit Jewellery Matcher.
- **Digital Jewellery Box (`/account/jewellery-box`):** Auto-populated from delivered orders with care instructions, warranty, invoice link, reorder, matching pieces, plus manual item entry.

## Phase 4 — Customer Retention & Loyalty
- **Loyalty, Rewards & Referrals (`RewardTransaction`, `LoyaltyTier`, `Referral`):** Auditable append-only points ledger, configurable tiers (Silver, Gold, Platinum, Elite), referral codes, birthday/anniversary bonuses, automated points reversal on cancellation/return, fraud/self-referral guards.
- **Alerts & Community:** Verified price-drop & back-in-stock alerts UI + notification delivery, customer styling photo community & reporting/moderation queue.

## Phase 5 — Marketplace Expansion
- **Bridal Studio (`/bridal-studio`):** Wedding profile & countdown, events (Haldi, Mehendi, Sangeet, Engagement, Wedding, Reception), event budgets, outfit matching, collaborative shareable moodboards, regional bridal discovery, consultation booking.
- **Vidyora Reels (`/reels`):** Vertical swipeable shoppable video feed, product drawer, add-to-cart, likes/saves/shares, seller/admin moderated uploads, reporting, analytics.
- **Personalized Jewellery Builder:** Eligible-product customization (engraving, initials, birthstones, chain length) with live preview, dynamic pricing, validation, lead time, and seller fulfillment.
- **Seller & Super Admin Expansion:** Bulk CSV/XLSX product import, seller staff roles, automated campaign scheduling, feature flags, audit logs (`AuditLog`), and real DB-backed conversion/AI/search analytics.

## Phase 6 — Production Hardening & PWA
- PWA manifest, service worker (caching static/public assets only, never account/checkout/payment), offline fallback page.
- Full regression, security, accessibility, SEO, and Core Web Vitals verification + final `VIDYORA_TEST_REPORT.md` & deployment checklist.
