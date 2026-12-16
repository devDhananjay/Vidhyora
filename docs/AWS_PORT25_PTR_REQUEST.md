# AWS: Unblock Port 25 + Reverse DNS (PTR)

**Forward this to whoever owns the AWS account.**

---

Hey, please follow these steps on your AWS account to unblock outbound Port 25 and set the reverse DNS (PTR) record for the EC2 instance:

### Step 1: Verify DNS + Elastic IP (do this before the form)

1. Make sure the Elastic IP **`3.7.13.124`** is attached to the EC2 instance.
2. Confirm the **forward A record** is live (AWS usually checks this before approving PTR):
   - `relay1.clanvo.co.in` → `3.7.13.124`
3. Quick check (optional):  
   `dig +short relay1.clanvo.co.in`  
   Should return `3.7.13.124`.

---

### Step 2: Open the AWS Request Form

1. Sign in to your AWS account (billing and payment method must be verified and in good standing).
2. Open: https://console.aws.amazon.com/support/contacts#/rdns-limits  
   *(Or search the AWS Console for **"Request to Remove Email Sending Limitations"**.)*

---

### Step 3: Fill Out the Form

- **Email Address:** Your AWS account email (or `admin@clanvo.co.in`)
- **Elastic IP Address:** `3.7.13.124`
- **Reverse DNS Record (PTR):** `relay1.clanvo.co.in`
- **Use Case Description:** *(paste this exact text)*

```text
We are hosting a private, bidirectional business mail server (SMTP + IMAP) on this EC2 instance for our own domain (clanvo.co.in). It is used strictly for low-volume, 1-to-1 company communication and account/system notifications (approximately 50-200 emails per day) — not for bulk, marketing, or unsolicited email campaigns.

Why Amazon SES cannot be used: We require a full self-hosted MTA/IMAP setup with direct server-to-server SMTP delivery, inbound/outbound mailbox synchronization, and a matching forward/reverse DNS (PTR) record for our mail hostname (relay1.clanvo.co.in).

Anti-abuse & security controls in place:
- Closed relay: only authenticated company mailboxes are allowed to send; unauthenticated relaying is disabled.
- Full email authentication: strict SPF, DKIM signing, and DMARC configured on the domain.
- Bounce & complaint handling: automatic hard-bounce suppression, strict per-user rate limits, and active monitoring of postmaster@ and abuse@ addresses.
- Clean IP & host security: outbound port 25 is restricted to the mail daemon only, with TLS enforced.
```

---

### Step 4: After Submitting

1. AWS Trust & Safety usually replies within **24–48 hours** (approval or a follow-up question).
2. Once approved:
   - Allow **outbound Port 25** in the EC2 Security Group (and Network ACL if used).
   - Reply so we can verify PTR and test sending.
