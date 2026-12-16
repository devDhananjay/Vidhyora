"""Authorized Flipkart Seller APIs for reading listings and reconciling prices or stock."""
import base64
import hashlib
import json
import os
import re
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, build_opener

from flask import abort, g, jsonify

from .ai import NoRedirects
from .catalogue import Invalid, now
from .db import db, limit, uid, write
from .workspaces import audit

BASE = "https://api.flipkart.net"
TOKEN_LOCK = threading.Lock()
TOKENS = {}


class FlipkartError(Exception):
    def __init__(self, message, uncertain=False):
        super().__init__(message)
        self.uncertain = uncertain


def connection(org):
    client = os.getenv("SELLER_AI_FLIPKART_CLIENT_ID")
    secret = os.getenv("SELLER_AI_FLIPKART_CLIENT_SECRET")
    if os.getenv("SELLER_AI_FLIPKART_ENABLED") != "1" or os.getenv("SELLER_AI_FLIPKART_ORG_ID") != org or not client or not secret:
        return None
    locations = [value.strip() for value in os.getenv("SELLER_AI_FLIPKART_LOCATIONS", "").split(",") if value.strip()]
    if any(not re.fullmatch(r"[A-Za-z0-9_-]{1,120}", value) for value in locations):
        return None
    return {"client": client, "secret": secret, "locations": locations, "live": os.getenv("SELLER_AI_FLIPKART_ALLOW_LIVE") == "1"}


def request_json(request, update=False):
    try:
        with build_opener(NoRedirects()).open(request, timeout=18) as response:
            result = json.loads(response.read(512 * 1024))
            if not isinstance(result, dict):
                raise ValueError
            return result
    except HTTPError as error:
        raise FlipkartError(f"Flipkart returned HTTP {error.code}.", uncertain=update and error.code >= 500) from None
    except (ValueError, OSError, URLError):
        raise FlipkartError("Flipkart's response could not be confirmed.", uncertain=update) from None


def flipkart_token(config):
    identity = hashlib.sha256((config["client"] + "\0" + config["secret"]).encode()).hexdigest()
    with TOKEN_LOCK:
        previous = TOKENS.get(identity)
        if previous and previous[1] > time.monotonic():
            return previous[0]
        authorization = base64.b64encode(f"{config['client']}:{config['secret']}".encode()).decode()
        parameters = urlencode({"grant_type": "client_credentials", "scope": "Seller_Api"})
        reply = request_json(Request(BASE + "/oauth-service/oauth/token?" + parameters,
                                     headers={"Authorization": "Basic " + authorization}))
        token, expires = reply.get("access_token"), reply.get("expires_in")
        if not isinstance(token, str) or not token or type(expires) is not int or expires < 1:
            raise FlipkartError("Flipkart did not issue a usable seller access token.")
        TOKENS.clear()
        TOKENS[identity] = (token, time.monotonic() + min(86400, expires) - 30)
        return token


def seller_call(cfg, sku, operation=None, payload=None):
    headers = {"Authorization": "Bearer " + flipkart_token(cfg), "Content-Type": "application/json; charset=utf-8"}
    if operation is None:
        return request_json(Request(BASE + "/sellers/listings/v3/" + quote(sku, safe=""), headers=headers))
    paths = {"price": "/sellers/listings/v3/update/price", "inventory": "/sellers/listings/v3/update/inventory"}
    return request_json(Request(BASE + paths[operation], json.dumps(payload).encode(), headers), update=True)


def update_payload(row, cfg, operation, product_code, location):
    if not isinstance(product_code, str) or not re.fullmatch(r"[A-Za-z0-9]{13,16}", product_code):
        raise Invalid("Enter the 13-to-16-character product ID from this SKU's Flipkart listing.")
    sku = row["sku"]
    if "," in sku or row["status"] != "approved":
        raise Invalid("Select an approved Flipkart SKU.")
    verified = {key: item["value"] for key, item in json.loads(row["attrs"]).items() if item["status"] == "verified"}
    values = {"product_id": product_code}
    if operation == "inventory":
        stock = verified.get("stock")
        if type(stock) is not int or stock < 0 or not isinstance(location, str) or location not in cfg["locations"]:
            raise Invalid("Verify stock in the catalogue and select an operator-approved fulfillment location.")
        values["locations"] = [{"id": location, "inventory": stock}]
    elif operation == "price":
        price, mrp = verified.get("selling_price"), verified.get("mrp")
        if any(type(value) not in {float, int} or not 0 < value <= 100000000 or int(value) != value for value in (price, mrp)) or price > mrp:
            raise Invalid("Flipkart requires verified positive prices in whole INR, at or below MRP.")
        values["price"] = {"mrp": int(mrp), "sellingPrice": int(price), "currency": "INR"}
    else:
        raise Invalid("Select inventory or price reconciliation.")
    return {sku: values}


