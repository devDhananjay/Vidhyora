"""Opt-in, workspace-scoped Amazon India SP-API integration."""
import hashlib
import json
import os
import re
import threading
import time
from dataclasses import dataclass
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, build_opener

from flask import abort, g, jsonify

from .ai import NoRedirects
from .catalogue import Invalid, now
from .db import db, limit, uid, write
from .workspaces import audit

MARKETPLACE = "A21TJRUUN4KGV"
LISTINGS_URL = "https://sellingpartnerapi-eu.amazon.com/listings/2021-08-01/items"
TOKEN_URL = "https://api.amazon.com/auth/o2/token"
FIELD = re.compile(r"[a-z][a-z0-9_]{0,63}")
ATTRIBUTE = re.compile(r"[a-zA-Z][a-zA-Z0-9_]{0,119}")
REQUIREMENTS = {"LISTING", "LISTING_PRODUCT_ONLY", "LISTING_OFFER_ONLY"}
MAX_BATCH = 25
TOKEN_LOCK = threading.Lock()
TOKENS = {}


class UpstreamError(Exception):
    def __init__(self, message, uncertain=False, status_code=None):
        super().__init__(message)
        self.uncertain = uncertain
        self.status_code = status_code


@dataclass(frozen=True)
class Config:
    org: str
    seller: str
    client: str
    secret: str
    refresh: str
    live: bool

    @property
    def digest(self):
        return hashlib.sha256((self.org + "\0" + self.seller + "\0" + self.client).encode()).hexdigest()


def config_for(org):
    flags = {key: os.getenv("SELLER_AI_AMAZON_" + key, "") for key in (
        "ORG_ID", "SELLER_ID", "LWA_CLIENT_ID", "LWA_CLIENT_SECRET", "LWA_REFRESH_TOKEN",
    )}
    if os.getenv("SELLER_AI_AMAZON_ENABLED") != "1" or not all(flags.values()) or flags["ORG_ID"] != org:
        return None
    if not re.fullmatch(r"[A-Za-z0-9]{3,40}", flags["SELLER_ID"]):
        return None
    return Config(org, flags["SELLER_ID"], flags["LWA_CLIENT_ID"], flags["LWA_CLIENT_SECRET"],
                  flags["LWA_REFRESH_TOKEN"], os.getenv("SELLER_AI_AMAZON_ALLOW_LIVE") == "1")


def response_json(request, *, submission=False):
    try:
        with build_opener(NoRedirects()).open(request, timeout=18) as response:
            data = json.loads(response.read(512 * 1024))
            if not isinstance(data, dict):
                raise ValueError
            return data
    except HTTPError as error:
        if error.code in {401, 403}:
            raise UpstreamError("Amazon did not authorize the request. Check the seller authorization and listing permissions.") from None
        if error.code == 429:
            raise UpstreamError("Amazon is rate-limiting requests. Try again after reviewing the current submission.") from None
        raise UpstreamError(f"Amazon returned HTTP {error.code}.",
                            uncertain=submission and error.code >= 500, status_code=error.code) from None
    except (URLError, OSError, ValueError):
        raise UpstreamError("Amazon's response could not be confirmed.", uncertain=submission) from None


def access_token(config):
    # Token cache is keyed by connection and refresh-token fingerprint, so rotating a credential discards its cached token.
    key = config.digest + hashlib.sha256(config.refresh.encode()).hexdigest()
    with TOKEN_LOCK:
        current = TOKENS.get(key)
        if current and current[1] > time.monotonic():
            return current[0]
        body = urlencode({
            "grant_type": "refresh_token", "client_id": config.client,
            "client_secret": config.secret, "refresh_token": config.refresh,
        }).encode()
        try:
            response = response_json(Request(TOKEN_URL, body, {"Content-Type": "application/x-www-form-urlencoded"}))
        except UpstreamError as error:
            raise UpstreamError("Could not obtain an Amazon authorization token. Check the configured LWA credentials.") from error
        token, expires = response.get("access_token"), response.get("expires_in")
        if not isinstance(token, str) or not token or type(expires) is not int or expires < 1:
            raise UpstreamError("Amazon returned an invalid authorization response.")
        TOKENS.clear()
        TOKENS[key] = (token, time.monotonic() + min(3600, expires) - 45)
        return token


