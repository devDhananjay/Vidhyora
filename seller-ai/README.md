# Vidyora AI

Upload once. Map once. Sell everywhere.

Vidyora AI is an independently hosted seller workspace for product mapping, catalogue management and seller-template listing exports. Its UI uses the same Montserrat, Bodoni Moda, maroon palette and brand imagery as the Vidyora storefront.

## Local review

Requires Python 3.12+ and SQLite 3.35+. From the repository root:

```sh
cd seller-ai
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
cp .env.example .env
set -a
. ./.env
set +a
.venv/bin/python -m flask --app seller_ai.app create-owner --email you@example.com --workspace 'My catalogue'
.venv/bin/gunicorn --bind 127.0.0.1:5071 --threads 4 --timeout 90 --no-control-socket 'seller_ai.app:create_app()'
```

In another terminal from `seller-ai` with the same environment loaded, run:

```sh
.venv/bin/python -m flask --app seller_ai.app worker
```

Open [Vidyora AI on localhost](http://127.0.0.1:5071/vidyora-ai/). In **Add product**, upload one to five photos. Review the suggested name, category and available attributes, then select **Apply to form**. You can also start with manual entry. Confirm the product details and approve it in the mapping studio.

Select **List on marketplaces** and choose Flipkart, Myntra, Amazon India or Meesho. Add and review a blank category template from your seller account if Vidyora AI asks for one. Check the listing, prepare the upload file, and open the official seller panel to submit it. Record the upload reference and attach the resulting QC report. If QC passes, confirm visibility in the seller panel. Use **Bulk import** for existing catalogue workbooks and **Export centre** to prepare files for multiple SKUs at once.

To grant platform administration to an independently provisioned local account, run:

```sh
.venv/bin/python -m flask --app seller_ai.app grant-platform-admin --email you@example.com
```

The development adapter recognises supported product types from explicit notes and through the optional macOS photo classifier. Build the classifier locally with `mkdir -p .build && swiftc tools/photo-vision-macos.swift -O -o .build/photo-vision-macos`. Configure a dedicated multimodal provider for richer name, description and attribute suggestions. See [development status](DEVELOPMENT_STATUS.md), [testing](TESTING.md), and [deployment](DEPLOYMENT.md) for supported workflows and release requirements.

For seller-panel upload receipts, native XLS preparation, staging credentials and the live checks, see [live release verification](LIVE_RELEASE.md).
