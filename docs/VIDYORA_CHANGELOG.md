# VIDYORA — Changelog (`VIDYORA_CHANGELOG.md`)

## [Phase 6 — PWA & Production Hardening] — 2026-12-13
### PWA & Security Verification
- Added PWA Web App Manifest (`app/manifest.ts` -> `/manifest.webmanifest`), offline fallback route (`app/(storefront)/offline/page.tsx`), production-only service worker registration (`components/pwa/sw-register.tsx` in `app/layout.tsx`), and privacy-safe `public/sw.js` that strictly bypasses `/api/`, `/account`, `/checkout`, `/orders`, `/cart`, `/wishlist`, `/admin`, `/seller`, and `/uploads/`.
- Added automated PWA & security regression tests (`tests/phase6-pwa-security.test.ts`); full `npm test` (`26/26`), `tsc --noEmit` (0 errors), `eslint .` (0 errors), and `next build` passed.

## [Phase 5 — Marketplace Expansion] — 2026-12-13
### Bridal Studio, Reels, Custom Builder & Marketplace Controls
- Implemented **Vidyora Bridal Studio** (`/bridal-studio`, `actions/bridal/bridal-studio.ts`) with wedding countdown, ceremony-wise budget tracking (Haldi, Mehendi, Sangeet, Engagement, Wedding, Reception), regional discovery collections, collaborative shareable family moodboards (`?share=`), and private bridal consultation scheduling.
- Implemented **Vidyora Reels** (`/reels`, `actions/reels/manage-reels.ts`) with vertical video feed, `IntersectionObserver` offscreen pause, `prefers-reduced-motion` support, tagged product shopping bag drawer, like/save/share/report actions, and moderated seller upload workflow (`PENDING` -> Admin `APPROVED`).
- Implemented **Personalized Jewellery Builder** (`actions/products/customization.ts`, `components/products/custom-jewellery-builder.tsx`) wired to `app/(storefront)/products/[slug]/page.tsx` with server-enforced validation of engraving length, initials, birthstones, chain lengths, live preview, crafting lead time, `CartItemCustomization` persistence, and safe `OrderItemCustomization` snapshot transfer during `createShopOrder` (`lib/orders/place-order.ts`).
- Implemented Seller Bulk CSV Importer (`/seller/products/import`, `actions/seller/bulk-import.ts`), Seller Staff Permissions (`/seller/staff`, `actions/seller/staff.ts`), and Seller Merchandising Studio (`/seller/studio`, `components/seller/seller-studio-client.tsx` for Reels, Try-On Calibration, Personalization rules & Curated Looks), plus Super Admin Central Operations (`/admin/operations`, `actions/admin/operations.ts`) for Feature Flags, Scheduled Campaigns, Reels/Content Moderation, Account Deletion triage (`processAccountDeletionRequest`), DB Analytics events, and Audit Logs; wired sidebar links in `components/dashboard/dashboard-shell.tsx` and customer studio shortcuts in `components/auth/user-menu.tsx`.
- Added non-destructive migration verification test in `tests/phase5-marketplace.test.ts`.

## [Phase 4 — Customer Retention & Loyalty] — 2026-12-13
### Loyalty, Referrals & Community
- Implemented auditable `RewardTransaction` ledger and configurable `LoyaltyConfig` rules (`lib/loyalty/loyalty-engine.ts`) with Silver/Gold/Platinum/Elite tier transitions, purchase points credit (`lib/payments/fulfill-razorpay.ts`), cancellation & full-refund reversal hooks (`actions/orders/cancel-order.ts`, `actions/admin/manage-returns.ts`), and referral anti-abuse checks.
- Added Customer Rewards dashboard (`/account/rewards`, `actions/account/loyalty.ts`) and Super Admin Loyalty Config page (`/admin/loyalty`, `actions/admin/loyalty-config.ts`).
- Added Price & Restock Alerts manager (`/account/alerts`) and Customer Styling Community gallery (`/community`, `actions/community/manage-looks.ts`).
- Added automated tests in `tests/phase4-loyalty.test.ts` (23/23 passing overall).

