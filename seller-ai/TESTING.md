# Verification

From `seller-ai`:

```sh
.venv/bin/python -m unittest discover -s tests -v
node --input-type=module --check < seller_ai/ui/app.js
```

Local tests cover private sessions and cross-workspace access, uploads and duplicate images, queue processing and recovery, version conflicts, settings for provider fallback and retries, structured AI normalization, Excel/CSV import, workbook expansion limits, and text-safe Excel export. Category fixtures include shirt, saree, footwear, jewellery, headphones, mobile accessories, kitchenware, furniture, beauty and toys.

The in-place reference workbook check reads files using the import parser and reports counts. The 39-SKU mapping workbook returned 39 unique SKU rows. Populated Myntra, Flipkart XLS/XLSX and Shopsy XLS ring workbooks each returned 16 SKU rows. Meesho ring workbooks returned 15 SKU rows with image links and excluded the example row. Reference workbooks were inspected read-only. Actual marketplace upload acceptance and live provider accuracy require separate validation.

To run the Chromium workflow test, install a Chromium build for Playwright and run `node tests/browser-smoke.cjs` from `seller-ai`. Set `SELLER_AI_BROWSER_EXECUTABLE` if using a separately installed Chromium. The smoke test uses a fresh fixture database and checks sign-in, image upload, queued product analysis, approval, import, Excel download and mobile sizing.

Run the existing Vidyora suite from the repository root without using storefront credentials:

```sh
node --import tsx --test tests/*.test.ts
```

## Extended workflows

Run the same Python suite to cover listing template re-rendering and non-target OOXML preservation, verified dropdown values, variant export, grouped image intake, text PDF evidence, listing content, team isolation, plan credits, taxonomy constraints, account closure, report comparisons and stale-version inventory protection.

The Chromium smoke also selects a seller-template fixture, reviews its column mapping, validates one approved catalogue product, and downloads the generated listing CSV. It then opens **Add product with AI**, uploads a photo fixture, waits for suggested details, applies them to the studio form, and checks mobile layout. The sandbox billing test mocks Razorpay’s HTTP response and checks signature validation, duplicate events and rejection of live credentials.

Photo-draft unit tests cover idempotent request ids, suggested-name persistence after worker completion, and quota exhaustion that leaves no empty draft.

## Queue, OCR and authorized connections

The extended suite exercises individual and workspace queue pause/resume, cooperative running-job cancellation, per-user notification receipts, opt-in mapping memory, pinned public-address checks, revocable image previews, macro-free XLSM rendering and mocked Amazon/Flipkart workflows. The Chromium flow now verifies a queue pause, resume and notification acknowledgement before checking listing export.

Native macOS OCR and the optional portable OCR helper were exercised with a synthetic image-only PDF. The Flipkart seller XLS reference was parsed read-only. The local handoff preserved the original bytes and the 132 mapped column positions. New migration and foreign-key integrity checks passed on the existing local review database.

## Native XLS and portal acceptance

With the native helper prepared, the synthetic BIFF8 fixture verifies native Excel output, hidden-sheet preservation, dropdown rejection and prevention of formula/locked-cell overwrite. The existing Flipkart ring template was tested read-only using its exact fingerprint for a temporary VBA-preserving test. Its 11 sheets and visibility were preserved while two test prices were written to a temporary copy. The original stayed byte-for-byte unchanged. The template's own dropdown rejected a mismatched SKU fixture.

The local Myntra validation CSV and Meesho QC workbook were parsed read-only. The browser test records a synthetic upload reference and captures an exact-SKU QC outcome. Those local tests are independent of actual seller-panel acceptance and do not submit a listing.

## Audit implementation verification

The staged release adds standalone sign-in bootstrap, a three-option intake screen, draft and import resume,
evidence-aware photo review, review-only optional suggestions, bulk workbook runs, multi-market export previews,
seller-confirmed shopper visibility and versioned static assets. The existing synchronous import API remains
available to established callers. The new UI supports up to 10,000 rows on the selected sheet.

The Python tests verify that the 10,000-row run survives reopening the SQLite connection after a committed batch,
does not duplicate repeated requests, and rejects an update when its product has changed since preview.
The Chromium smoke uses an isolated catalogue and synthetic reports to verify intake, import approval,
marketplace correction, multiple channel selection, export, QC, owner-recorded visibility, and mobile layout.
The browser test shopper URL is synthetic.

The local 10-client run used 10,000 text rows in one workspace and a second empty workspace to check isolation.
Queue acknowledgement took 10 ms. Directly driving the preview and 50 apply chunks completed in 2.37 seconds.
List p95 was 38.5 ms on the first page and 27.3 ms on page 400. Substring-search p95 was 337.7 ms,
above the 300 ms audit target. These are local Flask/SQLite results without public network latency,
image batches, or marketplace-provider work.

A separate HTTPS staging check used the existing test account to verify fresh standalone sign-in,
authenticated dashboard, mobile photo drawer and immutable asset headers. Staging catalogue backup and
migration preflight passed SQLite integrity and foreign-key checks. The provider returned usable titles
for a ring, earrings and a pendant. It still classified the pendant as Necklace, so the review now asks
which of those two types is correct. Commercial acceptance still depends on verified email delivery,
eligible marketplace accounts, current official workbooks, and real seller-panel evidence.
