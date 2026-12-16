# Development status

Vidyora AI runs locally as a separate application. It uses Vidyora’s maroon and ivory palette, Montserrat and Bodoni Moda, and existing brand imagery. The web service, background worker, assets and SQLite database run independently of the jewellery application.

| Phase | Available locally | External verification and remaining work |
| --- | --- | --- |
| 1 · Product mapping | Workspace sign-in, photo-first “Add product with AI” drafts with reviewable name, category and evidence-supported attributes, image and folder/ZIP intake, dynamic forms, catalogue and Excel import/export, concurrent local analysis, workspace/job pause and resume, cancellation, in-app completion notifications and provider usage. | Live multimodal accuracy and confidence calibration, infrastructure load testing and horizontal coordination across hosts. |
| 2 · Marketplace workflows | Guided launch from an approved product for Flipkart, Myntra, Amazon India and Meesho. Category templates, versioned mappings, validation and previews, export history, XLSX, eligible XLSM and native BIFF8 XLS preservation with manual-paste fallback, official seller-panel handoff and SKU-level QC progress. | Seller-panel acceptance and confirmation of live visibility per category, and qualification of unsupported Excel rules or active content. |
| 3 · Catalogue management | Variants, source document attachment, PDF page import with optional local scan OCR, approved CDN image intake, revocable HTTPS image links, draft content in English/Hindi, and tenant-specific verified-correction mapping memory. | Live content accuracy and visual checks, commercial CDN deployment, OCR language coverage and low-resolution scan qualification. |
| 4 · Commercial workspace | Organization switching, invitations, mail-backed account verification and recovery, role controls, taxonomy administration, plans, seats, daily-job and credit limits, support, audit, data export and closure, sandbox checkout, backup and retention commands. | Live mail and Razorpay sandbox end-to-end verification, production billing/hosting authorization, recovery drills and multi-host storage. |
| 5 · Intelligence and automation | Seller reports, version-checked order snapshot reconciliation for master and variant stock, Amazon India validated batch publishing and seller-fulfilled stock updates, and Flipkart status, stock and price connectors. Live writes are disabled by default. | Authorized seller-account pilot, automatic order ingestion and cross-channel stock delivery, partner API contracts for direct Myntra and Meesho integration, and licensed trend feeds. |


Real local files were used read-only. The Flipkart-to-Myntra migration input yielded 39 unique SKUs. Myntra, Flipkart and Shopsy ring workbooks yielded 16 product rows each. Meesho ring samples yielded 15 actual product rows and skipped the example row.

The local review defaults to the labelled development adapter. OpenAI, Gemini and Anthropic transport requires a dedicated model and key. Seller-provided spreadsheet validation and generated files do not establish marketplace approval.

[Live release verification](LIVE_RELEASE.md) covers the isolated staging profile, secret setup, redacted provider probes and evidence that can only be produced by the authorized seller/account owner.
