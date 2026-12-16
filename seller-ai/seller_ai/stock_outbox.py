"""Opt-in delivery of downward stock changes to mapped seller channels."""
import hashlib
import json
import os
import re

from . import amazon, flipkart
from .catalogue import Invalid, now
from .db import product, uid, write


def config_for(org, sku, marketplace):
    if os.getenv("SELLER_AI_STOCK_SYNC_ORG_ID") != org:
        return None
    try:
        mappings = json.loads(os.getenv("SELLER_AI_STOCK_SYNC_TARGETS", "{}"))
        target = mappings[sku][marketplace]
    except (KeyError, TypeError, ValueError):
        return None
    if marketplace == "amazon_in" and target is True:
        connection = amazon.config_for(org)
        if connection and connection.live:
            return connection, target, connection.digest
    if marketplace == "flipkart" and isinstance(target, dict):
        code, location = target.get("product_id"), target.get("location")
        connection = flipkart.connection(org)
        if connection and connection["live"] and isinstance(code, str) and re.fullmatch(r"[A-Za-z0-9]{13,16}", code) and (
            isinstance(location, str) and location in connection["locations"]
        ):
            binding = hashlib.sha256(json.dumps([org, connection["client"], code, location]).encode()).hexdigest()
            return connection, target, binding
    return None


def queue(connection, org, product_row, source, quantity):
    for market in ("amazon_in", "flipkart"):
        if market == source:
            continue
        configured = config_for(org, product_row["sku"], market)
        if configured:
            connection.execute(
                "INSERT OR IGNORE INTO order_stock_outbox VALUES (?,?,?,?,?,?,?,?, 'queued',NULL,?,?)",
                (org, uid(), product_row["id"], product_row["sku"], product_row["version"], quantity,
                 market, configured[2], now(), now()),
            )


def amazon_update(cfg, sku, count):
    remote = amazon.listing_request(cfg, sku)
    locations = remote.get("fulfillmentAvailability")
    if remote.get("sku") != sku or not isinstance(locations, list) or len(locations) != 1 or (
        not isinstance(locations[0], dict) or locations[0].get("fulfillmentChannelCode") != "DEFAULT"
        or type(locations[0].get("quantity")) is not int
    ):
        return "blocked", "The Amazon listing needs one seller-fulfilled DEFAULT location."
    if locations[0]["quantity"] <= count:
        return "matched", "Amazon already has this quantity or fewer units available."
    payload = {"productType": "PRODUCT", "patches": [{
        "op": "merge", "path": "/attributes/fulfillment_availability",
        "value": [{"fulfillment_channel_code": "DEFAULT", "quantity": count}],
    }]}
    reply = amazon.sanitize_response(amazon.listing_request(cfg, sku, payload, preview=False, patch=True))
    accepted = reply["status"] == "ACCEPTED" and not any(issue["severity"].upper() == "ERROR" for issue in reply["issues"])
    return ("accepted" if accepted else "rejected"), "; ".join(item["message"] for item in reply["issues"])[:600]


def flipkart_update(cfg, mapping, product_row, count):
    sku = product_row["sku"]
    raw = flipkart.seller_call(cfg, sku)
    available = raw.get("available")
    listing = available.get(sku) if isinstance(available, dict) else None
    if not isinstance(listing, dict) or listing.get("product_id") != mapping["product_id"]:
        return "blocked", "The approved product ID does not match the Flipkart listing."
    locations = listing.get("locations")
    stock = next((item.get("inventory") for item in locations
                  if isinstance(item, dict) and item.get("id") == mapping["location"]), None) if isinstance(locations, list) else None
    if type(stock) is not int:
        return "blocked", "Flipkart did not report stock at the configured location."
    if stock <= count:
        return "matched", "Flipkart already has this quantity or fewer units available."
    payload = flipkart.update_payload(product_row, cfg, "inventory", mapping["product_id"], mapping["location"])
    reply = flipkart.seller_call(cfg, sku, "inventory", payload).get(sku)
    if not isinstance(reply, dict):
        return "unknown", "Flipkart did not confirm an outcome for this SKU."
    return ("accepted", "") if str(reply.get("status", "")).upper() == "SUCCESS" else ("rejected", "Review the Flipkart listing response.")


