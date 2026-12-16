# Authorized marketplace connections

All connection controls default to disabled. Configuration is separate from storefront secrets. Each connector is bound to one explicitly authorized Vidyora AI workspace. Only that workspace's owner can invoke the connector. Live operations require both an operator's enable flag and a product-specific confirmation from the seller.

## Amazon India

Set the LWA client ID, client secret and refresh token belonging to the seller connection, the authorized seller ID and the Vidyora AI workspace ID. Use the seller's official Amazon India product-type schema to prepare the payload structure. In the connection screen, reference a verified master field with an object such as `{"$field":"name"}`. The server resolves references from the latest approved product.

Validation preview sends a `VALIDATION_PREVIEW` request scoped to the India marketplace identifier `A21TJRUUN4KGV`. If a live submission is enabled, it uses the accepted payload and version that were validated. It prevents a duplicate accepted or uncertain payload from being sent and records Amazon's response. Listing status lookup is independent. [Listings Items API](https://developer-docs.amazon.com/sp-api/reference/putlistingsitem) · [Product type definitions](https://developer-docs.amazon.com/sp-api/docs/retrieve-a-product-type-definition)

For the authorized workspace owner, **Marketplace launch** shows the latest Amazon validation and submission for the selected product, including Amazon's issue codes, reported attributes and older product versions. **Check Amazon availability** reads the current SKU in India. Amazon's buyability and discoverability appear separately from validation, an accepted submission or an imported file QC result. [Amazon listing lifecycle](https://developer-docs.amazon.com/sp-api/docs/manage-product-listings-guide)

Use **Amazon batches** to queue up to 25 SKUs with accepted validations on the current product versions. The background worker makes an individual Listings Items API submission for each SKU. Cancel queued entries before the worker claims them. Outcomes with uncertain delivery require seller-side verification before another submission.

**Compare Amazon stock** previews the Amazon quantity and the verified master quantity. The explicitly confirmed update applies to an existing Amazon India SKU with a single seller-fulfilled `DEFAULT` location. It uses a quantity-only patch and records the outcome. [Amazon Listings Items API](https://developer-docs.amazon.com/sp-api/reference/patchlistingsitem)

## Flipkart

Configure a seller self-access application, the authorized Vidyora AI workspace ID and, for inventory updates, an explicit list of allowed fulfillment location IDs. The connection uses Flipkart's client-credentials flow to obtain a bearer token.

Read listings by their seller SKU. Preview an inventory or price update from verified master catalogue values. Before an explicitly enabled live call, the app checks that the product ID still matches the SKU and the selected stock location belongs to the listing. The per-SKU response determines the result. [Seller API authorization](https://seller.flipkart.com/api-docs/FMSAPI.html) · [Inventory](https://seller.flipkart.com/api-docs/listing-api-docs/v3/UpdateListingsInventoryAPI.html) · [Price](https://seller.flipkart.com/api-docs/listing-api-docs/v3/UpdateListingsPriceAPI.html)

Open the authorized Flipkart connection for an existing SKU from **Marketplace launch**. New listings continue through the reviewed category workbook and official seller panel. Order-driven inventory fan-out requires seller-authorized order events, deduplicated order and cancellation handling, and mappings for channel fulfillment locations.

## Myntra and Meesho

Seller-template mapping and manual upload workflows are available. Direct integration requires the current private partner API contract and approved seller credentials. Obtain those through the respective seller/partner programs.

## Images

The operator can configure exact HTTPS CDN hostnames for URL intake. Images are fetched from a validated public IP with TLS hostname checks, blocked redirects and bounded bytes. An HTTPS Vidyora AI public URL enables explicit, expiring and revocable product JPEG preview links. The original attachments and unshared products remain private. Check the external URL in the intended seller panel before relying on it for listings.

## Seller-panel uploads and actual QC evidence

Myntra and Meesho can use the app's **Seller-panel uploads** workspace. It links to the official seller portals, records the seller's upload reference, and reconciles a downloaded QC report against the exact SKUs in a generated export. Login, session handling and final upload stay in the official portal. No seller password, cookies, browser session or challenge responses are collected by Vidyora AI. See [release verification](LIVE_RELEASE.md) for the review sequence.

## Order stock reconciliation

An owner can import a normalized UTF-8 CSV in **Orders & stock**. Use `order_id,line_id,sku,source_version,reserved_units`. Each row represents the latest total units committed to that order line, including units already fulfilled. Keep that quantity for fulfilled orders and reduce it only when cancelled units should return to available stock. Use a newer version for each changed source snapshot. Import only orders whose impact is absent from the starting catalogue stock. The preview supports master and variant SKUs and rejects insufficient stock or changed source versions at confirmation.

Amazon order polling is enabled by a workspace-bound Amazon connection and a seller-confirmed UTC stock checkpoint in `SELLER_AI_AMAZON_ORDERS_START_UTC`. The **Amazon order inbox** collects seller-fulfilled India order lines for review. Reconcile ambiguous quantities from the seller report.

After applying the report, use the authorized Amazon or Flipkart connector to compare and confirm channel stock. A workspace owner can also provision optional automatic stock reductions with `SELLER_AI_STOCK_SYNC_ORG_ID` and `SELLER_AI_STOCK_SYNC_TARGETS`. For example, configure `{"SKU":{"amazon_in":true,"flipkart":{"product_id":"EXAMPLE1234567","location":"approved-location"}}}` using the verified seller listing and location. Each connector needs its existing live authorization. A confirmed order change can queue a reduction to configured channels other than the source. The worker checks the current verified product version and target quantity. Stock increases and variants remain in the seller review workflow.