def listing_request(config, sku, payload=None, *, preview=True, patch=False):
    query = {"marketplaceIds": MARKETPLACE}
    if payload is None:
        query["includedData"] = "summaries,issues,fulfillmentAvailability"
    elif preview:
        query["mode"] = "VALIDATION_PREVIEW"
    endpoint = f"{LISTINGS_URL}/{quote(config.seller, safe='')}/{quote(sku, safe='')}?{urlencode(query)}"
    headers = {"x-amz-access-token": access_token(config), "Content-Type": "application/json", "Accept": "application/json",
               "User-Agent": "VidyoraAI/1.0 (Language=Python)"}
    method = "GET" if payload is None else "PATCH" if patch else "PUT"
    body = None if payload is None else json.dumps(payload, ensure_ascii=False, allow_nan=False).encode()
    return response_json(Request(endpoint, body, headers, method=method), submission=payload is not None and not preview)


def resolve_payload(template, row):
    if not isinstance(template, dict) or not {"productType", "attributes"} <= template.keys() or template.keys() - {
        "productType", "attributes", "requirements",
    }:
        raise Invalid("Use Amazon's productType, requirements and attributes listing payload structure.")
    product_type = template["productType"]
    requirements = template.get("requirements", "LISTING")
    attributes = template["attributes"]
    if not isinstance(product_type, str) or not re.fullmatch(r"[A-Z][A-Z0-9_]{0,99}", product_type) or (
        not isinstance(requirements, str) or requirements not in REQUIREMENTS
    ) or not isinstance(attributes, dict) or not 1 <= len(attributes) <= 150:
        raise Invalid("Enter a product type and mapped attributes from the authorized Amazon category schema.")
    if any(not ATTRIBUTE.fullmatch(key) or not isinstance(value, list) or not value for key, value in attributes.items()):
        raise Invalid("Amazon listing attributes must be nonempty arrays named by the selected schema.")
    attrs = json.loads(row["attrs"])
    verified = {key: entry["value"] for key, entry in attrs.items() if entry["status"] == "verified" and entry["value"] is not None}
    verified["sku"] = row["sku"]
    references = 0

    def resolve(value, depth=0):
        nonlocal references
        if depth > 14:
            raise Invalid("Amazon attributes exceed the maximum nesting depth.")
        if isinstance(value, dict):
            if "$field" in value:
                key = value["$field"]
                if value.keys() != {"$field"} or not isinstance(key, str) or not FIELD.fullmatch(key) or key not in verified:
                    raise Invalid("Each $field reference must identify a verified catalogue attribute.")
                references += 1
                return verified[key]
            if "marketplace_id" in value and value["marketplace_id"] != MARKETPLACE:
                raise Invalid("This connection supports the Amazon India marketplace identifier only.")
            return {key: resolve(item, depth + 1) for key, item in value.items()}
        if isinstance(value, list):
            if len(value) > 120:
                raise Invalid("Amazon attribute arrays may contain up to 120 items.")
            return [resolve(item, depth + 1) for item in value]
        if value is None or type(value) in {str, int, float, bool}:
            return value
        raise Invalid("Unsupported Amazon attribute value.")

    resolved = resolve(attributes)
    if not references:
        raise Invalid("Map at least one verified catalogue attribute with a $field reference.")
    output = {"productType": product_type, "requirements": requirements, "attributes": resolved}
    try:
        size = len(json.dumps(output, allow_nan=False).encode())
    except ValueError:
        raise Invalid("Amazon attributes contain an invalid numeric value.") from None
    if size > 64 * 1024:
        raise Invalid("This listing payload exceeds 64 KB.")
    return output


def sanitize_response(response):
    issues = []
    raw = response.get("issues")
    for entry in raw[:100] if isinstance(raw, list) else []:
        if isinstance(entry, dict):
            issue = {key: str(entry.get(key, ""))[:1200] for key in ("code", "severity", "message")}
            names = entry.get("attributeNames")
            if isinstance(names, list):
                issue["attributes"] = [name for name in names[:20] if isinstance(name, str) and ATTRIBUTE.fullmatch(name)]
            issues.append(issue)
    return {"status": str(response.get("status", ""))[:100],
            "submission_id": str(response.get("submissionId", ""))[:120], "issues": issues}


