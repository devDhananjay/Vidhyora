# Vidyora AI release verification

Use a dedicated staging workspace and synthetic QA products. Keep the storefront application's runtime, credentials and database separate.

## 1. Supply dedicated staging configuration

Set the values in the private `seller-ai/.env.staging` file or through the staging host's approved secret store. Both service processes need the same settings. The file is ignored from Git. Configure:

- An approved HTTPS staging URL including the app prefix, usually `/vidyora-ai`. Set `SELLER_AI_SECURE_COOKIE=1`.
- A dedicated AI provider key and an account-enabled model. The readiness check sends one synthetic image only when explicitly requested.
- A dedicated SMTP sender and, where required, the SMTP login and password.
- An authorized merchant's Amazon India LWA credentials or Flipkart seller-application credentials, tied to its Vidyora AI workspace UUID.
- Razorpay Test Mode key/secret, distinct webhook signing secret, and sandbox plan IDs mapped to the local test plans. Use a throwaway sandbox workspace.

The dedicated staging Compose profile uses its own database volume and listens only on localhost port 5073. After the staging host is approved, route the HTTPS staging hostname through that host's reverse proxy to the isolated loopback service. The profile forces Amazon and Flipkart live writes off.

```sh
docker compose -f compose.staging.yaml up --build -d
docker compose -f compose.staging.yaml exec web python -m flask --app seller_ai.app create-owner --email you@example.com --workspace 'Staging catalogue'
docker compose -f compose.staging.yaml exec web python -m seller_ai.release --workspace-id "$VIDYORA_STAGING_ORG"
```

## 2. Verify credentials and Test Mode

Run the verifier with explicit probes after keys and staging access are available:

```sh
docker compose -f compose.staging.yaml exec web python -m seller_ai.release \
  --workspace-id "$VIDYORA_STAGING_ORG" \
  --online stage --online ai --online smtp --online amazon --online flipkart --online razorpay
```

You can also run `python -m seller_ai.release` with the selected private environment exported in the isolated local virtual environment. Without `--online`, it checks configuration and local evidence without contacting providers. SMTP verifies TLS connectivity and configured authentication. Complete real email-delivery verification by initiating a registration or reset for an authorized test mailbox and following its link.

