# Security

- User passwords use Werkzeug scrypt. Sessions store hashed random tokens, expire after 12 hours and use an HttpOnly, SameSite cookie. Enable secure cookies when serving HTTPS.
- Cookie-authenticated writes require a custom header. CSP restricts page resources to this service and all product strings render as text. User-supplied spreadsheet strings are emitted as literal Excel cells.
- Catalogue, images, PDFs, exports, trend reports and templates derive the tenant from the session. Team membership changes revoke the relevant sessions. Platform administration requires a distinct operator grant.
- Image uploads check format, resolution and request size; ZIP intake uses in-memory reads, bounds expansion, and rejects unsafe paths, links and encryption. Document imports have bounded text and page limits. PDF and spreadsheet content is treated as data.
- Template renderers preserve the original workbook package where supported. They reject overwrites, unsupported active features, malformed archives and existing listed SKUs. Excel formulas and macros are never executed by the service.
- Live AI credentials belong to the independent server environment. The application limits allowed output fields and keeps sensitive catalogue values behind human verification. AI retries avoid repeating requests with ambiguous outcomes.
- Account and invite tokens are random and stored hashed. Account closure uses password confirmation and exact workspace confirmation. Stored backups follow the deployment operator’s retention policy.
- Razorpay is opt-in and requires Test Mode keys. Sandbox webhooks require a valid raw-body HMAC and deduplicated event identifier. They do not activate paid access.

Before public operation, configure secure proxy and storage, audit backup restoration, add deployment monitoring and abuse prevention, and run a production security and privacy review.
