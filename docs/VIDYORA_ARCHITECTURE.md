# VIDYORA — System Architecture (`VIDYORA_ARCHITECTURE.md`)

## 1. Technology Stack
- **Framework:** Next.js 15.3.3 (App Router, Server Components, Server Actions, Route Handlers)
- **Language:** TypeScript 5.8, React 19.1
- **Styling & UI:** Tailwind CSS v4 (`app/globals.css`), Radix UI primitives (`components/ui/*`), Lucide icons
- **Database & ORM:** PostgreSQL + Prisma 6.8 (`prisma/schema.prisma`)
- **Authentication:** NextAuth v5 beta (`lib/auth.ts`, `lib/auth.config.ts`) with JWT strategy + PrismaAdapter, Credentials (email/password) & Google OAuth, edge `middleware.ts` RBAC
- **Payments:** Razorpay Orders, Checkout Verification, HMAC-SHA256 Webhooks (`lib/payments/*`, `app/api/payments/*`)
- **Storage:** S3-compatible (AWS S3 / Cloudflare R2) with local `public/uploads/` fallback (`lib/storage/index.ts`, `app/uploads/[...path]/route.ts`)
- **AI & AR:** OpenAI / Gemini Vision (`lib/ai/product-vision.ts`), MediaPipe `@mediapipe/tasks-vision` + Three.js (`components/products/live-try-on.tsx`, `components/ar/*`)
- **Communications:** Nodemailer SMTP (`lib/email/*`), MSG91 / Twilio SMS (`lib/sms/send-sms.ts`), In-Memory SSE Realtime Hub for Support Chat (`lib/support-chat/realtime-hub.ts`)
- **Maps & Shipping:** Google Maps Geocoding/Distance/Places (`lib/google/*`), Shiprocket live AWB tracking (`lib/shipping/courier-tracking.ts`)

## 2. Directory Layout
- `app/(storefront)/` — Public storefront, PLP, PDP, cart, checkout, customer account, orders, policy pages
- `app/(auth)/` — Login, register, seller registration, password reset, email verification, impersonation handoff
- `app/seller/` — Multi-vendor Seller Central (products, inventory, orders, packing slips, returns, KYC, payouts, analytics)
- `app/admin/` — Super Admin control panel (moderation, orders/SLA, payouts, CMS homepage/mega-menu/blog, email campaigns, support chat)
- `app/api/` — Payment verify/webhook, search suggest, reviews, support-chat SSE, cron jobs, NextAuth handler
- `actions/` — Server Actions grouped by domain (`account`, `address`, `admin`, `auth`, `cart`, `content`, `maps`, `orders`, `products`, `reviews`, `seller`, `storefront`, `support`, `wishlist`)
- `lib/` — Domain services, Prisma singleton, validations (Zod), tax/commission/payout calculators, SEO structured data
- `components/` — Reusable UI primitives (`ui/`), shared dialogs/toasts (`shared/`), domain components (`storefront/`, `products/`, `ar/`, `cart/`, `checkout/`, `orders/`, `seller/`, `admin/`)

## 3. Core Data & Financial Flow
1. **Cart & Guest Session:** `Cart` keyed by `userId` or HTTP-only `guestToken` cookie (`lib/cart/cart-session.ts`).
2. **Checkout & Stock Holds:** `createOrder` validates cart items, shipping/GST (`lib/tax/jewellery-gst.ts`), and coupons (`lib/coupons/coupon-utils.ts`). For Razorpay, creates a `CheckoutStockHold` incrementing `ProductVariant.reservedStock` with a 30-minute TTL (`lib/orders/checkout-stock-hold.ts`).
3. **Payment Fulfillment:** `confirmRazorpayOrder` / `/api/payments/verify` / `/api/payments/webhook` verify Razorpay HMAC signature and invoke `fulfillRazorpayCheckout` guarded by PostgreSQL advisory locks (`pg_advisory_xact_lock`) + `ProcessedWebhook` + `Payment.transactionId` uniqueness.
4. **Order Fulfillment & Seller Earnings:** Multi-vendor orders store `sellerId` on each `OrderItem` and `Shipment`. `recordEarningsForOrder` (`lib/payouts/record-earnings.ts`) calculates per-category/per-seller commissions into `SellerEarning`, later batched into `SellerPayout` with UTR tracking.