For Razorpay, register the staging endpoint `<public-url>/api/billing/test/webhook` in Razorpay Test Mode. Create a Test Mode checkout in the app and complete the sandbox checkout. The app validates the raw-body signature and associates the event with the recorded sandbox subscription. Rerun `--online razorpay` to reconcile the fetched Test Mode subscription with the stored signed webhook outcome. [Razorpay webhook verification](https://razorpay.com/docs/webhooks/validate-test/)

### Razorpay Live Mode

The Starter plan is ₹999 per month, 50 daily analyses and 3 seats. The live rollout is configured for up to 12 monthly payments per subscription. Use `--online razorpay-live` to verify the live key on the designated server with a read-only plan lookup. Keep the live key, plan mapping and a dedicated webhook signing secret in the server secret store. Register the production endpoint `<production-url>/api/billing/live/webhook` in Razorpay Live Mode with Subscription events. Verify the signed webhook route before enabling `SELLER_AI_RAZORPAY_LIVE_ENABLED`. Staging keeps the live flag disabled. Checkout checks the remote INR monthly price against the displayed workspace plan and confirms the recurring terms with the owner. Paid workspace access follows a signed, matching captured subscription payment. [Razorpay subscription events](https://razorpay.com/docs/webhooks/subscriptions/)

## 3. Capture actual marketplace acceptance

1. Use a seller-authorized test SKU and a category template downloaded from that seller's portal.
2. Generate a file in the export centre and review the warnings. For a legacy handoff ZIP, paste the mapped values into the original workbook first.
3. Open the marketplace from **Seller-panel uploads**. Sign in at the official portal, choose the correct category and review the upload there before submitting.
4. Record the seller-portal upload reference in Vidyora AI. Select the actual submitted file if it differs from the generated export. Vidyora AI records its hash.
5. Import the portal's validation or QC report into the linked upload reference. The app joins exact seller SKU values and shows failed, pending, unreported and passing evidence per exported SKU. A passing catalogue QC report is separate from a published listing.

This workflow operates without marketplace credentials in Vidyora AI and covers Myntra and Meesho while partner API contracts are unavailable. [Myntra partner guide](https://myntrascmuistatic.myntassets.com/partner-assets/partners/Sell_V1.pdf) · [Meesho bulk catalogue guidance](https://supplier.int.meeshogcp.in/learning-hub/lessons/how-to-list-your-catalogs-using-bulk-uploads)

For the Myntra ring pilot, confirm the actual inside circumference and whether a standard size appears on the product label. The ring mapping accepts the measurement in inches and requires both values before export. Keep review estimates out of verified catalogue fields. Myntra QC acceptance, seller approval and buyer-side availability should each be recorded independently.

If the supplier provides a measured inner diameter for a round ring, convert it with `circumference_in = pi * diameter_mm / 25.4`. For an adjustable ring, record the position at which the diameter was measured. For any measurement QC query, keep a caliper photo of the actual SKU or a supplier spec tied to that SKU, and photograph the standard-size label when the label field is Yes. Attach the evidence if the portal or partner support requests it.

The restored Meesho reference workbook clears the saved listing inputs while preserving the original validation and formulas. Treat it as a review workbook until the matching seller-panel category accepts a pilot upload.

The Amazon order worker can populate **Orders & stock** after the operator configures the authorized Amazon connection and sets `SELLER_AI_AMAZON_ORDERS_START_UTC` to the seller's acknowledged starting-stock checkpoint. The worker reads India merchant-fulfilled orders and stores only order-line stock data. Review and confirm the proposed stock changes before applying them. [Amazon Orders API](https://developer-docs.amazon.com/sp-api/reference/searchorders)

## 4. Enable production only on an approved target

Capture the staging check results, the actual seller-panel QC reports, and the rollback backup. Use a separate approved production deployment and dedicated credentials. Authorize any live write flag explicitly for the tenant and marketplace. Keep the current jewellery application's deployment, routing and storage under its existing ownership.

## 5. Production verification notes (2026-12-14)

| Area | Status | Notes |
| --- | --- | --- |
| Vidyora AI UI deploy | Live | `vidyora-ai-web` / `vidyora-ai-worker` restarted; `/vidyora-ai/` returns 200. |
| Razorpay Live | Verified | Live key read-only OK; live webhook secret set; `SELLER_AI_RAZORPAY_LIVE_ENABLED=1`. |
| SMTP | Blocked | GoDaddy `smtpout.secureserver.net` is configured (`Vidyora AI <support@vidyora.co.in>`) but online login drops from EC2. Switch to Resend, Amazon SES, or SendGrid and set `SELLER_AI_SMTP_*` (or map API mailer). |
| Flipkart portal | OK | Seller Hub logged in as **VidyoraByVidushi** (listings + Developer Access reachable). |
| Flipkart API | Pending Flipkart approval | Self-access app **Vidyora AI** created (`https://vidyora.co.in`). API key issued; status **Pending** — Flipkart may take up to 7 working days to approve. Wire `SELLER_AI_FLIPKART_CLIENT_ID` / `SECRET` / `ORG_ID` after approval (and after secret is stored). |
| GoDaddy account | OK | Products logged in (Dhananjay). **Professional Email Pro Light** present for the account. Webmail is a separate SSO login from the account dashboard. |
| Meesho | Portal OK | Supplier panel session confirmed for **Vidyora by Vidushi**. No partner API — use **Seller-panel uploads** + bulk CSV in the official portal. |
| Myntra dry-run | Blocked in portal | “Select SKU for Test Pick Up” shows no selectable SKUs until listings are approved with inventory ≥ 2. Manual portal step; not an API gap in Vidyora AI. |

## Production promotion and seller evidence · 15 December 2026

The staging-tested seller workspace release is deployed at [Vidyora AI](https://vidyora.co.in/vidyora-ai/).
The production database backup, migration preflight to schema 21, integrity and foreign-key checks passed.
Public HTTPS health and the Vidyora sign-in redirect passed. The follow-up workbook release passed 48 automated
tests and a staging browser check. It handles the actual 273-column Amazon India Fashion Rings template and
preserves Amazon's machine headers and example row. Its local render was reopened and checked. The four
ring workbooks were registered in the merchant's production workspace for mapping review. A fresh Rings
workbook was downloaded from the Meesho Supplier Panel and added with an explicit official template label.

| Channel | Seller evidence | Buyer-side evidence |
| --- | --- | --- |
| Myntra | Butterfly pendant `VDY-NEC-BUT-01`, style `49164984`, showed Active and Approved in the Partner Portal. | The linked buyer page rendered the pendant with One Size and one unit shown. [Buyer page](https://www.myntra.com/pendant/vidyora/vidyora-gold-plated-animal-shaped-pendants-with-chains/49164984/buy) |
| Flipkart | Seller Hub returned the existing Graceful Leaf ring `VDY-RN-LEAF-01` with zero stock. The configured API returned HTTP 401. | Flipkart indexed the matching buyer page under VidyoraByVidushi. Purchase availability remains unverified. [Buyer page](https://1.www.flipkart.com/vidyora-graceful-leaf-adjustable-finger-ring-stainless-steel-gold-plated/p/itm78174b4d06d31) |
| Meesho | Existing `VIDYORA_Rings_FIXED_v2` bulk upload shows QC Pass for 2/2 catalogues and 15 rows. The portal links catalogue IDs `602565971` and `602565953`. | Buyer routes for both recorded catalogue IDs reported out of stock. The supplier inventory showed active stock for the sample ring. Buyer availability remains unresolved. |
| Amazon India | Seller Central showed zero listed products and six unsubmitted drafts. The VIDYORA catalogue authorisation case reported error 5665 and declined the previous images. | Buyer-side verification depends on approval of the brand and a published offer. |

The Amazon case asks for original photos of the product and packaging from all six sides, showing exact,
permanently affixed VIDYORA branding. Use a matching product and packaging photo set for the next application.
The observed portal results predate the Vidyora AI release. Fresh workbook submission and its processing report
are separate acceptance checks.

ContentVerse SMTP authenticated successfully on the production host and accepted one self-test addressed to
its own mailbox. A follow-up read-only IMAP check located the message in the ContentVerse inbox. The mailbox uses a different
domain. The Vidyora mailbox initially rejected authentication with the old credential. [GoDaddy Titan alias requirements](https://www.godaddy.com/en-uk/help/what-is-a-professional-email-powered-by-titan-alias-41887)


The dedicated `support@vidyora.co.in` sender now authenticates from production over SMTP TLS. An internal
test email sent from the configured Vidyora AI sender was confirmed in the Vidyora inbox over read-only IMAP.
The updated mailbox credential is stored in the private production configuration for Vidyora AI and the
storefront. Both services passed their post-restart checks, and the PM2 reboot snapshot was verified.
