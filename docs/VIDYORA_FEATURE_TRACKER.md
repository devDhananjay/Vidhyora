# VIDYORA — Persistent Feature Tracker (`VIDYORA_FEATURE_TRACKER.md`)

Updated continuously after each phase/milestone so progress persists across sessions.

| ID | Phase | Feature / Module | Priority | Status | Notes / Files |
|---|---|---|---|---|---|
| P1-01 | Phase 1 | Fix Guest Checkout Account/Cart/Address Hijacking | P0 | Done | `actions/orders/create-order.ts`, `lib/checkout/guest-user.ts` |
| P1-02 | Phase 1 | Secure Private Uploads (`kyc/`, `support-chat/`) | P0 | Done | `app/uploads/[...path]/route.ts`, `lib/storage/index.ts`, `lib/support-chat/auth-cookie.ts` |
| P1-03 | Phase 1 | Fix Multi-Seller Order Isolation & Atomic Status Updates | P0 | Done | `actions/seller/manage-orders.ts` |
| P1-04 | Phase 1 | Fix Stale JWT `isActive`/Role, OAuth Linking & OTP Guard | P0 | Done | `lib/auth.ts`, `lib/auth.config.ts`, `lib/auth/otp-config.ts` |
| P1-05 | Phase 1 | Enforce Seller Approval Gate & Rejected Seller Lock | P0 | Done | `actions/seller/manage-products.ts`, `actions/admin/manage-sellers.ts`, `lib/products/product-query.ts`, `lib/products/homepage-products.ts`, `app/(storefront)/products/[slug]/page.tsx` |
| P1-06 | Phase 1 | Fix IDORs (`releaseCheckoutHold`, `getUserReviews`, `unsubscribeProductAlert`) | P0 | Done | `actions/orders/release-checkout-hold.ts`, `actions/reviews/get-reviews.ts`, `actions/products/product-alerts.ts` |
| P1-07 | Phase 1 | Validate `addToCart` Variant Ownership, Payment Verify Schema & Review/Return URLs | P0 | Done | `actions/cart/add-to-cart.ts`, `app/api/payments/verify/route.ts`, `lib/validations/review.ts`, `lib/validations/return.ts`, `actions/reviews/create-review.ts` |
| P1-08 | Phase 1 | Atomic Stock Reservation/Decrement & Inventory Floor Guards | P0 | Done | `lib/orders/checkout-stock-hold.ts`, `lib/orders/place-order.ts`, `actions/*/manage-inventory.ts` |
| P1-09 | Phase 1 | Deterministic Razorpay Checkout Snapshot, Timing-Safe Signature, Idempotent COD/Webhook/Cancel/Refund & Payout Lock | P0 | Done | `lib/payments/*`, `actions/orders/*`, `actions/admin/manage-orders.ts`, `actions/admin/manage-returns.ts`, `actions/admin/manage-payouts.ts` |
| P1-10 | Phase 1 | Fix Return Eligibility (`deliveredAt`), Partial Returns & Prorated Coupon Refunds | P0 | Done | `actions/orders/return-request.ts`, `actions/admin/manage-returns.ts` |
| P1-11 | Phase 1 | Fix `Permissions-Policy`, CSP for MediaPipe, Image Remote Config & CSV Injection | P0 | Done | `next.config.ts`, `actions/*/export-analytics-csv.ts` |
| P1-12 | Phase 1 | Wire `LiveTryOnButton` to PDP, Fix Search Pagination, Multi-Axis Variant Selection & Material Accuracy | P0 | Done | `components/products/*`, `lib/products/list-products-page.ts`, `lib/search/product-search.ts` |
| P1-13 | Phase 1 | Resolve All TypeScript & ESLint Errors + Enable Clean Checks + Add Automated Tests | P0 | Done | `eslint.config.mjs`, `next.config.ts`, `tests/phase1-core.test.ts` |
| P2-01 | Phase 2 | UI/UX, Accessibility, Mobile Carousel & Drawer Polish | P1 | Done | `app/globals.css`, `components/storefront/*`, `components/products/*` |
| P2-02 | Phase 2 | Intelligent Search (Hinglish/NL, History, Trending, Zero-Result, Highlighting, Facet Optimization) | P1 | Done | `lib/search/nl-parser.ts`, `lib/search/recent-searches.ts`, `lib/products/product-facets.ts`, `app/api/search/suggest/route.ts`, `app/(storefront)/search/page.tsx` |
| P2-03 | Phase 2 | PLP Quick Preview, Compare Products, Bestseller Indicators & Landing Collections | P1 | Done | `app/api/products/quick-view/route.ts`, `components/products/quick-view-dialog.tsx`, `components/products/compare-context.tsx`, `components/products/compare-tray.tsx`, `components/products/product-card.tsx`, `app/(storefront)/compare/page.tsx`, `lib/catalog/collections.ts` |
| P2-04 | Phase 2 | PDP Q&A, Seller Review Responses & In-App Notification Center + Account Privacy/Deletion | P1 | Done | `prisma/schema.prisma`, `prisma/migrations/20261213_vidyora_platform_expansion/migration.sql`, `actions/products/product-questions.ts`, `actions/seller/reply-review.ts`, `actions/reviews/report-content.ts`, `actions/notifications/manage-notifications.ts`, `actions/account/request-deletion.ts`, `components/notifications/notification-bell.tsx`, `components/products/product-qa.tsx`, `app/(storefront)/account/*` |
| P3-01 | Phase 3 | Vidyora AI Stylist (`/ai-stylist`) | P2 | Done | `lib/ai/stylist-engine.ts`, `actions/stylist/stylist-actions.ts`, `components/stylist/ai-stylist-studio.tsx`, `app/(storefront)/ai-stylist/page.tsx` |
| P3-02 | Phase 3 | Vidyora Mirror Dedicated Virtual Try-On (`/virtual-try-on`) & Seller Asset Calibration | P2 | Done | `actions/seller/tryon-calibration.ts`, `components/tryon/vidyora-mirror-studio.tsx`, `app/(storefront)/virtual-try-on/page.tsx` |
| P3-03 | Phase 3 | Visual Product Search (Image/Camera Search) | P2 | Done | `actions/search/visual-search.ts`, `components/search/visual-search-client.tsx`, `app/(storefront)/visual-search/page.tsx`, search bar camera icon |
| P3-04 | Phase 3 | Shop the Look (`/looks`) | P2 | Done | `actions/looks/manage-looks.ts`, `components/looks/shop-the-look-client.tsx`, `app/(storefront)/looks/page.tsx` |
| P3-05 | Phase 3 | Smart Gift Finder (`/gift-finder`) | P2 | Done | `actions/gift/find-gifts.ts`, `components/gift/gift-finder-client.tsx`, `app/(storefront)/gift-finder/page.tsx` |
| P3-06 | Phase 3 | Vidyora Jewellery Studio Free Tools (`/tools/*`) | P2 | Done | `lib/tools/jewellery-tools.ts`, `components/tools/jewellery-tool-runner.tsx`, `app/(storefront)/tools/page.tsx`, `app/(storefront)/tools/[slug]/page.tsx` |
| P3-07 | Phase 3 | Digital Jewellery Box (`/account/jewellery-box`) | P2 | Done | `actions/account/jewellery-box.ts`, `components/account/jewellery-box-client.tsx`, `app/(storefront)/account/jewellery-box/page.tsx` |
| P4-01 | Phase 4 | Loyalty, Rewards Ledger, Membership Tiers, Referrals, Community Looks & Alerts Center | P2 | Done | `lib/loyalty/loyalty-engine.ts`, `actions/account/loyalty.ts`, `actions/admin/loyalty-config.ts`, `actions/community/manage-looks.ts`, `app/(storefront)/account/rewards/page.tsx`, `app/(storefront)/account/alerts/page.tsx`, `app/(storefront)/community/page.tsx`, `app/admin/loyalty/page.tsx` |
| P5-01 | Phase 5 | Vidyora Bridal Studio (`/bridal-studio`) | P3 | Done | `actions/bridal/bridal-studio.ts`, `components/bridal/bridal-studio-client.tsx`, `app/(storefront)/bridal-studio/page.tsx` |
| P5-02 | Phase 5 | Vidyora Reels (`/reels`) | P3 | Done | `actions/reels/manage-reels.ts`, `components/reels/reels-feed-client.tsx`, `app/(storefront)/reels/page.tsx` |
| P5-03 | Phase 5 | Personalized Jewellery Builder | P3 | Done | `actions/products/customization.ts`, `components/products/custom-jewellery-builder.tsx`, `app/(storefront)/products/[slug]/page.tsx` |
| P5-04 | Phase 5 | Enterprise Seller & Super Admin Expansion (Bulk Import, Staff Roles, Campaigns, Feature Flags, Audit Logs) | P2 | Done | `actions/seller/bulk-import.ts`, `actions/seller/staff.ts`, `actions/admin/operations.ts`, `app/seller/products/import/page.tsx`, `app/seller/staff/page.tsx`, `app/admin/operations/page.tsx`, `components/dashboard/dashboard-shell.tsx` |
| P6-01 | Phase 6 | PWA Manifest, Service Worker, Offline Page & Final Verification | P1 | Done | `app/manifest.ts`, `public/sw.js`, `components/pwa/sw-register.tsx`, `app/(storefront)/offline/page.tsx`, `app/layout.tsx`, `tests/phase5-marketplace.test.ts`, `tests/phase6-pwa-security.test.ts` (live DB E2E & Lighthouse pending live Postgres start) |

