# Vidyora AI seller workflow audit

14 December 2026 · India

[Vidyora AI production](https://vidyora.co.in/vidyora-ai/) is reachable. It serves a signed-out app shell and redirects to the canonical Vidyora storefront login. Production catalogue API access returned HTTP 401 when signed out. I used a staging test account and isolated local test databases for authenticated and destructive test cases. Source is available in this Cursor workspace under `seller-ai/`. The existing private staging credential file is `seller-ai/data/staging-review-login.txt`. Keep it local. Production catalogue, storefront, remote listings and billing were untouched during this audit.

The app already supports a photo-to-draft path, a master catalogue, marketplace template versions, export validation, and SKU-level QC tracking. Fix first-run sign-in and the review step before adding more navigation or promising one-click publishing. A seller should always see the next action that gets the current product closer to a channel-ready file.

## Verified evidence

| Check | Result |
| --- | --- |
| Production HTTPS / sign-in | Shell and health HTTP 200. Browser reached Vidyora login. Signed-out private catalogue returned 401. Signed-in production storefront handoff was outside this audit. |
| Authenticated staging | Existing demo credentials succeeded through the supported login API. Authenticated Chromium rendered the workspace. Dashboard, catalogue, templates and jobs returned 200. One product plus Myntra and Meesho template records were visible. The signed-out staging UI sent the browser to the storefront. Production app.js matched local source by hash, while staging served a different hash, so the staging observations apply to that deployed build. |
| Mobile layout | No document-level horizontal overflow on dashboard at 320, 390, 768, or 1440 px. At 390 px the dashboard heading starts about 411 px down. Workspace navigation exposes 22 links. The photo drawer received initial focus and closed on Escape. Tabbing left the dialog DOM on 3 of 15 tab presses in headless Chromium. Test browsers and assistive technology to distinguish browser-chrome cycling from focus moving to background controls. |
| Automated tests | 44 Python tests passed. The repository Chromium smoke failed on a changed Category label value. After targeting the separate Type field in a disposable test copy, the one-checkbox approval expectation also failed. Treat full browser regression coverage as incomplete. |
| Tenancy and request protection | A second synthetic tenant got 404 for the first tenant's product and an empty catalogue. A local mutating request without the expected action header got 403. The staging session cookie had Secure, HttpOnly, SameSite=Lax and the staging path. Existing tests cover templates, jobs, account closure and QC isolation. This was a scoped defensive review. |
| Duplicate/import edges | Duplicate SKU and invalid SKU were skipped with row-specific reasons. The first duplicate was retained. Import UI supports sheet, header, first row and a SKU-column override. Other attributes are inferred by aliases. A synthetic XLSX catalogue with seven rows and three master category types passed the parser. |
| Image and AI recovery | Unreadable PNG was skipped with an actionable format error. Automated tests covered repeated photo requests, quota exhaustion without orphan drafts, provider normalization, interrupted worker recovery, and queue controls. |
| Workbook fidelity | Read-only parse of the existing local Flipkart ring XLS (11 sheets), Myntra ring XLSX (three sheets), and Meesho blank reference (five sheets). Native XLS and XLSX preservation passed their automated fixture tests. Final acceptance remains category and account specific. |
| Billing and email | Mock-based billing coverage passed. Earlier production evidence established live cancellation callback delivery with no charge. Successful live payment activation remains unverified. Staging advertises email link flows as unavailable. |

## Bug and usability report

| ID | Severity | Evidence and seller consequence | Fix and verification |
| --- | --- | --- | --- |
| VAI-01 | High | Fresh staging URL reached storefront `/login` even though staging advertises standalone workspace login. Source calls `render()` for the initial workspace 401 before capabilities are loaded. Existing staging credentials pass the supported API. | Resolve capability and workspace state before navigation. Fresh staging visit stays in staging and a deep link resumes after login. |
| VAI-02 | High | Master approval rejects all populated unverified optional suggestions. Photo analysis can add many suggestions. After confirming Name on a synthetic shirt, Approve returned HTTP 400 and listed 17 fields to review or clear. The browser smoke's former confirm-name-and-approve path no longer completes. | Show a linked checklist of hard blockers and a safe way to leave optional suggestions out of approval and export. Preserve verified attributes and conflicts. |
| VAI-03 | High | Code fills typical HSN, GST, origin, warranty, generic compliance text, manufacturer and packer defaults. These are suggestions, and the exporter requires verified values, but confirming a suggested value can turn an assumption into a listing claim. The photo drawer also says GST stays blank. | Keep evidence-sensitive facts out of photo-driven defaults. Collect seller or document evidence and show its source and unit before confirmation. Require tests for gold-colour, anti-tarnish, ring sizing and electronics warranties. |
| VAI-04 | Medium | Photo drawer renders inputs chiefly for values already suggested. The quick-check chip handler returns silently if the missing field has no corresponding input. Studio has a separate answer path. | Render editable controls for missing quick-check fields and save the answer to the same draft. Verify a missing ring size persists on refresh. |
| VAI-05 | High for bulk sellers | Single 10,000-row CSV returned 400. Imports run synchronously with a 3,000-row advertised limit per selected sheet, mapping export is capped at 500 selected SKUs per batch, and standard AI enqueue accepts 50 products at a time. | Add resumable imports and batch planning with clear limits, row-level error artifacts and retry. Respect stricter marketplace-specific caps. |
| VAI-06 | Medium | Existing catalogue import maps most columns by aliases; the UI exposes sheet/header/first-row and SKU controls. Duplicate policy skips the row, so a seller cannot use this path to correct an existing SKU. | Show header-to-field mapping, unknown columns, per-row diffs, explicit skip/update, and versioned writes. |
| VAI-07 | Medium | 22 desktop nav items also compete on mobile. Related steps are split across launch, templates, export centre, history, and seller-panel uploads. | Keep the most common seller tasks in the primary nav. Give each listing or batch a resume action and show progress on one screen. |
| VAI-08 | Medium | Public, stable-name JS/CSS/fonts return private no-store. The three largest app modules/styles total about 235 KB uncompressed before fonts. | Fingerprint static assets and cache immutable versions. Keep private data uncached. Validate deployment rollback with both versions reachable. |
| VAI-09 | Medium | Deep-page latency was roughly 20x the first page locally. Query matches scan names/SKUs and list uses OFFSET. | Profile query/sort behavior with realistic data and introduce cursor pagination or an index that matches measured access patterns. |
| VAI-10 | Medium | Standard browser CI uses outdated labels and approval assumptions. The homepage's async bootstrap race was outside the local development-only SSO smoke. | Add real HTTPS staging bootstrap and first-listing scenarios to CI. Assert actual responses and state as well as labels. |
| VAI-11 | High for commercial release | Email verification and recovery lack verified sender delivery. A standalone account can be hard to recover. | Verify SMTP credentials and one delivery, then test signup, invitation, expired link and recovery across roles. |

## Live vision spot check

Three existing listing photos were analysed through the configured staging Gemini provider from the local source, with no text hints or linked seller accounts. The calls took 5.17–6.66s each. All returned the jewellery master category and a usable product title. The ring and earrings returned the expected subtype. The pendant was titled as a turtle pendant necklace but returned **Necklace** as the structured subtype. Confirm the destination template explicitly where the seller needs a pendant category. Two responses included a country-of-origin field sourced from the image. Treat it as unverified until supported by a readable label or seller evidence. No measurements or composition were certified. The app also supplied additional category defaults.

This sample establishes that the configured provider responded to three actual jewellery images. There are too few samples to estimate accuracy, and fashion/electronics vision, keywords, and multi-image ambiguity remain unmeasured. Build a labelled QA set of at least 30 items per priority category, including off-angle, poor lighting and multi-product cases. Track top-one type accuracy, seller correction rate, supported attribute accuracy, unsafe factual claims, retry recovery and time to draft. Check tags and product claims independently of title readability.

## Marketplace readiness

| Channel | Recommended path and readiness gate |
| --- | --- |
| Amazon India | Use Seller Central category spreadsheet for portal upload. For APIs, fetch current seller/store Product Type Definitions and use Listings Items or JSON_LISTINGS_FEED. Distinguish matching an ASIN from creating a new catalogue item, required product identifiers and exceptions. Save the feed result and confirmed listing status. A local Amazon workbook example is synthetic. [Amazon Listings guide](https://developer-docs.amazon.com/sp-api/docs/building-listings-management-workflows-guide) · [Amazon India bulk upload](https://www.youtube.com/watch?v=Yfp5sWG4Qlk) |
| Flipkart | Reuse the local category XLS reference for fidelity tests. Confirm the account/category template in the seller panel. For API listing, the official V3 operation can overwrite an existing SKU. Preview existing values, validate FSN/category/package data and require a deliberate create/update decision. Developer Access is separate from seller login. [Listing API](https://seller.flipkart.com/api-docs/listing-api-docs/LMAPIRef.html) · [Developer Access](https://seller.flipkart.com/api-docs/FMSAPI.html) |
| Myntra | Use current DIY category workbook. Follow task, style QC, seller approval and shopper visibility for each SKU. The documented Listing Submission API specifies fewer than 20 rows per file and returns a task ID. Account-specific rights need verification. For the ring pilot collect actual inner circumference and label evidence corresponding to the current workbook. [Myntra MMIP listing APIs](https://mmip.myntrainfo.com/documentation/whats-new) |
| Meesho | Download the current category template from Supplier Panel, honour required columns and dropdowns, and follow supplier instructions for image links and QC correction. The blank local workbook is a reference derived from existing data. Get a current supplier download and test acceptance for one real category before scaling. [Bulk upload](https://supplier.int.meeshogcp.in/learning-hub/lessons/how-to-list-your-catalogs-using-bulk-uploads) · [QC workflow](https://supplier.int.meeshogcp.in/learning-hub/lessons/how-to-find-and-fix-qc-errors) |

Maintain metadata per account and category for template revision, effective date, delivery mode, prior acceptance evidence and remote reference. Mark file generated, submitted, QC passed and live as distinct states. For storefront visibility verify each SKU with the official seller panel or API and shopper-facing evidence.

## Competitor comparison

| Product | Documented strength | Design implication for Vidyora AI |
| --- | --- | --- |
| Sellbrite | Guided product-to-channel workflow, category mapping, reusable templates and recipes. [Listing workflow](https://support.sellbrite.com/en/articles/3367216-create-marketpalce-listings-from-sellbrite) · [Templates](https://support.sellbrite.com/en/articles/3367215-get-started-with-templates-and-recipes) | Let the seller choose a channel from each product/batch and reuse reviewed category mappings. |
| LitCommerce | Channel rules and default templates, bulk updates and channel activity. [Template rules](https://help.litcommerce.com/marketplace-integration/app-features/templates-and-template-rules) · [Channel activities](https://help.litcommerce.com/marketplace-integration/setup-and-navigation/navigation/managing-the-sales-channel) | Use scoped defaults, bulk apply with preview, and retain the mapping revision of each export. |
| Akeneo | Completeness by family, channel and locale, with variants inheriting common data. [Product completeness](https://help.akeneo.com/serenity-your-first-steps-with-akeneo/serenity-understand-product-completeness) · [Variant families](https://help.akeneo.com/30-serenity-manage-your-families-and-variant-families) | Show what the seller has to supply by category and channel. Keep colour/size variants aligned with their parent. |
| Unicommerce | India-focused order, warehouse and seller integrations across the four target channels. Provider capabilities vary by connector. [Integration directory](https://unicommerce.com/integrations/) | Prioritize dependable catalogue intake and rejection recovery. Add approved connector integrations where they save repeated seller work. |

Vendor documentation was reviewed. Competitor products were not operated from an authenticated account. The proposed differentiator is a shorter path for an Indian seller from photos and old Excel files to a validated listing, with evidence behind fields marketplaces reject.

## Performance baseline and scale plan

| Scenario | Measured result |
| --- | --- |
| Production signed-out flow | Two Chromium samples showed roughly 146–1,149 ms TTFB and 498–1,558 ms navigation load timing on the final login page. About 773 KB of resource transfer was reported on that login page. These are directional single-device observations spanning the storefront redirect, without a controlled Lighthouse run or user percentile metrics. |
| Staging authenticated APIs | Single requests to dashboard, products, templates and jobs took about 33–85 ms over this local connection with one product in staging. |
| Local CSV import | 1,000 rows in 0.19s. 10,000 in one file rejected. Three chunks of about 3,000 rows completed in about 0.58–0.67s each and the isolated catalogue reached 10,000 products. |
| Local catalogue at 10,000 | Median of seven requests was 5.9 ms on page 1, 117.9 ms on page 400, 32.1 ms for a matching name search and 4.8 ms for dashboard. |
| Local master XLSX export at 10,000 | Median of three requests was 2.50s. The workbook was about 928 KB and included the attribute-evidence sheet. |

The local Flask test client exercises SQLite on one machine with a narrow text fixture. Real loads include concurrency, images, variants, retries, external API latency and queue delay. Start with metrics for API p50/p95, queue age, retries, error rate, provider costs and time to first successful export. Pilot a resumable 10k row import with 10 active reviewers. Plan storage migration when concurrent writes, restore time or horizontal workers warrant it. Test restore plus worker interruption before launch promises.

## Use cases and acceptance gates

| Use case | Test outcome or next acceptance gate |
| --- | --- |
| New seller | Staging bootstrap and review defects need fixes. At least four of five first-time sellers should download their first sample listing without assistance. |
| 1k–10k bulk seller | 10k local storage and export passed. One-file import is blocked. Require resumable 10k import, error download and crash/retry with zero duplicate successful rows. |
| Four-channel seller | Channel UI and template/QC functions exist. Run one reviewed SKU through preview and real category acceptance per channel. A QC pass alone does not imply visibility. |
| Fashion variants | Automated variant generation and export passed. Confirm parent/child mapping and inventory isolation in each selected marketplace template. |
| Jewellery | Keep dimensions, plating, metal, stone and care facts evidence-bound. Verify actual Myntra measurement and use size-specific example rows in the next controlled pilot. |
| Electronics | Synthetic master import used headphones. Test model, GTIN/exception, pack dimensions and category-specific compliance evidence against a current seller template. |
| Existing catalogue | Spreadsheet and duplicate handling passed. Existing-SKU correction needs a dry-run diff and guarded update. |
| Listing rejection | Automated SKU-scoped QC and preservation of prior evidence passed. Verify the next UI smoke against an actual redacted seller QC report. |
| Agency | Two-tenant read isolation passed locally and role/workspace tests passed. Add a full owner/editor matrix, workspace switching tests, and agency client access controls. |
| AI failure | Automated tests cover retry, stale outcomes, interruption, pause and quota. Validate visible retry, retained images, idempotency and no duplicate charged usage on staging. |

## Demo materials

The [demo fixtures](demo-fixtures.zip) include seven synthetic products covering jewellery, fashion and headphones, four simulated marketplace template workbooks, duplicate and invalid cases, synthetic QC and 1k/10k CSV inputs. They can be imported into a fresh local demo workspace. They contain no seller credentials or real SKUs. The simulated marketplace files exercise mapping only. Current upload-qualified category templates come from the corresponding seller account.

To try the pack with a throwaway local account, open a terminal from the workspace with no production environment loaded. The owner command prompts for a private demo password. Use the same isolated database for the web and worker processes.

```sh
cd seller-ai
VIDYORA_AUDIT_DEMO_DIR="$(mktemp -d)"
export SELLER_AI_DB="$VIDYORA_AUDIT_DEMO_DIR/catalogue.sqlite3"
export SELLER_AI_PROVIDERS=development
export SELLER_AI_PREFIX=/vidyora-ai
export SELLER_AI_SECURE_COOKIE=0
.venv/bin/python -m flask --app seller_ai.app create-owner --email audit-demo@example.test --workspace 'Vidyora AI demo'
.venv/bin/python -m flask --app seller_ai.app run --host 127.0.0.1 --port 5076
```

Open `http://127.0.0.1:5076/vidyora-ai/`, sign in, and select **Bulk import → Preview workbook → Import into catalogue** using `demo-catalogue.xlsx` and its **Products** sheet.

Existing read-only references are `tmp-myntra/Myntra-Ring-Template.xlsx`, `tmp-flipkart/flipkart-ring-template.xls`, and `seller-ai/data/Meesho-Rings-Blank-Reference.xlsx`. For Amazon India, obtain the current category and store spreadsheet from Seller Central. Fresh per-category portal acceptance is an external release gate.

The [Cursor implementation brief](CURSOR-IMPLEMENTATION.md) includes acceptance criteria and explicit isolation of the jewellery storefront and production data.
