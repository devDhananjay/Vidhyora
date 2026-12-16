"""Explicit Razorpay Live Mode checkout and paid workspace access."""
import base64
import hashlib
import hmac
import json
import os
import re
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener

from flask import abort, g, jsonify, request

from .ai import NoRedirects
from .catalogue import Invalid, now
from .db import db, limit, uid, write
from .test_billing import EVENTS, PLAN, STATES, SUBSCRIPTION, TERMINAL, safe_checkout_url
from .workspaces import audit

OPEN = ("requesting", "created", "authenticated", "active", "pending", "halted", "paused", "unknown")
PAYMENT = re.compile(r"pay_[A-Za-z0-9]+")


def credentials():
    key = os.getenv("SELLER_AI_RAZORPAY_LIVE_KEY_ID", "")
    secret = os.getenv("SELLER_AI_RAZORPAY_LIVE_KEY_SECRET", "")
    return (key, secret) if re.fullmatch(r"rzp_live_[A-Za-z0-9]+", key) and secret else None


def signing_secret():
    return os.getenv("SELLER_AI_RAZORPAY_LIVE_WEBHOOK_SECRET", "")


def settings():
    auth = credentials()
    if os.getenv("SELLER_AI_RAZORPAY_LIVE_ENABLED") != "1" or not auth or not signing_secret():
        return None
    try:
        mapping = json.loads(os.getenv("SELLER_AI_RAZORPAY_LIVE_PLANS", "{}"))
        cycles = int(os.getenv("SELLER_AI_RAZORPAY_LIVE_CYCLES", "0"))
    except (ValueError, TypeError):
        return None
    if not isinstance(mapping, dict) or not mapping or not 1 <= cycles <= 120 or any(
        not re.fullmatch(r"[a-z0-9_-]{1,40}", local) or not isinstance(remote, str) or not PLAN.fullmatch(remote)
        for local, remote in mapping.items()
    ) or len(set(mapping.values())) != len(mapping):
        return None
    return auth, mapping, cycles


def remote(auth, path, payload=None):
    authorization = base64.b64encode(":".join(auth).encode()).decode()
    req = Request("https://api.razorpay.com/v1/" + path, None if payload is None else json.dumps(payload).encode(),
                  {"Authorization": "Basic " + authorization, "Content-Type": "application/json"})
    with build_opener(NoRedirects()).open(req, timeout=15) as response:
        result = json.loads(response.read(128 * 1024))
    if not isinstance(result, dict):
        raise ValueError("Unexpected Razorpay response.")
    return result


def match_plan(auth, provider_plan, amount):
    result = remote(auth, "plans/" + provider_plan)
    item = result.get("item")
    if not isinstance(item, dict) or (result.get("id"), result.get("period"), result.get("interval"),
                                     item.get("amount"), item.get("currency")) != (provider_plan, "monthly", 1, amount, "INR"):
        raise Invalid("The live Razorpay plan must match the workspace monthly INR price.")


