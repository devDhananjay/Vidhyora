"""Opt-in Razorpay sandbox checkout and verification, with no live-mode keys."""
import base64
import hashlib
import hmac
import json
import os
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener

from flask import abort, g, jsonify, request

from .ai import NoRedirects
from .catalogue import Invalid, now
from .db import db, limit, uid, write
from .workspaces import audit

PLAN = re.compile(r"plan_[A-Za-z0-9]+")
SUBSCRIPTION = re.compile(r"sub_[A-Za-z0-9]+")
STATES = {"authenticated", "active", "pending", "halted", "cancelled", "completed", "expired", "paused"}
TERMINAL = {"cancelled", "completed", "expired"}
EVENTS = {"subscription." + event for event in (
    "authenticated", "activated", "charged", "pending", "halted",
    "cancelled", "completed", "paused", "resumed", "updated",
)}


def settings():
    if os.getenv("SELLER_AI_RAZORPAY_TEST_ENABLED") != "1":
        return None
    key_id = os.getenv("SELLER_AI_RAZORPAY_TEST_KEY_ID", "")
    secret = os.getenv("SELLER_AI_RAZORPAY_TEST_KEY_SECRET", "")
    webhook = os.getenv("SELLER_AI_RAZORPAY_TEST_WEBHOOK_SECRET", "")
    try:
        plans = json.loads(os.getenv("SELLER_AI_RAZORPAY_TEST_PLANS", "{}"))
    except ValueError:
        return None
    if not re.fullmatch(r"rzp_test_[A-Za-z0-9]+", key_id) or not secret or not webhook or (
        not isinstance(plans, dict) or not plans or any(not isinstance(value, str) or not PLAN.fullmatch(value) for value in plans.values())
    ):
        return None
    return key_id, secret, webhook, plans


def create_remote(config, remote_plan, checkout_id):
    key, secret, _, _ = config
    auth = base64.b64encode(f"{key}:{secret}".encode()).decode()
    req = Request("https://api.razorpay.com/v1/subscriptions", json.dumps({
        "plan_id": remote_plan, "total_count": 1, "quantity": 1, "customer_notify": False,
        "expire_by": int(time.time()) + 1800, "notes": {"vidyora_test_checkout": checkout_id},
    }).encode(), {"Authorization": "Basic " + auth, "Content-Type": "application/json"})
    with build_opener(NoRedirects()).open(req, timeout=15) as response:
        return json.loads(response.read(64 * 1024))


def safe_checkout_url(url):
    if not isinstance(url, str):
        return False
    parsed = urlsplit(url)
    return parsed.scheme == "https" and parsed.netloc in {"rzp.io", "razorpay.me", "rzp.page", "api.razorpay.com"} and bool(parsed.path.strip("/"))


