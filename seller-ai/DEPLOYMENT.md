# Deployment

Run the web and worker processes from the Vidyora AI directory with the same environment and separate persistent volume.

```sh
.venv/bin/gunicorn --bind 127.0.0.1:5071 --threads 4 --timeout 90 --no-control-socket 'seller_ai.app:create_app()'
.venv/bin/python -m flask --app seller_ai.app worker
```

The optional local container configuration uses `docker compose up --build -d` after creating `.env`. The package contains its own fonts and assets. A workspace owner can be created with `docker compose exec web python -m flask --app seller_ai.app create-owner --email you@example.com --workspace 'Vidyora'`. The compose port binds to loopback.

Check `GET /vidyora-ai/api/health`. For HTTPS hosting, preserve the configured path prefix and set `SELLER_AI_SECURE_COOKIE=1`. Size the proxy and service body limits consistently, run both processes under a dedicated service account, and store provider credentials separately from the storefront.

## Optional services

- AI. Set the dedicated model and key for each configured provider and check real model access.
- Email. Set the trusted Vidyora AI URL, SMTP host, sender and credentials. Registration/reset use authenticated SMTP over TLS. Team owners may share an invite link privately.
- Razorpay. Enable test billing only with an `rzp_test_` key and Test Mode plan identifiers in `SELLER_AI_RAZORPAY_TEST_PLANS`. Configure a separate Test Mode webhook secret. The service verifies the raw-signature header and deduplicates webhook event IDs. Sandbox events update sandbox history without adjusting manual entitlements. No test provider requests are made with the defaults. [Create a Razorpay subscription](https://razorpay.com/docs/api/payments/subscriptions/create-subscription) · [Razorpay webhook validation](https://razorpay.com/docs/webhooks/validate-test/)

## Backup and rollback

Take a SQLite online backup and verify it against a separate data directory before upgrading. Migrations are additive and apply transactionally. Roll back by stopping both Vidyora AI processes and restoring the previous compatible build and backup. The storefront does not need a rollback for a local Vidyora AI change. Production reverse-proxy and infrastructure changes require approval.

## Processing and catalogue operations

- Configure `SELLER_AI_WORKER_CONCURRENCY` from 1 to 8 for the local worker. Claims, tenant pause controls and duplicate analysis reservations use the dedicated database. A request already running uses cooperative cancellation and the provider may already have charged for it.
- For local scanned PDF support on Python 3.12, install `requirements-ocr.txt` into the isolated environment. OCR runs in a short-lived subprocess. The Linux container is configured with Poppler and Tesseract. Product images and PDF text remain local unless a separately configured AI provider is asked to analyse the product.
- Get an explicit connector workspace key with `.venv/bin/python -m flask --app seller_ai.app workspace-id --email you@example.com --workspace 'Vidyora'`. The default configuration contains neither provider keys nor live operation flags. See [authorized connections](CONNECTORS.md).
- Run `.venv/bin/python -m flask --app seller_ai.app backup-catalogue /private/path/vidyora-backup.sqlite3` to create a new mode-0600, integrity-checked snapshot. Store backups offline under the operator's retention policy.
- Run `.venv/bin/python -m flask --app seller_ai.app prune-expired-access` to preview removal of stale access credentials. Add `--apply` during maintenance to remove expired sessions and account links and expired or revoked public image links.
