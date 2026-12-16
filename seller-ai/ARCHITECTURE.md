# Architecture

- Flask serves the isolated UI and JSON API. Gunicorn fronts the web service. A separate worker claims product-analysis jobs from the database.
- SQLite WAL stores organizations, sessions, product revisions, asset originals/previews, template versions, mapping revisions, export files, job states, source reports and account controls. Queries use the organization from a server-side membership session.
- The worker uses transactional claims, tenant-scoped cache, optimistic product versions, provider logs and configured credit reservations. Manual product changes invalidate stale results.
- The taxonomy combines common and category-specific fields. A platform admin can add categories or override their validated definitions. The worker reloads taxonomy overrides as it processes jobs.
- Marketplace rendering is a private document operation. Template bytes remain immutable, and product selection and template mapping versions are retained with each export.
- Report intelligence uses seller-supplied observations with explicit provenance. Price and inventory reconciliation has an independent preview step and commits only matching product versions.
- All visuals run from local app assets. Montserrat and Bodoni Moda are distributed with their OFL notices. Vidyora monogram and campaign imagery were copied from the existing storefront assets.

The single-host deployment is suitable for local and isolated review. Commercial scale needs PostgreSQL or an equivalent shared database, tenant-scoped object storage, supervised distributed workers and a tested operational recovery policy.
