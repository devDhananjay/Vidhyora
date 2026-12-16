# Database schema

The database belongs only to Vidyora AI. Ordered migrations start at schema v1 and apply inside a SQLite transaction. The storefront Prisma schema is independent.

| Tables | Purpose |
| --- | --- |
| organizations, users, members, sessions, account_links | Workspace identity, tenant membership, revocable password sessions and expiring account links |
| products, revisions, product_variants | Canonical SKUs, audit snapshots and child variations |
| blobs, images, product_documents | Tenant-owned image originals, previews, order and PDF evidence |
| jobs, ai_cache, ai_usage, listing_content | Work queue, normalized response cache, provider usage and generated draft history |
| marketplace_templates, template_mapping_revisions, listing_exports | Original bytes, mappings by revision, generated files and selected product versions |
| trend_imports, trend_observations | Reporting provenance and normalized keyword metrics |
| plans, organization_plans, credit_entries, workspace_audit | Workspace entitlement limits, AI credit reservations and audit trail |
| platform_admins, taxonomy_overrides, support_requests | Independent operator controls, category schema and seller support |
| test_subscriptions, razorpay_test_events | Sandbox-only checkout records and webhook idempotency |

Active jobs use product/version snapshots and an organization-inclusive unique active job index. Product and variant SKUs are unique case-insensitively within each tenant. Attribute evidence records carry their value, type, status, source, confidence, update time and optional source location. Tenant data must be backed up and restored separately from the jewellery website.