def put_routes(api, body, string):
    def require_owner():
        if g.member["role"] != "owner":
            abort(403, description="Only the workspace owner can manage live billing.")

    @api.get("/api/billing/live")
    def live_subscription_settings():
        config = settings()
        subscriptions = [dict(row) for row in db().execute(
            "SELECT id,plan_id,amount,status,checkout_url,paid_through,cancel_scheduled,updated_at"
            " FROM live_subscriptions WHERE org_id=? ORDER BY rowid DESC LIMIT 20", (g.org,),
        )]
        for row in subscriptions:
            if g.member["role"] != "owner" or row["status"] != "created":
                row["checkout_url"] = None
        plans = [dict(row) for row in db().execute("SELECT id,name,monthly_paise FROM plans WHERE monthly_paise>0 ORDER BY id")
                 if config and row["id"] in config[1]]
        return jsonify(enabled=config is not None, plans=plans, cycles=config[2] if config else None, subscriptions=subscriptions)

    @api.post("/api/billing/live")
    def start_live_checkout():
        require_owner()
        config = settings()
        if not config:
            abort(503, description="Live checkout requires the approved Razorpay plans and signing configuration.")
        data = body()
        plan_id = string(data.get("plan"), 40, "Plan")
        if data.get("confirm_recurring") is not True or data.get("cycles") != config[2]:
            raise Invalid("Review the recurring price and confirm the live checkout.")
        plan = db().execute("SELECT monthly_paise FROM plans WHERE id=? AND monthly_paise>0", (plan_id,)).fetchone()
        remote_plan = config[1].get(plan_id)
        if not plan or not remote_plan or plan["monthly_paise"] != data.get("monthly_paise"):
            raise Invalid("The available price or plan changed. Refresh the billing page.")
        if not limit(db(), "live_checkout", g.org, 5, 3600):
            return jsonify(error="Live checkout limit reached. Try again later."), 429
        amount = plan["monthly_paise"]
        try:
            match_plan(config[0], remote_plan, amount)
        except Invalid:
            raise
        except (HTTPError, URLError, OSError, ValueError):
            return jsonify(error="Razorpay could not verify the live plan and price."), 502
        identifier = uid()
        with write(db()):
            placeholders = ",".join("?" for _ in OPEN)
            existing = db().execute(
                f"SELECT id,status,checkout_url,plan_id FROM live_subscriptions WHERE org_id=? AND status IN ({placeholders})",
                (g.org, *OPEN),
            ).fetchone()
            if existing:
                if existing["plan_id"] == plan_id and existing["status"] == "created" and safe_checkout_url(existing["checkout_url"]):
                    return jsonify(checkout=dict(existing))
                return jsonify(error="Review the existing live subscription before opening another checkout."), 409
            if db().execute("SELECT 1 FROM plans WHERE id=? AND monthly_paise=?", (plan_id, amount)).fetchone() is None:
                return jsonify(error="The price changed. Review the billing page first."), 409
            db().execute(
                "INSERT INTO live_subscriptions (org_id,id,plan_id,provider_plan,amount,status,created_at,updated_at)"
                " VALUES (?,?,?,?,?,'requesting',?,?)", (g.org, identifier, plan_id, remote_plan, amount, now(), now()),
            )
        try:
            result = remote(config[0], "subscriptions", {
                "plan_id": remote_plan, "total_count": config[2], "quantity": 1, "customer_notify": False,
                "expire_by": int(time.time()) + 1800, "notes": {"vidyora_live_checkout": identifier},
            })
            remote_id, url = result.get("id"), result.get("short_url")
            if not isinstance(remote_id, str) or not SUBSCRIPTION.fullmatch(remote_id) or result.get("plan_id") != remote_plan or not safe_checkout_url(url):
                raise ValueError("Unexpected live subscription.")
        except (URLError, OSError, ValueError) as error:
            status = "failed" if isinstance(error, HTTPError) and error.code in {400,401,403,404,429} else "unknown"
            db().execute("UPDATE live_subscriptions SET status=?,updated_at=? WHERE org_id=? AND id=?",
                         (status, now(), g.org, identifier))
            return jsonify(error="Razorpay did not confirm checkout. Check the recorded status before retrying."), 502
        with write(db()):
            db().execute("UPDATE live_subscriptions SET status='created',provider_id=?,checkout_url=?,updated_at=? WHERE org_id=? AND id=?",
                         (remote_id, url, now(), g.org, identifier))
            audit(db(), g.org, g.member["user_id"], "billing.live_checkout", "Workspace owner opened live Razorpay checkout.")
        return jsonify(checkout={"id": identifier, "status": "created", "checkout_url": url}), 201

    @api.post("/api/billing/live/<checkout_id>/refresh")
    def refresh_live_checkout(checkout_id):
        require_owner()
        auth = credentials()
        row = db().execute("SELECT * FROM live_subscriptions WHERE org_id=? AND id=?", (g.org, checkout_id)).fetchone()
        if not auth or not row or not row["provider_id"]:
            abort(404, description="Live subscription was not found.")
        if not limit(db(), "live_checkout_refresh", g.org, 30, 3600):
            return jsonify(error="Subscription lookup limit reached."), 429
        try:
            result = remote(auth, "subscriptions/" + row["provider_id"])
        except (URLError, OSError, ValueError):
            return jsonify(error="Live Razorpay subscription could not be checked."), 502
        state = result.get("status")
        if result.get("id") != row["provider_id"] or result.get("plan_id") != row["provider_plan"] or state not in STATES | {"created"}:
            return jsonify(error="Razorpay did not return the expected subscription."), 502
        with write(db()):
            db().execute(
                "UPDATE live_subscriptions SET status=?,cancel_scheduled=CASE WHEN ? IN ('cancelled','completed','expired')"
                " THEN 0 ELSE cancel_scheduled END,updated_at=? WHERE org_id=? AND id=? AND event_time=? AND status=?",
                (state, state, now(), g.org, checkout_id, row["event_time"], row["status"]),
            )
        return jsonify(status=state)

    @api.post("/api/billing/live/<checkout_id>/cancel")
    def cancel_live_checkout(checkout_id):
        require_owner()
        auth = credentials()
        if not auth or body().get("confirm_cancel") is not True:
            raise Invalid("Confirm cancellation of the recurring subscription.")
        row = db().execute("SELECT * FROM live_subscriptions WHERE org_id=? AND id=?", (g.org, checkout_id)).fetchone()
        if not row or not row["provider_id"]:
            abort(404, description="Live subscription was not found.")
        if row["status"] in TERMINAL or row["cancel_scheduled"]:
            return jsonify(status=row["status"], cancel_scheduled=bool(row["cancel_scheduled"]))
        if not limit(db(), "live_checkout_cancel", g.org, 5, 3600):
            return jsonify(error="Live cancellation limit reached. Try again later."), 429
        scheduled = row["paid_through"] > int(time.time()) and row["status"] in {"active", "authenticated"}
        try:
            result = remote(auth, "subscriptions/" + row["provider_id"] + "/cancel", {"cancel_at_cycle_end": scheduled})
        except (URLError, OSError, ValueError):
            return jsonify(error="Razorpay could not confirm cancellation. Verify the subscription status before retrying."), 502
        if result.get("id") != row["provider_id"] or (
            result.get("status") != "cancelled" and not (scheduled and result.get("has_scheduled_changes") is True)
        ):
            return jsonify(error="Razorpay did not confirm cancellation. Review the subscription in Razorpay."), 502
        db().execute("UPDATE live_subscriptions SET status=CASE WHEN ?='cancelled' THEN 'cancelled' ELSE status END,"
                     "cancel_scheduled=?,updated_at=? WHERE org_id=? AND id=?",
                     (result.get("status"), int(scheduled), now(), g.org, checkout_id))
        return jsonify(status=result.get("status"), cancel_scheduled=scheduled)

    @api.post("/api/billing/live/webhook")
    def razorpay_live_webhook():
        secret = signing_secret()
        if not secret:
            abort(404)
        request.max_content_length = 128 * 1024
        raw = request.get_data()
        signature = request.headers.get("X-Razorpay-Signature", "")
        expected = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
        if not re.fullmatch(r"[a-fA-F0-9]{64}", signature) or not hmac.compare_digest(expected, signature.lower()):
            abort(403, description="Invalid webhook signature.")
        event_id = request.headers.get("X-Razorpay-Event-Id", "")
        if not 1 <= len(event_id) <= 120:
            raise Invalid("Webhook event identifier is missing.")
        try:
            payload = json.loads(raw)
            event = payload.get("event")
            if event not in EVENTS:
                return jsonify(ignored=True)
            entries = payload["payload"]
            subscription = entries["subscription"]["entity"]
            remote_id, remote_plan, state = subscription["id"], subscription["plan_id"], subscription["status"]
            stamp = payload["created_at"]
            if not isinstance(remote_id, str) or not SUBSCRIPTION.fullmatch(remote_id) or state not in STATES or (
                type(stamp) is not int or not 0 < stamp <= int(time.time()) + 300
            ):
                raise ValueError
        except (KeyError, TypeError, ValueError, AttributeError):
            raise Invalid("Invalid live subscription event.") from None
        with write(db()):
            checkout = db().execute("SELECT * FROM live_subscriptions WHERE provider_id=? AND provider_plan=?", (remote_id, remote_plan)).fetchone()
            if not checkout:
                return jsonify(ignored=True)
            if not db().execute("INSERT OR IGNORE INTO razorpay_live_events VALUES (?,?,?)", (event_id, remote_id, now())).rowcount:
                return jsonify(duplicate=True)
            if stamp >= checkout["event_time"] and checkout["status"] not in TERMINAL:
                db().execute("UPDATE live_subscriptions SET status=?,event_time=?,updated_at=? WHERE provider_id=?",
                             (state, stamp, now(), remote_id))
            payment = entries.get("payment")
            payment = payment.get("entity") if isinstance(payment, dict) else None
            if event == "subscription.charged" and isinstance(payment, dict):
                update_paid_access(db(), checkout, payment, subscription, stamp)
        return jsonify(ok=True)


