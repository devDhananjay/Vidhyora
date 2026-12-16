"""Operator-only readiness and non-mutating provider checks."""
import argparse
import base64
import json
import os
import smtplib
import ssl
from io import BytesIO
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener

from PIL import Image

from . import ai, amazon, flipkart, live_billing, native_xls, test_billing, workspaces
from .db import connect, database_path

PROBES = {"ai", "smtp", "amazon", "flipkart", "razorpay", "razorpay-live", "stage"}


def item(name, status, detail):
    return {"check": name, "status": status, "detail": detail}


def stage_url():
    public = os.getenv("SELLER_AI_PUBLIC_URL", "").rstrip("/")
    try:
        parsed = urlsplit(public)
    except ValueError:
        return None
    prefix = os.getenv("SELLER_AI_PREFIX", "/vidyora-ai").rstrip("/")
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment
            or parsed.path.rstrip("/") != prefix or parsed.hostname in {"localhost", "127.0.0.1", "::1"}
            or "." not in parsed.hostname or os.getenv("SELLER_AI_SECURE_COOKIE") != "1"):
        return None
    return public


def get_json(url, headers=None):
    with build_opener(ai.NoRedirects()).open(Request(url, headers=headers or {}), timeout=14) as response:
        payload = json.loads(response.read(128 * 1024))
    if not isinstance(payload, dict):
        raise ValueError("Unexpected response.")
    return payload


def ai_ping(provider):
    stream = BytesIO()
    Image.new("RGB", (48, 48), (220, 10, 20)).save(stream, "JPEG")
    schema = {"type": "object", "additionalProperties": False, "required": ["colour"],
              "properties": {"colour": {"type": "string", "enum": ["red", "blue", "green"]}}}
    encoded = base64.b64encode(stream.getvalue()).decode()
    payload, _, _ = ai.provider_request(
        provider, "Identify the dominant colour in this synthetic test swatch.", [encoded], schema=schema,
        instructions="Return only the colour in the supplied JSON schema.",
    )
    if json.loads(payload) != {"colour": "red"}:
        raise ValueError("Synthetic vision response was unexpected.")


def check_mail(config):
    host, _, _ = config
    mail_user = os.getenv("SELLER_AI_SMTP_USER")
    password = os.getenv("SELLER_AI_SMTP_PASSWORD")
    if bool(mail_user) != bool(password):
        raise ValueError("SMTP authentication settings are incomplete.")
    with smtplib.SMTP_SSL(host, int(os.getenv("SELLER_AI_SMTP_PORT", "465")), timeout=10, context=ssl.create_default_context()) as smtp:
        if mail_user:
            smtp.login(mail_user, password)
        code, _ = smtp.noop()
        if code != 250:
            raise ValueError("The SMTP server did not confirm connectivity.")


def check_razorpay(config):
    key, secret, _, plans = config
    authorization = base64.b64encode(f"{key}:{secret}".encode()).decode()
    for identifier in set(plans.values()):
        data = get_json("https://api.razorpay.com/v1/plans/" + identifier, {"Authorization": "Basic " + authorization})
        if data.get("id") != identifier:
            raise ValueError("The Razorpay Test Mode plan was not found.")
    return authorization


def razorpay_receipt(connection, org, authorization=None):
    if not connection or not org:
        return item("Razorpay webhook", "pending", "Select a test workspace with a recorded callback.")
    row = connection.execute(
        "SELECT s.provider_id,s.status FROM test_subscriptions s JOIN razorpay_test_events e ON e.provider_id=s.provider_id"
        " WHERE s.org_id=? AND s.status IN ('active','completed','cancelled','paused') ORDER BY e.received_at DESC LIMIT 1",
        (org,),
    ).fetchone()
    if not row:
        return item("Razorpay webhook", "pending", "No signed test callback has been recorded for this workspace.")
    if authorization is None:
        return item("Razorpay webhook", "recorded", "A signed local test callback exists. Online Test Mode reconciliation is required.")
    reply = get_json("https://api.razorpay.com/v1/subscriptions/" + row["provider_id"], {"Authorization": "Basic " + authorization})
    if reply.get("id") != row["provider_id"] or reply.get("status") != row["status"]:
        return item("Razorpay webhook", "pending", "The provider and local webhook state do not match yet.")
    return item("Razorpay webhook", "verified", "Test Mode subscription state matches the recorded signed callback.")