## [Phase 3 — Premium Customer Features] — 2026-12-13
### Intelligent Discovery & Studios
- Implemented **Vidyora AI Stylist** (`lib/ai/stylist-engine.ts`, `actions/stylist/stylist-actions.ts`, `/ai-stylist`) with consent-gated outfit photo upload, dominant palette & Vision API inspection with rule-based fallback, live real-catalogue matching, bundle add-to-cart, shareable links, and user saved look history.
- Implemented **Vidyora Mirror** (`/virtual-try-on`, `actions/seller/tryon-calibration.ts`) with category tabs (Earrings MVP, Necklaces, Rings, Bangles, Nose Pins), local camera/photo tracking via `LiveTryOnDialog`, Seller/Admin calibration persistence, and clear approximate-fit notices.
- Implemented **Visual Product Search** (`/visual-search`, `actions/search/visual-search.ts`) with magic-byte validated image upload, metal tone extraction via `sharp`, visually-similar matching over active approved catalogue, and camera search buttons in desktop and mobile search bars.
- Implemented **Shop the Look** (`/looks`, `actions/looks/manage-looks.ts`) supporting curated & dynamic multi-piece looks, piece swapping, bundle discount pricing, and 1-click full-look bag additions.
- Implemented **Smart Gift Finder** (`/gift-finder`, `actions/gift/find-gifts.ts`) matching recipients, occasions, delivery windows and budgets to active products with automatic gift-packaging opt-in.
- Implemented **Vidyora Jewellery Studio** (`/tools` & 8 SSG `/tools/[slug]` pages, `lib/tools/jewellery-tools.ts`) covering Ring Size Calculator, Bangle Size Finder, Necklace Length Visualizer, Gold Price Calculator (manual/verified rate entry with timestamp), Wedding Budget Planner, Birthstone Finder, Jewellery Care Assistant, and Outfit Matcher; indexed in `lib/seo/sitemap-data.ts` and discoverable in `SiteFooter`.
- Implemented **Digital Jewellery Box** (`/account/jewellery-box`, `actions/account/jewellery-box.ts`) auto-populating customer Vidyora purchases with invoices, warranties and material care guides alongside manual personal jewellery vault entries.
- Added automated tests in `tests/phase3-studios.test.ts` (20/20 passing overall).

## [Phase 2 — Core Commerce & UX Polish] — 2026-12-13
### UI/UX, Accessibility & Mobile
- Added global `prefers-reduced-motion` support (`app/globals.css`), `aria-expanded`/`Escape` closing in `components/storefront/mega-nav.tsx`, `role="dialog"`/`aria-modal`/`Escape` in `components/products/tanishq-filter-bar.tsx`, slide `tabIndex` & touch swipe in `hero-banner-slider.tsx` and `choose-your-look.tsx`, and mobile floating pill offset in `product-infinite-grid.tsx`.

### Intelligent Search, Listing & Discovery
- Added Hinglish & budget-aware natural-language search parser (`lib/search/nl-parser.ts`) integrated into `lib/products/product-query.ts` alongside `inStock`, `discount`, and `seller` filters.
- Added recent search history, trending chips, category/collection suggestions, safe `<mark>` query highlighting, and zero-result curated recommendations across `lib/search/recent-searches.ts`, `app/api/search/suggest/route.ts`, `components/storefront/search-typeahead.tsx`, `mobile-search.tsx`, and `app/(storefront)/search/page.tsx`.
- Added 15 curated SEO collection landing pages (`under-299`, `under-499`, `under-999`, `office-wear`, `college-wear`, `anti-tarnish`, `haldi`, `mehendi`, `minimal`, etc.) in `lib/catalog/collections.ts`.
- Added Quick View modal (`/api/products/quick-view`, `components/products/quick-view-dialog.tsx`) and up-to-4 Product Compare tray & `/compare` page (`compare-context.tsx`, `compare-tray.tsx`, `app/(storefront)/compare/page.tsx`), wired into `ProductCard` and `app/(storefront)/layout.tsx`.