def put_routes(api, body, string):
    @api.get("/api/billing/test")
    def test_subscription_settings():
        config = settings()
        if config is None:
            return jsonify(enabled=False)
        plans = [dict(row) for row in db().execute("SELECT id,name,monthly_paise FROM plans ORDER BY id")
                 if row["id"] in config[3]]
        history = [dict(row) for row in db().execute(
            "SELECT id,plan_id,status,checkout_url,created_at,updated_at FROM test_subscriptions WHERE org_id=?"
            " ORDER BY created_at DESC,rowid DESC LIMIT 30", (g.org,),
        )]
        return jsonify(enabled=True, plans=plans, subscriptions=history)

    @api.post("/api/billing/test")
    def start_test_checkout():
        if g.member["role"] != "owner":
            abort(403, description="Only workspace owners can start a sandbox checkout.")
        config = settings()
        if config is None:
            return jsonify(error="Razorpay sandbox billing is disabled."), 503
        plan_id = string(body().get("plan"), 40, "Plan")
        remote_plan = config[3].get(plan_id)
        if not remote_plan or not db().execute("SELECT 1 FROM plans WHERE id=?", (plan_id,)).fetchone():
            raise Invalid("Choose a plan configured for the Razorpay sandbox.")
        if not limit(db(), "sandbox_checkout", g.org, 5, 3600):
            return jsonify(error="Sandbox checkout limit reached. Try again later."), 429
        with write(db()):
            prior = db().execute(
                "SELECT id,status,checkout_url FROM test_subscriptions WHERE org_id=? AND plan_id=?"
                " AND status IN ('requesting','created','authenticated','active','pending','halted','paused','unknown')",
                (g.org, plan_id),
            ).fetchone()
            if prior:
                if prior["checkout_url"]:
                    return jsonify(checkout=dict(prior))
                return jsonify(error="A sandbox checkout is pending reconciliation. Check Razorpay Test Mode before retrying."), 409
            identifier = uid()
            db().execute(
                "INSERT INTO test_subscriptions (org_id,id,plan_id,provider_plan,status,created_at,updated_at) VALUES (?,?,?,?,'requesting',?,?)",
                (g.org, identifier, plan_id, remote_plan, now(), now()),
            )
        try:
            result = create_remote(config, remote_plan, identifier)
            if not isinstance(result, dict) or not isinstance(result.get("id"), str) or not SUBSCRIPTION.fullmatch(result["id"]) or (
                result.get("plan_id") != remote_plan or not safe_checkout_url(result.get("short_url"))
            ):
                raise ValueError("Unexpected sandbox subscription")
        except HTTPError as error:
            state = "failed" if error.code in {400, 401, 403, 404, 429} else "unknown"
            db().execute("UPDATE test_subscriptions SET status=?,updated_at=? WHERE org_id=? AND id=?",
                         (state, now(), g.org, identifier))
            return jsonify(error=f"Razorpay Test Mode rejected the request ({error.code})."), 502
        except (URLError, OSError, ValueError):
            db().execute("UPDATE test_subscriptions SET status='unknown',updated_at=? WHERE org_id=? AND id=?",
                         (now(), g.org, identifier))
            return jsonify(error="Sandbox checkout outcome is unknown. Check Razorpay Test Mode before retrying."), 502
        with write(db()):
            db().execute("UPDATE test_subscriptions SET status='created',provider_id=?,checkout_url=?,updated_at=? WHERE org_id=? AND id=?",
                         (result["id"], result["short_url"], now(), g.org, identifier))
            audit(db(), g.org, g.member["user_id"], "billing.sandbox_created", f"Sandbox checkout created for {plan_id}.")
        return jsonify(checkout={"id": identifier, "checkout_url": result["short_url"], "status": "created"}), 201

    @api.post("/api/billing/test/webhook")
    def razorpay_test_webhook():
        config = settings()
        if config is None:
            abort(404)
        request.max_content_length = 128 * 1024
        raw = request.get_data()
        signature = request.headers.get("X-Razorpay-Signature", "")
        expected = hmac.new(config[2].encode(), raw, hashlib.sha256).hexdigest()
        if not re.fullmatch(r"[a-fA-F0-9]{64}", signature) or not hmac.compare_digest(expected, signature.lower()):
            abort(403, description="Invalid webhook signature.")
        event_id = request.headers.get("X-Razorpay-Event-Id", "")
        if not 1 <= len(event_id) <= 120:
            raise Invalid("Webhook event identifier is missing.")
        try:
            payload = json.loads(raw)
            if payload.get("event") not in EVENTS:
                return jsonify(ignored=True)
            entry = payload["payload"]["subscription"]["entity"]
            provider, remote_plan, state, stamp = entry["id"], entry["plan_id"], entry["status"], payload["created_at"]
            if not isinstance(provider, str) or not SUBSCRIPTION.fullmatch(provider) or state not in STATES or (
                type(stamp) is not int or not 0 < stamp <= int(time.time()) + 300
            ):
                raise ValueError
        except (ValueError, TypeError, KeyError, AttributeError):
            raise Invalid("Invalid subscription webhook payload.") from None
        with write(db()):
            checkout = db().execute("SELECT * FROM test_subscriptions WHERE provider_id=? AND provider_plan=?",
                                    (provider, remote_plan)).fetchone()
            if not checkout:
                return jsonify(ignored=True)
            if not db().execute("INSERT OR IGNORE INTO razorpay_test_events VALUES (?,?,?)",
                                (event_id, provider, now())).rowcount:
                return jsonify(duplicate=True)
            if stamp < checkout["event_time"] or checkout["status"] in TERMINAL:
                return jsonify(ignored=True)
            db().execute("UPDATE test_subscriptions SET status=?,event_time=?,updated_at=? WHERE provider_id=?",
                         (state, stamp, now(), provider))
            audit(db(), checkout["org_id"], "razorpay-test", "billing.sandbox_event", f"Sandbox status changed to {state}.")
        return jsonify(ok=True)