def status(probes=frozenset(), *, org=None, amazon_sku=None, flipkart_sku=None, connection=None):
    def configuration(check, describe):
        try:
            value = check()
        except (ValueError, RuntimeError):
            return None, item(describe, "blocked", "Check the dedicated staging configuration.")
        return value, None

    def run(label, enabled, probe, success, missing, configured="Configuration present. Online verification has not been run."):
        if not enabled:
            return item(label, "pending", missing)
        if probe is None:
            return item(label, "configured", configured)
        try:
            probe()
        except HTTPError as error:
            return item(label, "failed", f"Remote verification returned HTTP {error.code}.")
        except Exception:
            # Provider responses may include credentials or seller data. Keep readiness output redacted.
            return item(label, "failed", "The online verification did not pass. Check provider configuration and authorization.")
        return item(label, "verified", success)

    results = []
    configured, problem = configuration(ai.providers, "AI vision")
    live = [provider for provider in configured or () if provider.name != "development"]
    if problem:
        results.append(problem)
    elif not live:
        results.append(item("AI vision", "pending", "No dedicated live provider is configured."))
    else:
        for provider in live:
            results.append(run("AI vision · " + provider.name, True, (lambda p=provider: ai_ping(p)) if "ai" in probes else None,
                               "Synthetic image recognition passed.", "Configure dedicated model and provider credentials."))

    mail, problem = configuration(workspaces.mail_settings, "SMTP")
    results.append(problem or run("SMTP", mail, (lambda: check_mail(mail)) if "smtp" in probes else None,
                                  "TLS connectivity and configured authentication passed. No message was sent.",
                                  "Configure a dedicated sender, SMTP host and Vidyora AI public URL."))

    amazon_cfg = amazon.config_for(org) if org else None
    flipkart_cfg = flipkart.connection(org) if org else None
    results.append(run("Amazon India", amazon_cfg,
                       (lambda: amazon.listing_request(amazon_cfg, amazon_sku) if amazon_sku else amazon.access_token(amazon_cfg))
                       if "amazon" in probes else None, "Seller authorization check passed. No listing was modified.",
                       "Configure Amazon credentials for the selected workspace."))
    results.append(run("Flipkart", flipkart_cfg,
                       (lambda: flipkart.seller_call(flipkart_cfg, flipkart_sku) if flipkart_sku else flipkart.flipkart_token(flipkart_cfg))
                       if "flipkart" in probes else None, "Seller authorization check passed. No listing was modified.",
                       "Configure Flipkart credentials for the selected workspace."))

    razor, problem = configuration(test_billing.settings, "Razorpay Test Mode")
    if razor and "razorpay" in probes:
        try:
            authorization = check_razorpay(razor)
        except HTTPError as error:
            results.append(item("Razorpay Test Mode", "failed", f"Test Mode verification returned HTTP {error.code}."))
        except Exception:
            results.append(item("Razorpay Test Mode", "failed", "Configured Test Mode plans could not be independently verified."))
        else:
            results.append(item("Razorpay Test Mode", "verified", "Configured Test Mode plans are accessible. No checkout was created."))
            try:
                results.append(razorpay_receipt(connection, org, authorization))
            except Exception:
                results.append(item("Razorpay webhook", "failed", "Recorded webhook state could not be reconciled with Test Mode."))
    else:
        results.append(problem or run("Razorpay Test Mode", razor, None, "", "Configure a test key, webhook secret and Test Mode plans."))
        results.append(razorpay_receipt(connection, org))

    live_auth = live_billing.credentials()
    live_cfg = live_billing.settings()
    if live_auth and "razorpay-live" in probes:
        try:
            listing = live_billing.remote(live_auth, "plans?count=1")
            if not isinstance(listing.get("items"), list):
                raise ValueError("Expected provider plans.")
            results.append(item("Razorpay Live access", "verified", "Authenticated read-only account lookup passed."))
        except HTTPError as error:
            results.append(item("Razorpay Live access", "failed", f"Live Mode verification returned HTTP {error.code}."))
        except (ValueError, OSError):
            results.append(item("Razorpay Live access", "failed", "Live provider plans could not be read."))
    else:
        results.append(run("Razorpay Live access", live_auth, None, "", "Configure Live Mode credentials in the server secret store."))
    results.append(item("Razorpay live checkout", "configured" if live_cfg else "pending",
                        "Verify configured plan prices and the live webhook before opening checkout." if live_cfg else
                        "Set approved monthly plans, cycle count, and a dedicated Live webhook signing secret."))

    public = stage_url()
    def stage_ping():
        if get_json(public + "/api/health").get("status") != "ok":
            raise ValueError("Invalid stage health.")
    results.append(run("HTTPS staging", public, stage_ping if "stage" in probes else None, "The configured staging health route is reachable.",
                       "Set a staging HTTPS URL matching the app prefix and enable secure cookies."))
    results.append(item("Native BIFF8 exporter", "available" if native_xls.available() else "pending",
                        "Template-specific preservation is checked on export." if native_xls.available() else "Prepare the isolated Java XLS helper."))
    results.append(item("Marketplace live writes", "enabled" if (amazon_cfg and amazon_cfg.live) or (flipkart_cfg and flipkart_cfg["live"]) else "disabled",
                        "The release verifier does not submit or modify listings."))
    return results


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--online", action="append", choices=sorted(PROBES), default=[],
                     help="Opt in to one provider probe. The AI probe sends one synthetic image and may consume provider credits.")
    cli.add_argument("--workspace-id", help="Workspace UUID printed by the Vidyora AI workspace-id command.")
    cli.add_argument("--amazon-sku", help="Optional SKU for a read-only Amazon lookup.")
    cli.add_argument("--flipkart-sku", help="Optional SKU for a read-only Flipkart lookup.")
    cli.add_argument("--json", action="store_true")
    args = cli.parse_args()
    path = database_path()
    connection = connect(path) if path.is_file() else None
    try:
        if args.workspace_id and connection and not connection.execute("SELECT 1 FROM organizations WHERE id=?",
                                                                       (args.workspace_id,)).fetchone():
            cli.error("The selected workspace does not exist in the dedicated database.")
        results = status(set(args.online), org=args.workspace_id, amazon_sku=args.amazon_sku,
                         flipkart_sku=args.flipkart_sku, connection=connection)
    finally:
        if connection is not None:
            connection.close()
    if args.json:
        print(json.dumps(results, indent=2, ensure_ascii=False))
    else:
        for result in results:
            print(f"{result['status'].upper():12} {result['check']} · {result['detail']}")
    return int(any(entry["status"] == "failed" for entry in results))


if __name__ == "__main__":
    raise SystemExit(main())
