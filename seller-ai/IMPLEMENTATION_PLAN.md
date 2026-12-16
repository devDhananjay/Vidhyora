# Implementation plan and repository audit

## Isolation

The legacy Vidyora Next.js application uses Auth.js, Prisma and PostgreSQL. Jewellery AI starts in `actions/seller/ai-product-assist.ts` and uses `lib/ai/product-vision.ts`. Vidyora AI has its own Flask frontend and API, worker, data, assets and environment inside `seller-ai/`. Its URL prefix is independent from the existing `/seller` dashboard. Existing shared files require no changes for local use.

For hosting at the same domain, the only expected integration is an approved reverse-proxy route forwarding `/vidyora-ai` to the isolated service. A separate domain can serve the same build. Hosting approval, production data and existing credentials remain outside local development.

## Delivery checklist

- [x] Isolated Git branch, standalone application and database migrations.
- [x] Vidyora brand and independent frontend/API.
- [x] Product intake, structured observations, dynamic category forms, catalogue review and export.
- [x] Seller-template mapping, local validation and preserved XLSX package export.
- [x] Variants, PDF sources, content drafts and image management.
- [x] Workspace access, plan controls, test checkout integration and platform management.
- [x] Report-based trends and price/stock reconciliation.
- [ ] Verify live AI, mail and hosted Razorpay Test Mode callbacks with dedicated credentials.
- [ ] Qualify real seller-panel upload acceptance and legacy template rendering per marketplace.
- [ ] Add authorized marketplace connectors and production infrastructure following approval.