## Master checklist re-review · 13 December 2026

See the [implementation review](VIDYORA_IMPLEMENTATION_REVIEW.md) for current acceptance status, verified checks and release blockers. The earlier “Done” entries record phase delivery. Master checklist acceptance is still open for modules with partial scope, missing local persistence or unverified provider workflows.

## Search discovery follow-up · 13 December 2026

| Checklist | Local implementation | Deployment acceptance |
|---|---|---|
| §5 Analytics-based trending searches | Mobile and desktop suggestions rank approved catalogue search topics from seven days of successful search activity. A topic needs at least three recorded events. Free-text queries and visitor identifiers are excluded from stored trend data. Cold-start chips use the “Suggested searches” label. | Requires the existing `SearchEvent` table from the expansion migration and sufficient activity after release. |
| §10 Visual product search | Photo upload and camera matching use colour, edge and contrast embeddings from catalogue images. Results respect price, category and available stock. A scheduled refresh can pick up image changes and re-index same-URL images. | Apply the [additive embedding migration](../prisma/migrations/20261213_visual_search_embeddings/migration.sql) and schedule authenticated `POST /api/cron/visual-search-index` using `CRON_SECRET`. Initial batches must populate the index. This implementation uses a lightweight image descriptor and one reference image per product. Photo-match accuracy across real customer photos needs catalogue QA. |

