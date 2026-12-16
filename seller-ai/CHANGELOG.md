# Changelog

## Photo-first product mapping

- Added “Add product with AI”: upload one to five photos, queue local analysis, review the suggested name and category, then apply them into the mapping studio.
- Jewellery photo drafts now suggest marketplace-ready listing details (type, metal, plating, colour, size, brand, HSN, descriptions, care and package contents) while leaving price, stock and GST for the seller.
- Photo drafts now map full marketplace listing packs across all taxonomy categories (fashion, footwear, bags, electronics, home, beauty, toys, sports, automotive, office, grocery, pets and tools), not only jewellery.
- Photo drafts are idempotent per request id, keep photos when analysis is paused, and do not leave empty catalogue rows when the daily job quota is exhausted.
- Extended Chromium smoke and unit coverage for the photo-draft path, including local jewellery photo classification labels.

## Vidyora AI local review

- Adopted the Vidyora name, palette, typography and existing campaign assets.
- Added versioned seller-template mapping, local listing validation, workbook-preserving generation, export history and ZIP download.
- Added grouped image intake, variants, PDF sources, catalogue bulk editing, image library and verified-fact content drafts.
- Added workspace/team, mail-backed account features, administrator taxonomy, plans and credits, support, audit and test-only Razorpay integration.
- Added seller report trends and preview/confirm inventory and price reconciliation.

## Initial local review

- Added the isolated catalogue, image uploads, dynamic field forms, provider adapters, persistent jobs and evidence-aware master import/export.

## Extended local review

- Added queue pause/resume, cooperative cancellation, concurrent analysis claims and job notifications.
- Added opt-in workspace correction memory, scanned PDF OCR, CDN intake and revocable public image previews.
- Added eligible XLSM preservation and an explicit manual legacy XLS handoff.
- Added authorized Amazon India and Flipkart connections, with live writes opt-in and locally tested through mocked responses.
- Added catalogue backup verification and access-retention commands.

## Seller portal and staging readiness

- Added checked native BIFF8 export plus explicit legacy workbook handoff.
- Added assisted seller-panel uploads and SKU-level QC evidence reconciliation.
- Added isolated staging configuration and redacted readiness checks for AI, SMTP, marketplace authorization, Razorpay Test Mode and signed webhook evidence.
