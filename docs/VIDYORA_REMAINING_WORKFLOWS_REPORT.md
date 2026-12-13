# VIDYORA storefront, admin and operations batch

13 December 2026. Implemented in the workspace with the existing Prisma, checkout, admin and customer account architecture.

| Brief section | Delivery |
|---|---|
| 36 | Outfit Matcher accepts garment colour and type, occasion, preferred finish, budget and personal style. It recommends real active SKUs with sellable stock and matching recorded finishes and links straight to the selected variant. |
| 39 | Gift Finder adds material and relationship choices, availability and price filters, variant-specific links, wishlisting and gift-packaged cart insertion. Dates filter estimated dispatch only. Delivery is still verified at the product-level PIN code checker. |
| 47 | The combo builder supports earrings, rings, necklaces, bracelets and pendants. Settings → Commerce controls the discount, maximum pieces and optional one-per-type restriction. The server validates the quoted subtotal, variant, seller and stock before an atomic cart update. Checkout reuses existing bundle pricing and gift packaging. Changes to the offer apply to newly added combos. |
| 48 | Comparison shows recorded material, finish, plating, stone, style, size, care, stock, warranty and approved customer ratings. Product columns follow the selected order. |
| 49 | Wishlist owners can add available saved variants to the bag and revoke a share even if the list has become empty. Revoked pages return 404 for fresh requests. Shared routes have private/no-store caching and no-referrer headers. Guest share tokens are cleared when those lists become account lists. |
| 50 | Super-admins publish consultation slots in IST. Signed-in customers can request, reschedule or cancel an appointment. Staff confirm bookings with manually provided Google Meet or Zoom links. The customer portal shows links to the booking owner. A scheduled authenticated job creates duplicate-safe in-app reminders. |
| 58, 60 | The super-admin SEO Command Center shows sitemap counts, duplicate effective metadata, images with missing saved alt text, generated-field counts and provider configuration. A TSV workflow previews up to 40 product edits, applies them atomically and stores an audit-backed restore. Restores stop if catalogue metadata changed after the batch. |
| 68 | Signed-in customers can download selected profile, address, preference, wishlist, order, review and alert data as a private JSON attachment. Authentication material and provider tokens are excluded. |
| 69 | `/api/health` exposes process liveness, and `/api/ready` checks database readiness and returns 503 if unavailable. Responses use no-store caching. |

## Deployment notes

Apply the additive [consultation migration](../prisma/migrations/20261214_consultation_slots/migration.sql) before enabling the new build on a target environment. It adds a slot table and optional columns on existing bridal consultations. The migration was applied and rerun on a disposable PostgreSQL database. Roll back the application binary if necessary and keep the additive database schema.

For consultation reminders, configure an internal scheduler to POST `/api/cron/consultation-reminders` regularly with the existing cron bearer secret. Staff publish slots and provide secure meeting links through the admin console. Customer consent and business approval still apply to any future email or SMS reminders. Staff revoke or rotate provider meeting links in the meeting account after cancellation where appropriate.

The SEO dashboard uses the existing feature-expansion AuditLog table. Google Search Console performance ingestion and scheduled Merchant account acceptance need provider access. A protected VIDYORA Test Mode key pair was verified and a gateway capture completed. See the seasonal and loyalty report for payment acceptance details. The [master tracker](IMPLEMENTATION_STATUS.md) lists the rest of the brief, including curated seasonal/gifting landing pages, gift cards, loyalty and AI/AR acceptance.

## Verification

- TypeScript and 51 automated tests passed. Lint reported zero errors and 34 existing warnings.
- Replaying the consultation migration succeeded. Concurrent reminder jobs created a single in-app notification for the same confirmed appointment.
- Chromium verified combo pricing and cart insertion, outfit and gift results, wishlist bulk add and share revocation, private data export and admin access, SEO preview/apply/restore, and consultation request, reschedule, confirmation and cancellation. The comparison changes passed TypeScript and automated tests.
- The local build and browser checks used synthetic data and localhost. No provider was contacted for payment or meeting creation.
