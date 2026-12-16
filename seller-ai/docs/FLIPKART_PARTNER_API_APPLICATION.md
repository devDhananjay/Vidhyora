# Flipkart Partner / Third-Party API — application draft

Use this when registering at [Flipkart Partner Services](https://www.partner.flipkart.com/register) with **API Partner = Yes**, then creating the app under **Profile → Manage API Access**.

Official API docs: https://www.seller.flipkart.com/api-docs/FMSAPI.html

---

## Registration form (copy-paste)

| Field | Suggested value |
|-------|-----------------|
| **Business / company name** | Vidyora (brand: VIDYORA) |
| **Product / application name** | Vidyora AI |
| **Website** | https://vidyora.co.in |
| **Product URL** | https://vidyora.co.in/vidyora-ai/ |
| **Category / service** | Software Solutions · Cataloging / Seller tools |
| **API Partner?** | **Yes** |
| **Contact email** | support@vidyora.co.in *(or ops@vidyora.co.in)* |
| **Support phone** | *(add registered mobile)* |
| **GST / legal entity** | *(fill exact registered name + GSTIN)* |

---

## Application name & description (Manage API Access)

**Application name:** `Vidyora AI — Marketplace Listing`

**Application description (short):**

> Vidyora AI helps Indian jewellery and home-décor sellers create marketplace-ready Flipkart / Shopsy listings from product photos. Sellers authorize Vidyora AI once; we then prepare listing attributes (title, description, HSN/GST, manufacturer, price, stock, images) against Flipkart category rules and sync inventory/price updates for authorized seller accounts. We do not share self-access credentials; sellers grant access via Flipkart OAuth.

**Application description (longer — if a free-text box allows):**

> **Problem:** Sellers waste hours mapping photos into Flipkart bulk workbooks and fixing QC failures (HSN, stock floors, manufacturer address, jewellery vertical mismatches).  
> **Product:** Vidyora AI (https://vidyora.co.in/vidyora-ai/) is a catalogue + listing assistant for Flipkart and Meesho-first sellers. AI drafts attributes from photos; workspace defaults fill manufacturer/GST; Go Live prepares QC-aware listing data.  
> **API use:** As a third-party application we need seller-authorized access to Listing APIs (create/update listing, update inventory, update price, read listing status) so authorized sellers can publish and maintain catalogue without pasting credentials into our product.  
> **Security:** OAuth Authorization Code flow only; HTTPS redirect; tokens stored encrypted per workspace; no resale of seller data; sellers can revoke access from Seller Hub.  
> **Scale:** Starting with Vidyora’s own jewellery/décor catalogue and early invited sellers; designed as multi-seller SaaS under Flipkart Partner rules.

---

## Redirect URL (required HTTPS)

Register exactly:

```text
https://vidyora.co.in/vidyora-ai/api/flipkart/oauth/callback
```

Optional second redirect (if Flipkart allows multiple):

```text
https://vidyora.co.in/vidyora-ai/api/flipkart/oauth/callback/
```

> Note: Endpoint can be wired after app ID/secret are issued. Do **not** use localhost. Keep path stable once approved.

---

## APIs / scopes to request (in ticket or description)

Priority for Vidyora AI Go Live → silent publish:

1. **Listings** — create / update listing (`/sellers/listings/v3`, update)
2. **Inventory** — update stock by location (`/sellers/listings/v3/update/inventory`)
3. **Price** — MRP / selling price (`/sellers/listings/v3/update/price`)
4. **Read listing** — get listing by SKU (status / QC feedback)
5. Later: orders / notifications (not required for v1 listing publish)

Environments: sandbox first (`sandbox-api.flipkart.net`), then production (`api.flipkart.net`).

---

## Message to Flipkart (email / partner ticket after register)

**Subject:** API Partner verification — Vidyora AI (Software / Cataloging)

```text
Hello Flipkart Partner / API team,

We have registered on the Partner Dashboard as an API Partner for product “Vidyora AI”.

Company: Vidyora
Product: https://vidyora.co.in/vidyora-ai/
Website: https://vidyora.co.in
Contact: support@vidyora.co.in

Vidyora AI is a seller SaaS that helps jewellery and décor sellers prepare Flipkart/Shopsy-ready listings from photos (catalogue attributes, HSN/GST, manufacturer, price, stock) and, with seller authorization, sync listing create/update, inventory, and price via Seller APIs.

Please verify our partner profile so we can create a Third-Party Application with redirect URL:
https://vidyora.co.in/vidyora-ai/api/flipkart/oauth/callback

We will use Authorization Code flow only (no sharing of seller self-access apps). Happy to share a short demo or architecture note if needed.

Thank you,
[Name]
[Designation], Vidyora
[Phone]
```

---

## After approval — internal checklist

1. Save `appid` + `app-secret` in production secrets (`SELLER_AI_FLIPKART_*`); never commit.
2. Implement OAuth callback at the redirect URL above; store refresh/access tokens per org.
3. Flip `SELLER_AI_FLIPKART_ENABLED=1` for the workspace after sandbox listing create succeeds.
4. Keep current Go Live file handoff as fallback until API publish is stable.

---

## Related links

- Partner register: https://www.partner.flipkart.com/register  
- Partner home: https://partners.flipkart.com/landing/home-page  
- Seller API docs: https://www.seller.flipkart.com/api-docs/FMSAPI.html  
- Auth tutorial: https://seller.flipkart.com/api-docs/listing-api-docs/authTut.html  
