# Template and catalogue workbook handling

## Catalogue ingestion

XLSX, XLS, CSV and TSV imports show visible sheet names and header samples. The importer suggests header and first data rows for supported patterns and allows seller correction. New products carry provenance for mapped fields. Excel formulas are never executed. XLSX formula cells are skipped. Legacy XLS readers may expose the previously stored formula result.

## Marketplace rendering

Upload a blank XLSX, CSV or TSV seller template. Original bytes, workbook SHA-256, listing sheet and row locations are recorded by tenant, marketplace, master category and version. The editor suggests matches by recognizable headers and previous reviewed mappings in the same tenant. Mapping revisions are stored separately.

XLSX rendering edits typed cells in the target OOXML worksheet. Other package parts are copied unchanged. Existing literal data in target cells, merged cells, protected sheets, signed packages, embedded objects and active workbook features are blocked. A populated SKU column blocks marketplace generation to prevent unintentionally resubmitting older SKUs. Delimited output preserves the format and header structure and rejects formula-like inserted text.

Required flags are extracted from supported instruction-row layouts or configured by the seller. Literal lists and supported hidden reference ranges are resolved. Numeric and text-length rules are evaluated when their operands are literals. Custom formulas or unresolved ranges surface as warnings and need portal verification. Critical findings block file generation.

## Local seller references

| Reference | Verified observation |
| --- | --- |
| `VIDYORA-Flipkart-to-Myntra-Mapping.xlsx` | “All 39 SKUs” contains 39 unique catalogue rows after its row 4 headings. |
| Myntra ring template and draft | Article sheet row 3 headers, hidden `masterdata`, 16 populated rows in the draft. |
| Flipkart and Shopsy ring workbooks | Legacy XLS listing headers at row 1, descriptive rows 2–4 and 16 listings from row 5. |
| Meesho ring workbooks and QC report | “Rings-Fill this” row 3 multiline fields, row 4 example, 15 rows from row 5. |

The originals remain where they were found. No private seller workbooks are shipped with the app. Legacy XLS or XLSM template rendering and marketplace upload acceptance remain separate qualification steps.

## Extended workbook handoff

XLSM packages are rendered without executing macros. Macro-free packages require no special configuration. Preserving an unsigned VBA project requires its exact original workbook SHA-256 in `SELLER_AI_TRUSTED_XLSM_SHA256`, set by the operator after reviewing that seller template. Signed, ActiveX, embedded-object and legacy macro-sheet packages are rejected. The rest of an eligible XLSM package is preserved as for XLSX.

Legacy XLS templates can be inspected, mapped and validated for verified values and configured required fields. The legacy download is explicitly a manual-paste ZIP. It contains the original binary XLS untouched, a CSV of mapped values in seller column order, and the exact destination worksheet and start row. Native XLS workbook generation is a separate commercial compatibility gate.

## Native BIFF8 XLS

Install the optional isolated helper with `python tools/xls/prepare.py` using Java 17 or later. The staging container builds the same helper from pinned and hash-verified Apache POI libraries. Select **Native XLS** in the export centre. The renderer writes typed values, refuses locked/merged/filled destinations, checks supported dropdown lists, round-trips the workbook and verifies worksheet visibility/order, named ranges, cells and protected formatting/validation records. It replaces only the Workbook stream in the original OLE2 package.

VBA is never run. To retain an approved unsigned VBA-containing XLS template, add its exact SHA-256 to `SELLER_AI_TRUSTED_XLS_SHA256` after operator review. The original VBA streams stay unchanged. Signed, embedded-object and macro-sheet workbooks remain blocked. Select **Original workbook and separate values CSV** when a template fails the preservation checks. Apache POI output is verified locally, and seller-panel acceptance is recorded separately. [Apache POI releases](https://poi.apache.org/download.html)