Local verification covered mobile trending chips, suppression of free-text entries, repeated-visit deduplication, photo ranking, available-stock and price filters, scheduled refresh after a catalogue image changed, and migration replay with cascading product deletion. All 28 automated tests passed.

## Cart pricing follow-up

| Checklist | Local implementation | Rollout status |
|---|---|---|
| §§11, 17 Complete curated sets | Checkout carries the server-confirmed set offer through the cart and order. Removing or saving a piece makes the offer ineligible while the set is incomplete. Swaps retain ordinary item pricing. | Prod schema + `3503e32` app deployed. Live Razorpay acceptance (sandbox success/failure/webhook) still open. |
| §§15, 17 Personalized jewellery | The per-unit crafting fee appears in cart and checkout. Separate engravings on the same SKU keep separate records through order creation. Packing slips show the recorded request. | [cart migration](../prisma/migrations/20261214_cart_offer_pricing/migration.sql) applied on prod with `3503e32`. |

Local checks covered the mobile cart-to-checkout journey, exact set discount allocation, separate engravings and pricing, shared stock across lines, and order persistence in an isolated PostgreSQL transaction. Razorpay sandbox retry, delayed webhooks and reconciliation remain open.

## Production release · 13 December 2026

Release `vidyora-20261213T044554Z` deployed the mobile storefront refresh, Search Trending, Visual Search and both cart pricing fixes. PostgreSQL backups were verified before cutover. The two new migrations applied, all 23 existing cart rows remained, and all 47 eligible catalogue images were indexed. The authenticated image refresh runs every five minutes. The upload directory stayed in place on the production host and public image access was verified after restoring the application directory's original permissions.

Public 390px browser checks passed for home, catalogue, Shop the Look, cart and Visual Search, including search, filter and photo matching interactions. AI Stylist, Mirror, Bridal Studio, Reels, Gift Finder and Tools returned HTTP 200. Production verification exercised the storefront without placing an order or making a payment.

## Rewards and campaign follow-up · 13 December 2026

- Checkout supports a signed-in shopper's eligible points, limited by the existing 25% rule. The wallet amount is held with stock during online payment, restored on an unused hold, recorded once on fulfillment, and restored on cancellation or full return. Coupon and points discounts are mutually exclusive. A late payment queued for refund cannot be converted into an order by a later retry.
- Scheduled coupon windows now apply to the public offers list and server-side checkout validation. Campaigns without coupons appear as announcements on the offers page during their active window. Admin entry uses IST.
- Isolated PostgreSQL verification used mocked Razorpay responses for successful fulfillment, repeated confirmations, released holds, a late refund decision, and cancellation. No gateway payment was made. The scheduled coupon was exercised before, within and after its window.
- The production dependency lockfile remediation reduces the npm runtime audit from 38 findings to 15. The remaining 14 high and 1 moderate findings require further compatibility review. Separate Razorpay sandbox credentials are not configured on production.

## Mobile media and rewards production release

Build `KbyOM9tXjbjh2Za-E6JQu` deployed mobile banner and video sizing, the Help and Santa launcher stack, rewards redemption, scheduled campaign windows, and compatible dependency updates. The production search routes were verified, and the checkout-hold and image-index jobs responded successfully. Existing production carts and uploads were preserved.

Live browser checks at 320, 390 and 430 pixels verified two banner images, one banner video, a 44-pixel Help launcher and a 6-pixel Santa gap. The signed-in rewards control and summary passed in isolated browser QA. External Razorpay sandbox verification remains pending. The runtime dependency audit returned 0 critical, 14 high and 1 moderate findings.

The subsequent homepage release `I3Tsj0XagCR1c7v_dzlZh` standardizes mobile banner images and video on a shared 16:9 frame. Live checks at 320, 390 and 430 pixels confirmed equal media and carousel heights through all three published slides. Desktop cover framing was verified at 1440 pixels.