def update_paid_access(connection, checkout, payment, subscription, stamp):
    identifier, end, start = payment.get("id"), subscription.get("current_end"), subscription.get("current_start")
    if not isinstance(identifier, str) or not PAYMENT.fullmatch(identifier) or (
        payment.get("status"), payment.get("currency"), payment.get("amount")
    ) != ("captured", "INR", checkout["amount"]) or (
        type(start) is not int or type(end) is not int or not 0 < start <= stamp < end <= start + 40 * 86400
    ):
        return
    if not connection.execute("INSERT OR IGNORE INTO razorpay_live_payments VALUES (?,?,?,?,?)",
                              (identifier, checkout["provider_id"], checkout["amount"], end, now())).rowcount:
        return
    if end <= checkout["paid_through"]:
        return
    connection.execute("UPDATE live_subscriptions SET paid_through=? WHERE provider_id=?", (end, checkout["provider_id"]))
    current = connection.execute("SELECT provider_id FROM live_plan_access WHERE org_id=?", (checkout["org_id"],)).fetchone()
    if end <= int(time.time()) or (current and current["provider_id"] != checkout["provider_id"] and checkout["paid_through"]) or (
        current is None and checkout["paid_through"]
    ):
        return
    connection.execute("INSERT INTO live_plan_access VALUES (?,?,?,?) ON CONFLICT(org_id) DO UPDATE SET"
                       " provider_id=excluded.provider_id,plan_id=excluded.plan_id,paid_through=excluded.paid_through",
                       (checkout["org_id"], checkout["provider_id"], checkout["plan_id"], end))
    connection.execute("INSERT INTO organization_plans VALUES (?,?,'active',?) ON CONFLICT(org_id) DO UPDATE SET"
                       " plan_id=excluded.plan_id,status='active',updated_at=excluded.updated_at",
                       (checkout["org_id"], checkout["plan_id"], now()))
    audit(connection, checkout["org_id"], "razorpay-live", "billing.live_payment", "Captured subscription payment verified.")