### PDP Community, Notifications & Privacy + Additive Expansion Schema
- Added additive non-destructive Phase 2–5 Prisma models and idempotent SQL migration (`prisma/schema.prisma`, `prisma/migrations/20261213_vidyora_platform_expansion/migration.sql`) plus safe query wrapper `lib/prisma-safe.ts`.
- Added Product Q&A (`actions/products/product-questions.ts`, `components/products/product-qa.tsx`), Seller review replies (`actions/seller/reply-review.ts`, `components/reviews/review-card.tsx`), and content reporting (`actions/reviews/report-content.ts`).
- Added In-App Notification Center (`lib/notifications/in-app.ts`, `actions/notifications/manage-notifications.ts`, `components/notifications/notification-bell.tsx`, `/account/notifications`) and Privacy & Account Deletion Request controls (`actions/account/request-deletion.ts`, `components/account/privacy-deletion-panel.tsx`, `/account`).
- Added automated tests in `tests/phase2-search-commerce.test.ts` (15/15 passing overall).

## [Phase 1 — Critical Foundation] — 2026-12-13
### Security & Isolation
- Fixed guest checkout account/cart/address hijacking (`actions/orders/create-order.ts`, `lib/checkout/guest-user.ts`) by isolating guest carts and blocking checkout against registered accounts without login.
- Protected private upload directories (`uploads/kyc/*`, `uploads/support-chat/*`) in `private-uploads/` with authenticated/session-authorized streaming in `app/uploads/[...path]/route.ts`, `lib/storage/index.ts`, and `lib/support-chat/auth-cookie.ts`.
- Added magic-byte file signature validation in `lib/storage/index.ts`.
- Fixed multi-seller order cross-contamination in `actions/seller/manage-orders.ts` using row locks, seller-scoped stock deduction, and seller-scoped `Shipment` milestones.
- Fixed stale JWT `isActive`/`role` checks, Google OAuth `email_verified` verification, and disabled `phone-otp` bypass in `lib/auth.ts`, `lib/auth.config.ts`, `lib/auth/otp-config.ts`.
- Enforced `verificationStatus === "APPROVED"` for seller product publishing, storefront product queries, and payout settlement.
- Fixed IDORs in `releaseCheckoutHold`, `getUserReviews`, and `unsubscribeProductAlert`; added `variant.productId` check in `addToCart`; added Zod validation to `/api/payments/verify` and review/return media URLs; removed query-string cron secret support and used `timingSafeEqual` in `lib/security/cron-auth.ts`.
- Fixed CSV formula injection and multi-seller order total bug in CSV analytics exports.

### Payment, Inventory & Returns Reliability
- Added checkout snapshot persistence on `CheckoutStockHold` (`lib/orders/checkout-stock-hold.ts`) so `fulfillRazorpayCheckout` is deterministic post-capture, with automatic refund on post-expiry stock exhaustion.
- Replaced check-then-update stock logic with atomic conditional SQL updates and `stock >= reservedStock` inventory floor guards.
- Added `timingSafeEqual` signature checks (`lib/payments/razorpay-service.ts`), transactional locks on COD conversion/verify/webhook/payouts, real Razorpay refunds + earnings reversals on order cancellation, `deliveredAt`-based return eligibility, and prorated coupon discount refunds on returns.

### Configuration, UI Bugs & Build Quality
- Updated `next.config.ts` `Permissions-Policy` (`camera=(self), microphone=(self)`), CSP (`cdn.jsdelivr.net`, `'wasm-unsafe-eval'`), and image remote patterns; removed `ignoreDuringBuilds` and `ignoreBuildErrors`.
- Wired `LiveTryOnButton` into `HowItSitsAid` and `ProductPurchasePanel`; fixed search pagination beyond page 3 (`list-products-page.ts`, `product-search.ts`), multi-axis variant selection (`product-purchase-panel.tsx`), and conditional certified/material badges.
- Resolved all 20+ TypeScript errors and 71 ESLint errors; added `tests/phase1-core.test.ts` (8/8 passing).

## [Phase Zero] — 2026-12-13
### Added
- Created baseline engineering documentation in `docs/`:
  - `VIDYORA_AUDIT.md`
  - `VIDYORA_IMPLEMENTATION_PLAN.md`
  - `VIDYORA_FEATURE_TRACKER.md`
  - `VIDYORA_ARCHITECTURE.md`
  - `VIDYORA_TEST_REPORT.md`
  - `VIDYORA_CHANGELOG.md`
