# VIDYORA P0 foundation batch

13 December 2026. Local implementation against the existing Next.js, PostgreSQL and admin stack. Production deployment is pending approval.

## Delivered

- Catalogue, category and collection pages render the requested product page, retain existing infinite scroll and expose crawlable links. Clean numbered pages use their own canonical URL. Filters and alternate sort orders carry `noindex`. Out-of-range pages return 404. Listings reuse a single first-page product result for the visible grid and structured data.
- The existing `/sitemap.xml` URL serves a sitemap index with separately paginated product, category, collection, CMS article, tool and public-page maps. Product maps include up to three catalogue images and use stored product/variant modification times. Pages without a trustworthy content modification time omit it. `/xml` still redirects to the main sitemap. [Google sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
- Public pages use a shared metadata builder for canonical, Open Graph and Twitter metadata. Product fallbacks use catalogue descriptions and preserve saved overrides. Product JSON-LD uses catalogue images and real variant SKU/price where applicable. CMS and review content pass through a common JSON-LD serializer.
- The existing admin QA checklist now supports evidenced fine-gold and diamond review. Public type filters, fine category results and sitemap eligibility use those review flags. Review existing eligible vendor products in Admin → Products before merchandising them as genuine gold or diamond. Plated labels retain the plating designation, and colour-only attributes are presented as colours.
- Admin → Homepage accepts a separate mobile poster. The hero chooses its still image before activating the matching video, respects reduced motion and data-saving mode, and keeps the still visible until playback. Existing saved slides can reuse the desktop poster.
- COD transactions lock the cart and require the submitted cart lines to be current before the order can commit. COD and new online stock reservations reject inactive variants and products or sellers withdrawn from sale. Razorpay SDK loading now retries a failed download before creating a payment order or stock hold. The storefront retains its existing online-only payment policy.

## Configuration and rollout

Set `SITE_INDEXING=disabled` before building and running any production-mode staging or preview deployment. Protect staging with deployment access controls. Public production retains its existing indexing behavior. Existing environment variables continue to supply the database, auth, Razorpay, shipping, email, SMS and storage settings. No schema migration is required. Homepage and QA settings use existing JSON fields.

The Search Console account, Merchant Center account and feed, GA4/GTM and consent, provider delivery checks, Razorpay Test Mode credentials, verified fine-jewellery evidence, legal content review and cross-browser/device acceptance are outside the completed checks. Full phase status stays in the [implementation tracker](IMPLEMENTATION_STATUS.md). Deployment and rollback order are in the [master plan](VIDYORA_MASTER_PLAN.md).

## Verification

- Baseline and live viewport observations are in the [technical audit](VIDYORA_MASTER_TECHNICAL_AUDIT.md).
- Forty-one automated tests passed via `node --import tsx --test tests/*.test.ts`. TypeScript and ESLint passed. Lint reports pre-existing warnings.
- A disposable PostgreSQL test produced one order and one stock reservation from two concurrent COD submissions. An online reservation could be released, and an inactive variant was rejected. The test exercised database changes without a Razorpay transaction or production data.
- Isolated HTTP checks covered the sitemap index and six shards, image entries, a CMS-only article, the legacy redirect, missing shard 404, product/category page 2, filtered noindex, out-of-range 404 and anonymous admin redirect. External rich-result validation is pending.
- Local Chromium verified the selected mobile and desktop video and poster, no download of the other device's video, and playback initiated manually under reduced motion and data saving.
- Final Chromium checks passed for JavaScript-disabled pagination and document-width overflow at all 12 requested widths on home, catalogue, category, collection, product detail, search, cart and checkout.
- Chromium forced two Razorpay SDK download failures. Both clicks retried the download and preserved guest address input. The browser did not send an order creation request. Test Mode credentials were unavailable locally, so payment capture and refund behavior remain unverified. [Razorpay Standard Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/)
- A local admin saved a fine-gold review on an existing approved fixture product. The collection then appeared in the sitemap. A signed-in fixture customer was denied access to the same admin route.
- The final standalone production-mode build passed with existing dependency/runtime warnings. Lint completed with 34 warnings and zero errors. No production credentials or services were used during the isolated build and order tests.