def product_activity(connection, product_id, version):
    rows = db().execute(
        "SELECT mode,status,product_version,remote_result,updated_at FROM marketplace_submissions"
        " WHERE org_id=? AND connection_digest=? AND product_id=?"
        " ORDER BY updated_at DESC,rowid DESC", (connection.org, connection.digest, product_id),
    )
    activity = {}
    for row in rows:
        if row["mode"] not in activity:
            activity[row["mode"]] = {
                "status": row["status"], "checked_at": row["updated_at"], "stale": row["product_version"] != version,
                "result": json.loads(row["remote_result"]) if row["remote_result"] else None,
            }
        if len(activity) == 2:
            break
    return activity


def publish_conflict(connection, config, validation_id, product_id, payload_digest):
    return connection.execute(
        "SELECT 1 FROM marketplace_submissions WHERE org_id=? AND mode='publish' AND (validation_id=? OR"
        " (connection_digest=? AND product_id=? AND (status IN ('queued','sending','unknown')"
        " OR (payload_digest=? AND status='accepted'))))"
        " UNION ALL SELECT 1 FROM amazon_stock_updates WHERE org_id=? AND connection_digest=? AND product_id=?"
        " AND state IN ('sending','unknown') UNION ALL SELECT 1 FROM order_stock_outbox"
        " WHERE org_id=? AND product_id=? AND marketplace='amazon_in' AND status IN ('queued','sending','unknown') LIMIT 1",
        (config.org, validation_id, config.digest, product_id, payload_digest,
         config.org, config.digest, product_id, config.org, product_id),
    ).fetchone()


def remote_outcome(config, sku, payload, mode):
    try:
        result = sanitize_response(listing_request(config, sku, payload, preview=mode == "preview"))
    except UpstreamError as error:
        state = "unknown" if error.uncertain else "failed"
        return state, error_result(state, str(error))
    errors = any(issue["severity"].upper() == "ERROR" for issue in result["issues"])
    return ("accepted" if result["status"] in {"ACCEPTED", "VALID"} and not errors else "rejected"), result


def error_result(state, message):
    return {"status": state, "submission_id": "", "issues": [{"severity": "ERROR", "message": message}]}


def process_queued(connection):
    if not connection.execute(
        "SELECT 1 FROM marketplace_submissions WHERE (status='queued' AND batch_id IS NOT NULL)"
        " OR (mode='publish' AND status='sending' AND julianday(updated_at)<julianday('now','-2 minutes'))"
        " UNION ALL SELECT 1 FROM amazon_stock_updates WHERE state='sending'"
        " AND julianday(updated_at)<julianday('now','-2 minutes') LIMIT 1"
    ).fetchone():
        return False
    with write(connection):
        connection.execute(
            "UPDATE marketplace_submissions SET status='unknown',remote_result=?,updated_at=?"
            " WHERE mode='publish' AND status='sending' AND julianday(updated_at)<julianday('now','-2 minutes')",
            (json.dumps(error_result("unknown", "Check Amazon for this SKU before resubmitting.")), now()),
        )
        connection.execute(
            "UPDATE amazon_stock_updates SET state='unknown',result=?,updated_at=?"
            " WHERE state='sending' AND julianday(updated_at)<julianday('now','-2 minutes')",
            (json.dumps(error_result("unknown", "Check the current Amazon stock for this SKU.")), now()),
        )
        job = connection.execute(
            "SELECT s.*,p.sku,p.status AS product_status,p.version AS current_version,m.role"
            " FROM marketplace_submissions s JOIN products p ON p.org_id=s.org_id AND p.id=s.product_id"
            " LEFT JOIN members m ON m.org_id=s.org_id AND m.user_id=s.actor"
            " WHERE s.status='queued' AND s.batch_id IS NOT NULL AND NOT EXISTS ("
            " SELECT 1 FROM marketplace_submissions running WHERE running.org_id=s.org_id AND running.mode='publish'"
            " AND running.status='sending') ORDER BY s.created_at,s.rowid LIMIT 1"
        ).fetchone()
        if not job:
            return False
        cfg = config_for(job["org_id"])
        if not cfg or not cfg.live or job["role"] != "owner" or cfg.digest != job["connection_digest"]:
            reason = "Seller approval or the authorized Amazon connection changed. Start a fresh validation."
        elif job["product_status"] != "approved" or job["current_version"] != job["product_version"]:
            reason = "Product changed after validation. Validate the current version before submitting."
        else:
            reason = None
        if reason:
            connection.execute("UPDATE marketplace_submissions SET status='blocked',remote_result=?,updated_at=? WHERE org_id=? AND id=?",
                               (json.dumps(error_result("blocked", reason)), now(), job["org_id"], job["id"]))
            return True
        connection.execute("UPDATE marketplace_submissions SET status='sending',updated_at=? WHERE org_id=? AND id=?",
                           (now(), job["org_id"], job["id"]))
    state, result = remote_outcome(cfg, job["sku"], json.loads(job["payload"]), "publish")
    with write(connection):
        connection.execute("UPDATE marketplace_submissions SET status=?,remote_result=?,updated_at=? WHERE org_id=? AND id=?",
                           (state, json.dumps(result, ensure_ascii=False), now(), job["org_id"], job["id"]))
        audit(connection, job["org_id"], job["actor"], "amazon.batch_publish", f"Amazon listing outcome {state}.")
    return True


