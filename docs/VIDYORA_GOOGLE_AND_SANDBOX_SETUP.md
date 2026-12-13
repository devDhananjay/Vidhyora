# VIDYORA growth integrations and payment acceptance

## Google Merchant Center

Admin → Merchant Catalogue lists live eligible offers and validation issues. Each feed request reads approved products and sellers, active categories and active SKUs. It writes a separate offer for each supported variant, with a link that opens the matching SKU, the current price, available stock after reservations, and the matching image where one is available. Overspecified or ambiguous variants and incomplete listings appear in diagnostics for correction. The feed reads a valid recorded GTIN where available and omits absent identifiers. [Google product data specification](https://support.google.com/merchants/answer/7052112)

The public feed is disabled by default. Review the diagnostics and deploy with `GOOGLE_MERCHANT_FEED_ENABLED=true` once the domain and rates have been configured. Register `https://vidyora.co.in/merchant-feed.xml` as a scheduled file source in the Merchant Center account. Enter verified India shipping and returns rules in that account. Google acceptance, scheduled fetch status, product disapprovals and account configuration require Merchant Center access. Disabling the feed flag makes the endpoint return 404.

## Search Console and analytics

Use `GOOGLE_SEARCH_CONSOLE_VERIFICATION` for the VIDYORA property if using HTML-tag verification. The existing sitemap index is at `/sitemap.xml`. Property ownership, sitemap submission, performance data and indexing reports need access to the VIDYORA Search Console account.

Configure `NEXT_PUBLIC_GA4_MEASUREMENT_ID` for the direct Google tag or use the existing Firebase measurement ID if one is configured. Set `NEXT_PUBLIC_GOOGLE_TAG_MANAGER_ID` to use a GTM container instead. These frontend variables are read at build time. In GTM, route the storefront event names to the VIDYORA analytics property only after analytics consent. Disable duplicate automatic page views and history-based or query-collecting enhanced measurement for this setup. The storefront emits page views without query strings, product views, primary product add-to-cart activity, checkout starts, confirmed browser purchases, and use of the new discovery and budget tools. It suppresses tracking on private account and admin routes. Advertising consent remains denied. [Google tag consent setup](https://developers.google.com/tag-platform/security/guides/consent)

Validate the deployed property or container in Tag Assistant and GA4 DebugView before using reports. Server-only webhook purchases, refunds and the wider engagement event list still need instrumentation and validation.

## Razorpay Test Mode

The VIDYORA server backup contained a working Razorpay Test Mode key pair. The development checkout configuration uses Live Mode, so the acceptance run supplied the protected Test Mode credentials in an isolated process. A public Test Mode preview needs a Razorpay dashboard webhook registration and its matching signing secret. The verification script refuses a Live Mode ID before contacting Razorpay.

Run `node --env-file=.env.test.local scripts/verify-razorpay-sandbox.mjs` to verify presence without printing secret values. Add `--verify-access` for a read-only Test Mode API request. For payment acceptance, configure the preview site and Test Mode webhook, then verify a test-card payment, stock reservation and release, repeated signed webhook delivery, payment failure/retry and a refund against that same test payment. No live keys, production order data or customer payment details are needed. [Razorpay Test Mode integration](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/)

## Local acceptance evidence

- Production-mode standalone build passed against disposable PostgreSQL fixtures. TypeScript and 46 automated tests passed. Lint returned zero errors and 34 pre-existing warnings.
- The fixture feed matched the selected SKU landing page for price, reserved-stock availability and structured data. Admin diagnostics were available to the local admin.
- Admin scheduling preserved a future publication time in IST. Drafts and future articles returned 404 and stayed out of the article sitemap. Released articles appeared in both the index and sitemap.
- Local signed webhook checks rejected an invalid signature, released a failed-payment stock hold once, identified the replay as a duplicate and created zero orders. A real provider Test Mode capture completed and was replayed locally using a separately generated signing secret. The production endpoint rejected an invalid signature, accepted a signed synthetic event and deduplicated its replay. No live payment was created. Fresh provider-origin webhook delivery remains open. A mixed order completed the ₹157.97 gateway payment and refund in Test Mode, with ₹200 of gift-card tender restored locally. The gift-card purchase itself was captured for ₹500 and partially refunded for ₹300. Razorpay rejected the remaining ₹200 with HTTP 400.
- Rollback uses the previous app release. No database migration is needed. Blog status and scheduling are stored in existing JSON fields. Before rolling back to a version that predates those controls, temporarily restrict the public blog routes and blog sitemap to preserve draft visibility. Keep the saved CMS data intact.
- Chromium, Firefox and WebKit passed the local HTTPS smoke suite for analytics consent and URL redaction, variant price and stock, Merchant XML, magazine visibility, face-shape options, quiz recommendations and budget CSV. Responsive route checks covered 320, 768 and 1440 pixels. Google tag setup was tested in the application with an isolated measurement ID. Account data ingestion and real-device/browser QA are still open.
