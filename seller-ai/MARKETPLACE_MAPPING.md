# Marketplace mapping

Vidyora AI maps verified master product fields or variant values to a seller-supplied template version. A seller can review and amend the suggested mappings, mark additional columns required and add maximum lengths. New versions may suggest mappings from the same workspace and marketplace category. Required workbook rules and unresolved mappings remain visible in the export preview.

| Marketplace | Evidence for qualification |
| --- | --- |
| Amazon India | Upload a current category-specific seller template. For authorized API integration, fetch product type definitions scoped to the marketplace and seller. [Amazon Product Type Definitions](https://developer-docs.amazon.com/sp-api/lang-en_EN/docs/retrieve-a-product-type-definition) |
| Flipkart | Local legacy XLS templates and completed workbooks established input examples. Rendering requires a supported blank XLSX/CSV/TSV template and an actual portal upload check. [Flipkart seller hub](https://seller.flipkart.com/sell-online) |
| Myntra | The ring XLSX round trip preserved hidden sheet data, formatting, 8,700 validation rules and the other workbook parts. Current template version and portal acceptance need seller confirmation. |
| Meesho | Populated workbooks and the QC report established the named data sheet, multiline labels, row 4 example and required-field markers. Export requires a blank current seller template. |

The export centre supports one file per template/category and a ZIP for up to six generated files. A product must be approved and belong to the master category assigned to the template. An optional category output value can be supplied from the seller template. Export files preserve their template and mapping revisions, selected SKUs and validation findings.

Marketplace category rules remain scoped to the version reviewed by the seller. Validate results in the appropriate marketplace seller panel before listing.