def put_routes(api, body, scoped_product):
    def require_connection():
        config = config_for(g.org)
        if config is None:
            raise Invalid("Amazon India is not configured for this workspace.")
        if g.member["role"] != "owner":
            abort(403, description="Only the workspace owner can use the authorized Amazon connection.")
        return config

    @api.get("/api/amazon")
    def connector_status():
        cfg = config_for(g.org) if g.member["role"] == "owner" else None
        if cfg is None:
            return jsonify(enabled=False)
        reports = db().execute(
            "SELECT e.id,e.mode,e.status,e.remote_result,e.created_at,p.sku FROM marketplace_submissions e"
            " JOIN products p ON e.org_id=p.org_id AND e.product_id=p.id WHERE e.org_id=?"
            " ORDER BY e.created_at DESC,e.rowid DESC LIMIT 50", (g.org,)
        )
        return jsonify(enabled=True, live=cfg.live, marketplace_id=MARKETPLACE,
                       reports=[dict(row) | {"remote_result": json.loads(row["remote_result"]) if row["remote_result"] else None} for row in reports])

    def send(config, row, payload, mode, validation_id=None, expected_version=None):
        serialized = json.dumps(payload, sort_keys=True, ensure_ascii=False, allow_nan=False)
        payload_hash = hashlib.sha256(serialized.encode()).hexdigest()
        job = uid()
        with write(db()):
            current = scoped_product(row["id"])
            if current["version"] != row["version"] or (
                expected_version is not None and current["version"] != expected_version
            ) or current["status"] != "approved":
                return jsonify(error="The approved product changed. Validate the current version before submitting."), 409
            if validation_id and publish_conflict(db(), config, validation_id, row["id"], payload_hash):
                return jsonify(error="This validation already has a submission. Review its outcome before trying again."), 409
            db().execute("INSERT INTO marketplace_submissions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)", (
                g.org, job, row["id"], row["version"], config.digest, mode, serialized, payload_hash, "sending",
                None, validation_id, g.member["user_id"], now(), now(),
            ))
        state, result = remote_outcome(config, row["sku"], payload, mode)
        with write(db()):
            db().execute("UPDATE marketplace_submissions SET status=?,remote_result=?,updated_at=? WHERE org_id=? AND id=?",
                         (state, json.dumps(result, ensure_ascii=False), now(), g.org, job))
            audit(db(), g.org, g.member["user_id"], f"amazon.{mode}", f"Amazon listing {mode} outcome {state}.")
        return jsonify(id=job, status=state, result=result)

    @api.post("/api/amazon/validate")
    def validate():
        config = require_connection()
        data = body()
        identifier = data.get("product_id")
        if not isinstance(identifier, str):
            raise Invalid("Choose an approved product.")
        row = scoped_product(identifier)
        if row["status"] != "approved":
            raise Invalid("Approve the master catalogue product before validating it with Amazon.")
        if not limit(db(), "amazon_validate", g.org, 30, 3600):
            return jsonify(error="Amazon validation limit reached."), 429
        payload = resolve_payload(data.get("template"), row)
        return send(config, row, payload, "preview")

    @api.post("/api/amazon/publish")
    def publish():
        config = require_connection()
        if not config.live:
            abort(403, description="Live Amazon submission is disabled for this connection.")
        data = body()
        validation = db().execute("SELECT * FROM marketplace_submissions WHERE org_id=? AND id=? AND mode='preview'",
                                  (g.org, data.get("validation_id") if isinstance(data.get("validation_id"), str) else "")).fetchone()
        if not validation or validation["status"] != "accepted" or validation["connection_digest"] != config.digest:
            raise Invalid("An accepted validation for the current Amazon connection is required.")
        row = scoped_product(validation["product_id"])
        if data.get("confirm_sku") != row["sku"]:
            raise Invalid("Enter the exact seller SKU to confirm a live Amazon listing submission.")
        if not limit(db(), "amazon_publish", g.org, 10, 3600):
            return jsonify(error="Amazon submission limit reached."), 429
        return send(config, row, json.loads(validation["payload"]), "publish", validation["id"], validation["product_version"])

    @api.get("/api/amazon/batches")
    def list_batches():
        cfg = require_connection()
        rows = db().execute(
            "SELECT p.sku,s.id,s.product_id,s.payload_digest FROM marketplace_submissions s"
            " JOIN products p ON p.org_id=s.org_id AND p.id=s.product_id"
            " WHERE s.org_id=? AND s.connection_digest=? AND s.mode='preview' AND s.status='accepted'"
            " AND s.product_version=p.version AND p.status='approved' ORDER BY s.rowid DESC LIMIT 150",
            (g.org, cfg.digest),
        )
        eligible = {}
        for row in rows:
            if row["sku"] not in eligible and not publish_conflict(db(), cfg, row["id"], row["product_id"], row["payload_digest"]):
                eligible[row["sku"]] = {"sku": row["sku"], "validation_id": row["id"]}
        batches = [dict(row) for row in db().execute(
            "SELECT b.id,b.created_at FROM amazon_publish_batches b WHERE b.org_id=? ORDER BY b.rowid DESC LIMIT 15", (g.org,),
        )]
        for batch in batches:
            rows = db().execute(
                "SELECT s.product_id,coalesce(json_extract(r.snapshot,'$.sku'),p.sku) AS sku,s.status,s.remote_result"
                " FROM marketplace_submissions s JOIN products p ON p.org_id=s.org_id AND p.id=s.product_id"
                " LEFT JOIN revisions r ON r.org_id=s.org_id AND r.product_id=s.product_id AND r.version=s.product_version"
                " WHERE s.org_id=? AND s.batch_id=? ORDER BY s.rowid",
                (g.org, batch["id"]),
            )
            batch["entries"] = [dict(row) | {"remote_result": json.loads(row["remote_result"]) if row["remote_result"] else None}
                                for row in rows]
        return jsonify(live=cfg.live, maximum=MAX_BATCH, eligible=list(eligible.values()), batches=batches)

    @api.post("/api/amazon/batches")
    def create_batch():
        cfg = require_connection()
        if not cfg.live:
            abort(403, description="Live Amazon submission is disabled for this connection.")
        data = body()
        identifier = data.get("request_id")
        selections = data.get("validation_ids")
        if data.get("confirm_live") is not True or not isinstance(identifier, str) or not re.fullmatch(r"[a-f0-9]{32}", identifier) or (
            not isinstance(selections, list) or not 1 <= len(selections) <= MAX_BATCH
            or not all(isinstance(value, str) and re.fullmatch(r"[a-f0-9]{32}", value) for value in selections)
            or len(set(selections)) != len(selections)
        ):
            raise Invalid("Select unique validated SKUs and explicitly confirm live Amazon publishing.")
        fingerprint = json.dumps(sorted(selections))
        with write(db()):
            prior = db().execute("SELECT validations FROM amazon_publish_batches WHERE org_id=? AND id=?",
                                 (g.org, identifier)).fetchone()
            if prior:
                if prior["validations"] == fingerprint:
                    return jsonify(id=identifier, duplicate=True)
                return jsonify(error="Start a new batch when the SKU selection changes."), 409
            items = []
            products = set()
            for selected in selections:
                row = db().execute(
                    "SELECT s.*,p.version AS current_version,p.status AS product_status FROM marketplace_submissions s"
                    " JOIN products p ON p.org_id=s.org_id AND p.id=s.product_id"
                    " WHERE s.org_id=? AND s.id=? AND s.connection_digest=? AND s.mode='preview' AND s.status='accepted'",
                    (g.org, selected, cfg.digest),
                ).fetchone()
                if not row or row["current_version"] != row["product_version"] or row["product_status"] != "approved" or (
                    row["product_id"] in products or publish_conflict(db(), cfg, selected, row["product_id"], row["payload_digest"])
                ):
                    return jsonify(error="A validation changed or already has a submission. Refresh the batch selection."), 409
                products.add(row["product_id"])
                items.append(row)
            actor = g.member["user_id"]
            db().execute("INSERT INTO amazon_publish_batches VALUES (?,?,?,?,?)", (g.org, identifier, actor, fingerprint, now()))
            db().executemany("INSERT INTO marketplace_submissions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", [
                (g.org, uid(), row["product_id"], row["product_version"], cfg.digest, "publish", row["payload"],
                 row["payload_digest"], "queued", None, row["id"], actor, now(), now(), identifier) for row in items
            ])
            audit(db(), g.org, actor, "amazon.batch_queued", f"Queued {len(items)} validated Amazon listings.")
        return jsonify(id=identifier, queued=len(items)), 202

    @api.post("/api/amazon/batches/<batch_id>/cancel")
    def cancel_batch(batch_id):
        require_connection()
        with write(db()):
            if not db().execute("SELECT 1 FROM amazon_publish_batches WHERE org_id=? AND id=?", (g.org, batch_id)).fetchone():
                abort(404, description="Amazon batch was not found.")
            cancelled = db().execute(
                "UPDATE marketplace_submissions SET status='cancelled',updated_at=? WHERE org_id=? AND batch_id=? AND status='queued'",
                (now(), g.org, batch_id),
            ).rowcount
            if cancelled:
                audit(db(), g.org, g.member["user_id"], "amazon.batch_cancelled", f"Cancelled {cancelled} queued listings.")
        return jsonify(cancelled=cancelled)

    @api.post("/api/amazon/status")
    def status():
        cfg = require_connection()
        identifier = body().get("product_id")
        if not isinstance(identifier, str):
            raise Invalid("Choose a catalogue product.")
        row = scoped_product(identifier)
        if not limit(db(), "amazon_status", g.org, 60, 3600):
            return jsonify(error="Amazon status lookup limit reached."), 429
        try:
            reply = listing_request(cfg, row["sku"])
        except UpstreamError as error:
            if error.status_code == 404:
                return jsonify(sku=row["sku"], state="not_found", summaries=[], availability=[], issues=[], checked_at=now())
            return jsonify(error=str(error)), 502
        summary = reply.get("summaries")
        fulfillment = reply.get("fulfillmentAvailability")
        summaries = [entry for entry in summary[:50] if isinstance(entry, dict) and entry.get("marketplaceId") == MARKETPLACE] if isinstance(summary, list) else []
        availability = [entry for entry in fulfillment[:50] if isinstance(entry, dict)] if isinstance(fulfillment, list) else []
        if reply.get("sku") != row["sku"] or not summaries:
            return jsonify(error="Amazon did not return listing details for this SKU in India."), 502
        statuses = [entry["status"] for entry in summaries if isinstance(entry.get("status"), list)]
        reported = {value for group in statuses for value in group if isinstance(value, str)}
        state = "unknown"
        if statuses:
            state = "buyable" if "BUYABLE" in reported else "discoverable" if "DISCOVERABLE" in reported else "unavailable"
        return jsonify(sku=row["sku"], state=state, checked_at=now(), summaries=summaries, availability=availability,
                       issues=sanitize_response(reply)["issues"])

    @api.post("/api/amazon/inventory")
    def inventory():
        cfg = require_connection()
        data = body()
        identifier = data.get("product_id")
        if not isinstance(identifier, str):
            raise Invalid("Choose a catalogue product.")
        row = scoped_product(identifier)
        record = json.loads(row["attrs"]).get("stock", {})
        quantity = record.get("value")
        if row["status"] != "approved" or record.get("status") != "verified" or type(quantity) is not int or quantity < 0:
            raise Invalid("Approve the product and verify its available stock.")
        sending = data.get("submit") is True
        if sending and not cfg.live:
            abort(403, description="Live Amazon inventory updates are disabled for this connection.")
        if sending and (data.get("confirm_sku"), data.get("version")) != (row["sku"], row["version"]):
            return jsonify(error="Stock changed or the SKU confirmation is incorrect. Preview current stock."), 409
        if not limit(db(), "amazon_inventory", g.org, 30, 3600):
            return jsonify(error="Amazon inventory request limit reached."), 429
        try:
            result = listing_request(cfg, row["sku"])
        except UpstreamError as error:
            return jsonify(error=str(error)), 502
        sources = result.get("fulfillmentAvailability")
        if result.get("sku") != row["sku"] or not isinstance(sources, list) or len(sources) != 1 or (
            not isinstance(sources[0], dict) or sources[0].get("fulfillmentChannelCode") != "DEFAULT"
            or type(sources[0].get("quantity")) is not int
        ):
            raise Invalid("This action requires an existing Amazon SKU with a single seller-fulfilled DEFAULT stock location.")
        remote_qty = sources[0]["quantity"]
        if not sending:
            return jsonify(before=remote_qty, after=quantity, version=row["version"], live=cfg.live)
        job = uid()
        with write(db()):
            if scoped_product(identifier)["version"] != row["version"]:
                return jsonify(error="Catalogue stock changed. Preview the update again."), 409
            key = (g.org, cfg.digest, identifier)
            db().execute(
                "UPDATE amazon_stock_updates SET state='observed',updated_at=? WHERE org_id=? AND connection_digest=? AND product_id=?"
                " AND state='unknown' AND quantity=?", (now(), *key, remote_qty),
            )
            pending = db().execute("SELECT 1 FROM amazon_stock_updates WHERE org_id=? AND connection_digest=? AND product_id=?"
                                   " AND state IN ('sending','unknown')"
                                   " UNION ALL SELECT 1 FROM marketplace_submissions WHERE org_id=? AND connection_digest=?"
                                   " AND product_id=? AND mode='publish' AND status IN ('queued','sending','unknown')"
                                   " UNION ALL SELECT 1 FROM order_stock_outbox WHERE org_id=? AND product_id=?"
                                   " AND marketplace='amazon_in' AND status IN ('queued','sending','unknown') LIMIT 1",
                                   (*key, *key, g.org, identifier)).fetchone()
            if pending:
                return jsonify(error="An earlier stock update is unresolved. Review its outcome in Seller Central."), 409
            if remote_qty == quantity:
                return jsonify(status="matched", before=remote_qty, after=quantity)
            db().execute("INSERT INTO amazon_stock_updates VALUES (?,?,?,?,?,?,'sending',NULL,?)",
                         (g.org, job, identifier, row["version"], cfg.digest, quantity, now()))
        payload = {"productType": "PRODUCT", "patches": [{
            "op": "merge", "path": "/attributes/fulfillment_availability",
            "value": [{"fulfillment_channel_code": "DEFAULT", "quantity": quantity}],
        }]}
        try:
            reply = sanitize_response(listing_request(cfg, row["sku"], payload, preview=False, patch=True))
            state = "accepted" if reply["status"] == "ACCEPTED" and not any(
                issue["severity"].upper() == "ERROR" for issue in reply["issues"]) else "rejected"
        except UpstreamError as error:
            state = "unknown" if error.uncertain else "failed"
            reply = error_result(state, str(error))
        with write(db()):
            db().execute("UPDATE amazon_stock_updates SET state=?,result=?,updated_at=? WHERE org_id=? AND id=?",
                         (state, json.dumps(reply, ensure_ascii=False), now(), g.org, job))
            audit(db(), g.org, g.member["user_id"], "amazon.stock", f"Amazon stock update outcome {state}.")
        return jsonify(status=state, before=remote_qty, after=quantity, result=reply)