def process(connection):
    if not connection.execute("SELECT 1 FROM order_stock_outbox WHERE status='queued'"
                              " OR (status='sending' AND julianday(updated_at)<julianday('now','-2 minutes')) LIMIT 1").fetchone():
        return False
    with write(connection):
        connection.execute("UPDATE order_stock_outbox SET status='unknown',detail=?,updated_at=? WHERE status='sending'"
                           " AND julianday(updated_at)<julianday('now','-2 minutes')",
                           ("Worker interrupted. Compare stock in the seller panel.", now()))
        job = connection.execute(
            "SELECT q.* FROM order_stock_outbox q WHERE q.status='queued'"
            " AND NOT EXISTS (SELECT 1 FROM order_stock_outbox other WHERE other.org_id=q.org_id"
            " AND other.product_id=q.product_id AND other.marketplace=q.marketplace AND other.status='sending')"
            " ORDER BY q.rowid LIMIT 1"
        ).fetchone()
        if not job:
            return False
        row = product(connection, job["org_id"], job["product_id"])
        configured = config_for(job["org_id"], job["sku"], job["marketplace"])
        has_unknown = connection.execute(
            "SELECT 1 FROM order_stock_outbox WHERE org_id=? AND product_id=? AND marketplace=? AND status='unknown'",
            (job["org_id"], job["product_id"], job["marketplace"]),
        ).fetchone()
        if job["marketplace"] == "amazon_in":
            concurrent = connection.execute(
                "SELECT 1 FROM amazon_stock_updates WHERE org_id=? AND product_id=? AND state IN ('sending','unknown')"
                " UNION ALL SELECT 1 FROM marketplace_submissions WHERE org_id=? AND product_id=?"
                " AND mode='publish' AND status IN ('queued','sending','unknown') LIMIT 1",
                (job["org_id"], job["product_id"], job["org_id"], job["product_id"]),
            ).fetchone()
        else:
            concurrent = connection.execute(
                "SELECT 1 FROM flipkart_updates WHERE org_id=? AND product_id=? AND operation='inventory'"
                " AND status IN ('sending','unknown')", (job["org_id"], job["product_id"]),
            ).fetchone()
        verified = json.loads(row["attrs"]).get("stock", {}) if row else {}
        reason = ""
        if not configured or configured[2] != job["binding"]:
            reason = "The authorized channel mapping changed or live stock delivery is disabled."
        elif has_unknown or concurrent:
            reason = "An earlier delivery needs reconciliation in the seller panel."
        elif not row or (row["sku"], row["version"], row["status"], verified.get("status"), verified.get("value")) != (
            job["sku"], job["product_version"], "approved", "verified", job["quantity"]
        ):
            reason = "Catalogue stock changed after this order was reconciled."
        connection.execute("UPDATE order_stock_outbox SET status=?,detail=?,updated_at=? WHERE org_id=? AND id=?",
                           ("blocked" if reason else "sending", reason, now(), job["org_id"], job["id"]))
        if reason:
            return True
    cfg, mapping, _ = configured
    try:
        if job["marketplace"] == "amazon_in":
            state, detail = amazon_update(cfg, job["sku"], job["quantity"])
        else:
            state, detail = flipkart_update(cfg, mapping, row, job["quantity"])
    except (amazon.UpstreamError, flipkart.FlipkartError) as exc:
        state, detail = ("unknown" if exc.uncertain else "failed"), str(exc)
    except Invalid as exc:
        state, detail = "blocked", str(exc)
    with write(connection):
        connection.execute("UPDATE order_stock_outbox SET status=?,detail=?,updated_at=? WHERE org_id=? AND id=? AND status='sending'",
                           (state, detail, now(), job["org_id"], job["id"]))
    return True
