# API

Paths below are relative to the configured prefix. The default is `/vidyora-ai`. JSON responses use an `error` property for failed requests. Sign-in uses an HttpOnly cookie. Send the `X-Seller-AI: 1` header for state-changing requests. JSON writes also require `Content-Type: application/json`.

| Method and path | Request or result |
| --- | --- |
| GET /api/health | Database health |
| POST /api/login, /api/logout | Email/password login and session revocation |
| GET /api/workspace, /api/dashboard | Workspace, taxonomy, current AI providers and database metrics |
| GET /api/products | Query options `q`, `category`, `status`, `sort`, `page` |
| POST /api/products | `sku`, optional `notes` |
| GET /api/products/{id} | Product, attributes, verification status and images |
| PATCH /api/products/{id} | `version`, `sku`, `category`, `notes`, `status`, and optional `fields` mapping keys to `{value,verify}` |
| GET /api/products/{id}/history | Recent product snapshots |
| POST /api/products/{id}/images | Multipart `files`, up to eight total per product |
| GET /api/products/{id}/images/{digest} | JPEG preview or original file with `?original=1` |
| POST /api/bulk-images | Multipart `files`, one file per product, filename stem as SKU |
| POST /api/import/preview | Multipart `file`, optional `sheet` |
| POST /api/import | Multipart `file`, `sheet`, `header`, `first`, optional `sku_column` |
| GET /api/export | Active master catalogue and attribute evidence XLSX |
| GET /api/jobs | Latest job states and messages |
| POST /api/jobs | `product_ids` with up to 50 product identifiers, returning active job IDs |
| POST /api/jobs/{id}/cancel | Cancels a queued job |

PATCH returns 409 for stale product versions and reused SKUs. Cross-tenant product and image reads return 404. Retrying a failed job creates a new attempt while preserving the original outcome.

## Marketplace, catalogue tools and operations

| Method and path | Request or result |
| --- | --- |
| GET /api/catalogue/find | Exact `sku` in the active workspace |
| GET/POST /api/templates | List versioned templates or store an inspected blank seller workbook |
| POST /api/templates/preview | Multipart `file` and optional `sheet` |
| GET/PATCH /api/templates/{id} | Read or save a mapping revision |
| POST /api/listing/preview | `template_id` and `skus`, returning rows and findings |
| POST /api/listing/export | `batches` of template/SKU sets, optional `accept_warnings` |
| GET /api/listing/exports | Immutable export history and original SKU selection |
| GET /api/listing/exports/{id}/download, /api/listing/zip | Single generated file or ZIP using repeated `id` parameters |
| POST /api/bulk-image-groups | Multipart `archive` or `files` with optional grouped `paths` |
| GET/POST /api/products/{id}/documents | Read PDF evidence metadata or upload a PDF |
| POST /api/pdf/preview, /api/pdf/import | Multipart text PDF; import uses page/SKU `assignments` |
| GET/POST /api/products/{id}/variants | List child SKUs or generate combinations from seller `dimensions` |
| PATCH /api/products/{id}/variants/{sku} | Set a variant price, stock and product image |
| GET /api/images | Tenant image library |
| POST /api/products/{id}/primary-image | Set an attached image digest as primary |
| GET/POST /api/products/{id}/content | Draft history or verified-fact content generation |
| GET /api/trends, POST /api/trends/import | Filter seller report observations or import a CSV report with source provenance |
| POST /api/reconcile/preview, /api/reconcile/apply | Preview and apply version-checked stock and price changes |
| GET /api/workspaces, POST /api/workspaces/switch | List memberships or switch the current session |
| GET /api/team, POST /api/team/invite | Team access and expiring invitation creation |
| POST /api/team/transfer, /api/workspaces/close | Password-confirmed ownership or data actions |
| GET /api/billing | Effective plan, credits and manual ledger |
| GET/POST /api/billing/test | Optional test-only plan lookup and checkout |
| POST /api/billing/test/webhook | Raw-body HMAC and Razorpay event-id verification, sandbox only |
| GET /api/admin, /api/admin/taxonomy | Authorized platform administration and taxonomy |
| PUT /api/admin/taxonomy/{id} | Update an operator-managed category schema |

Public account links are single-use and expiring. The webhook endpoint uses provider signature verification instead of the browser request header and session cookie. The listing exporter returns HTTP 422 if critical issues or unconfirmed warnings remain.