def put_routes(api, body, scoped_product):
    def require_connection():
        cfg = connection(g.org)
        if cfg is None:
            raise Invalid("Flipkart is not configured for this workspace.")
        if g.member["role"] != "owner":
            abort(403, description="Only the authorized workspace owner can use the Flipkart connection.")
        return cfg

    @api.get("/api/flipkart")
    def flipkart_settings():
        cfg = connection(g.org) if g.member["role"] == "owner" else None
        if not cfg:
            return jsonify(enabled=False)
        history = [dict(row) for row in db().execute(
            "SELECT f.id,f.operation,f.status,f.created_at,p.sku FROM flipkart_updates f"
            " JOIN products p ON f.org_id=p.org_id AND f.product_id=p.id"
            " WHERE f.org_id=? ORDER BY f.created_at DESC,f.rowid DESC LIMIT 50", (g.org,)
        )]
        return jsonify(enabled=True, live=cfg["live"], locations=cfg["locations"], history=history)

    @api.post("/api/flipkart/listing")
    def read_listing():
        cfg = require_connection()
        identifier = body().get("product_id")
        if not isinstance(identifier, str):
            raise Invalid("Choose a catalogue product.")
        row = scoped_product(identifier)
        if not limit(db(), "flipkart_lookup", g.org, 60, 3600):
            return jsonify(error="Flipkart listing lookup limit reached."), 429
        try:
            result = seller_call(cfg, row["sku"])
        except FlipkartError as error:
            return jsonify(error=str(error)), 502
        available = result.get("available", {})
        data = available.get(row["sku"]) if isinstance(available, dict) else None
        return jsonify(sku=row["sku"], listing=data)

    @api.post("/api/flipkart/reconcile")
    def reconcile():
        cfg = require_connection()
        data = body()
        identifier = data.get("product_id")
        if not isinstance(identifier, str):
            raise Invalid("Choose a catalogue product.")
        row = scoped_product(identifier)
        operation = data.get("operation")
        payload = update_payload(row, cfg, operation, data.get("marketplace_product_id"), data.get("location"))
        if data.get("submit") is not True:
            return jsonify(product_version=row["version"], payload=payload)
        if not cfg["live"]:
            abort(403, description="Live Flipkart updates are disabled for this connection.")
        if data.get("confirm_sku") != row["sku"] or data.get("product_version") != row["version"]:
            raise Invalid("Confirm the seller SKU and the current catalogue version before sending updates.")
        if not limit(db(), "flipkart_update", g.org, 20, 3600):
            return jsonify(error="Flipkart update limit reached."), 429
        try:
            existing = seller_call(cfg, row["sku"])
        except FlipkartError as error:
            return jsonify(error=str(error)), 502
        items = existing.get("available")
        remote = items.get(row["sku"]) if isinstance(items, dict) else None
        if not isinstance(remote, dict) or remote.get("product_id") != data.get("marketplace_product_id"):
            raise Invalid("The supplied product ID does not match the authorized Flipkart listing.")
        if operation == "inventory" and not any(
            isinstance(location, dict) and location.get("id") == data.get("location")
            for location in (remote.get("locations") or [])
        ):
            raise Invalid("The selected fulfillment location was not found on this Flipkart listing.")
        serialized = json.dumps(payload, sort_keys=True)
        fingerprint = hashlib.sha256(json.dumps([cfg["client"], operation, row["version"], serialized]).encode()).hexdigest()
        legacy_fingerprint = hashlib.sha256((cfg["client"] + operation + serialized).encode()).hexdigest()
        identifier = uid()
        with write(db()):
            if scoped_product(row["id"])["version"] != row["version"]:
                return jsonify(error="The master product changed. Preview the update again."), 409
            if db().execute("SELECT 1 FROM flipkart_updates WHERE org_id=? AND product_id=? AND operation=?"
                            " AND status IN ('sending','unknown')", (g.org, row["id"], operation)).fetchone():
                return jsonify(error="An earlier Flipkart update is unresolved. Review the seller-panel outcome."), 409
            if operation == "inventory" and db().execute("SELECT 1 FROM order_stock_outbox WHERE org_id=? AND product_id=?"
                                                         " AND marketplace='flipkart' AND status IN ('queued','sending','unknown')",
                                                         (g.org, row["id"])).fetchone():
                return jsonify(error="An automatic Flipkart stock delivery still needs reconciliation."), 409
            if db().execute("SELECT 1 FROM flipkart_updates WHERE org_id=? AND product_id=? AND product_version=?"
                            " AND fingerprint=? AND status='accepted'",
                            (g.org, row["id"], row["version"], legacy_fingerprint)).fetchone():
                return jsonify(error="This update already exists. Review the recorded outcome before retrying."), 409
            if not db().execute("INSERT OR IGNORE INTO flipkart_updates VALUES (?,?,?,?,?,?,?,'sending',NULL,?,?,?)",
                                (g.org, identifier, row["id"], row["version"], operation, serialized, fingerprint,
                                 g.member["user_id"], now(), now())).rowcount:
                return jsonify(error="This update already exists. Review the recorded outcome before retrying."), 409
        try:
            result = seller_call(cfg, row["sku"], operation, payload)
        except FlipkartError as error:
            state = "unknown" if error.uncertain else "failed"
            finding = {"message": str(error)}
        else:
            finding = result.get(row["sku"])
            if not isinstance(finding, dict):
                finding = {"message": "Flipkart did not return an outcome for this SKU."}
                state = "unknown"
            else:
                state = "accepted" if str(finding.get("status", "")).upper() == "SUCCESS" else "rejected"
        with write(db()):
            db().execute("UPDATE flipkart_updates SET status=?,response=?,updated_at=? WHERE org_id=? AND id=?",
                         (state, json.dumps(finding, ensure_ascii=False), now(), g.org, identifier))
            audit(db(), g.org, g.member["user_id"], "flipkart." + operation, f"Flipkart update outcome {state}.")
        return jsonify(status=state, response=finding)
