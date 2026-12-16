"""Reconcile seller-confirmed order snapshots against verified on-hand stock."""
import json
from collections import defaultdict

from flask import abort, g, jsonify, request

from . import amazon, amazon_orders, stock_outbox
from .catalogue import Invalid, SKU, attribute, definitions, now
from .db import db, product, snapshot, uid, write
from .insights import csv_records
from .marketplaces import MARKETPLACES
from .workspaces import audit

FIELDS = {"order_id", "line_id", "sku", "source_version", "reserved_units"}


def checked_line(entry):
    if not isinstance(entry, dict):
        raise Invalid("Use a normalized order line.")
    values = {key: entry.get(key) for key in FIELDS}
    for key in ("order_id", "line_id", "sku"):
        value = values[key]
        if not isinstance(value, str) or not 1 <= len(value) <= 100 or any(ord(char) < 32 for char in value):
            raise Invalid(f"Enter a valid {key.replace('_', ' ')}.")
    if not SKU.fullmatch(values["sku"]):
        raise Invalid("Enter a valid catalogue SKU.")
    for key, minimum in (("source_version", 1), ("reserved_units", 0)):
        value = values[key]
        if isinstance(value, str) and value.isascii() and value.isdecimal() and len(value) <= 15:
            value = int(value)
        if type(value) is not int or not minimum <= value <= 10 ** (15 if minimum else 7):
            raise Invalid("Use a positive source version and non-negative whole units.")
        values[key] = value
    return values


def plan(connection, org, marketplace, submitted):
    seen = set()
    rows = []
    totals = defaultdict(int)
    skus = {}
    for entry in submitted:
        line = checked_line(entry)
        key = (line["order_id"], line["line_id"])
        if key in seen:
            raise Invalid("Keep only the latest snapshot for each order line in a file.")
        seen.add(key)
        previous = connection.execute(
            "SELECT sku,product_id,source_version,reserved FROM order_stock_lines"
            " WHERE org_id=? AND marketplace=? AND order_id=? AND line_id=?", (org, marketplace, *key),
        ).fetchone()
        row = connection.execute(
            "SELECT p.id,p.version,p.attrs,p.category,NULL AS variant_stock,0 AS variant"
            " FROM products p WHERE p.org_id=? AND p.sku=? AND p.status='approved'"
            " UNION ALL SELECT p.id,p.version,p.attrs,p.category,v.stock,1"
            " FROM product_variants v JOIN products p ON p.org_id=v.org_id AND p.id=v.product_id"
            " WHERE v.org_id=? AND v.sku=? AND p.status='approved'", (org, line["sku"], org, line["sku"]),
        ).fetchone()
        if not row or previous and (previous["product_id"] != row["id"] or previous["sku"] != line["sku"]):
            raise Invalid(f"Match {line['sku']} to the original approved master SKU before reconciling stock.")
        record = json.loads(row["attrs"]).get("stock", {})
        stock = row["variant_stock"] if row["variant"] else record.get("value") if record.get("status") == "verified" else None
        if type(stock) is not int:
            raise Invalid(f"Verify the current stock for {line['sku']} in the product or variant form first.")
        source_version = previous["source_version"] if previous else 0
        reserved = previous["reserved"] if previous else 0
        if line["source_version"] == source_version and line["reserved_units"] != reserved:
            raise Invalid("The same order line version contains different quantities. Verify the source report.")
        line["state"] = "new" if line["source_version"] > source_version else "already_recorded"
        line["product_version"] = row["version"]
        line["product_id"] = row["id"]
        line["delta"] = reserved - line["reserved_units"] if line["state"] == "new" else 0
        if line["state"] == "new":
            totals[line["sku"]] += line["delta"]
            skus[line["sku"]] = (row, stock)
        rows.append(line)
    changes = []
    for sku, delta in totals.items():
        row, stock = skus[sku]
        if stock + delta < 0:
            raise Invalid(f"{sku} has insufficient verified stock. Reconcile its stock count before importing.")
        if delta:
            changes.append({"product_id": row["id"], "sku": sku, "previous_stock": stock, "stock": stock + delta})
    return rows, changes, skus


def put_routes(api, body, catalogue_file):
    def market(value):
        if g.member["role"] != "owner":
            abort(403, description="Only the workspace owner can reconcile order-driven stock.")
        if not isinstance(value, str) or value not in MARKETPLACES:
            raise Invalid("Choose the marketplace that supplied the orders.")
        return value

    @api.get("/api/order-stock")
    def order_stock_history():
        rows = db().execute(
            "SELECT c.product_id,c.sku,c.previous_stock,c.stock,c.created_at,p.version,p.status,"
            " CASE WHEN v.sku IS NULL THEN json_extract(p.attrs,'$.stock.value') ELSE v.stock END AS current_stock,"
            " CASE WHEN v.sku IS NULL THEN json_extract(p.attrs,'$.stock.status') WHEN v.stock IS NOT NULL THEN 'verified' END AS stock_status,"
            " v.sku IS NOT NULL AS variant"
            " FROM order_stock_changes c JOIN products p ON p.org_id=c.org_id AND p.id=c.product_id"
            " LEFT JOIN product_variants v ON v.org_id=c.org_id AND v.product_id=c.product_id AND v.sku=c.sku"
            " WHERE c.org_id=? ORDER BY c.rowid DESC LIMIT 50", (g.org,)
        )
        deliveries = db().execute(
            "SELECT product_id,sku,marketplace,quantity,status,detail,updated_at FROM order_stock_outbox"
            " WHERE org_id=? ORDER BY rowid DESC LIMIT 30", (g.org,),
        )
        return jsonify(changes=[dict(row) for row in rows], deliveries=[dict(row) for row in deliveries])

    @api.get("/api/order-stock/amazon-inbox")
    def amazon_inbox():
        market("amazon_in")
        cfg = amazon.config_for(g.org)
        if not cfg or not amazon_orders.initial_cursor():
            return jsonify(enabled=False)
        key = (g.org, cfg.digest)
        sync = db().execute("SELECT last_success,problem FROM amazon_order_sync WHERE org_id=? AND connection_digest=?", key).fetchone()
        rows = db().execute(
            "SELECT i.order_id,i.line_id,i.sku,i.source_version,i.reserved_units,i.finding FROM amazon_order_inbox i"
            " LEFT JOIN order_stock_lines applied ON applied.org_id=i.org_id AND applied.marketplace='amazon_in'"
            " AND applied.order_id=i.order_id AND applied.line_id=i.line_id WHERE i.org_id=? AND i.connection_digest=?"
            " AND coalesce(applied.source_version,0)<i.source_version ORDER BY i.source_version DESC LIMIT 100", key,
        )
        return jsonify(enabled=True, sync=dict(sync) if sync else {}, orders=[dict(row) for row in rows])

    def selected_amazon_lines(cfg, submitted):
        rows = []
        for reference in submitted:
            if not isinstance(reference, dict) or not all(isinstance(reference.get(key), str) for key in ("order_id", "line_id")):
                raise Invalid("Select Amazon order lines from the inbox.")
            row = db().execute(
                "SELECT order_id,line_id,sku,source_version,reserved_units FROM amazon_order_inbox"
                " WHERE org_id=? AND connection_digest=? AND order_id=? AND line_id=? AND reserved_units IS NOT NULL",
                (g.org, cfg.digest, reference["order_id"], reference["line_id"]),
            ).fetchone()
            if not row or row["source_version"] != reference.get("source_version"):
                raise Invalid("An Amazon order changed. Refresh the inbox before applying stock.")
            rows.append(dict(row))
        return rows

    @api.post("/api/order-stock/amazon-inbox/preview")
    def preview_amazon_inbox():
        market("amazon_in")
        cfg = amazon.config_for(g.org)
        submitted = body().get("rows")
        if not cfg or not isinstance(submitted, list) or not 1 <= len(submitted) <= 100:
            raise Invalid("Choose Amazon order lines from the configured inbox.")
        rows, changes, _ = plan(db(), g.org, "amazon_in", selected_amazon_lines(cfg, submitted))
        return jsonify(rows=rows, changes=changes)

    @api.post("/api/order-stock/preview")
    def preview_order_stock():
        channel = market(request.form.get("marketplace"))
        data, name = catalogue_file()
        if not name.lower().endswith(".csv"):
            raise Invalid("Upload a normalized UTF-8 order CSV.")
        submitted = [{key: row[key].strip() for key in FIELDS} for _, row in csv_records(data, FIELDS)]
        if not submitted:
            raise Invalid("The order CSV contains no rows.")
        rows, changes, _ = plan(db(), g.org, channel, submitted)
        return jsonify(rows=rows, changes=changes)

    @api.post("/api/order-stock/apply")
    def apply_order_stock():
        data = body()
        channel = market(data.get("marketplace"))
        submitted = data.get("rows")
        if data.get("confirm") is not True or not isinstance(submitted, list) or not 1 <= len(submitted) <= 3000:
            raise Invalid("Review and confirm the order stock preview.")
        actor = g.member["user_id"]
        with write(db()):
            if data.get("source") == "amazon_inbox":
                cfg = amazon.config_for(g.org)
                if channel != "amazon_in" or not cfg:
                    raise Invalid("The Amazon connection is unavailable.")
                expected = selected_amazon_lines(cfg, submitted)
                if any(checked_line(entry) != original for entry, original in zip(submitted, expected, strict=True)):
                    raise Invalid("Refresh the Amazon inbox before applying stock.")
            rows, changes, skus = plan(db(), g.org, channel, submitted)
            fresh = [row for row in rows if row["state"] == "new"]
            for proposed, row in zip(submitted, rows, strict=True):
                if row["state"] == "new" and (proposed.get("product_version") != row["product_version"]
                    or proposed.get("delta") != row["delta"] or proposed.get("product_id") != row["product_id"]):
                    return jsonify(error="Stock or order history changed. Preview the original report again."), 409
            for row in fresh:
                db().execute(
                    "INSERT INTO order_stock_lines VALUES (?,?,?,?,?,?,?,?,?,?)"
                    " ON CONFLICT(org_id,marketplace,order_id,line_id) DO UPDATE SET source_version=excluded.source_version,"
                    " reserved=excluded.reserved,updated_at=excluded.updated_at,actor=excluded.actor",
                    (g.org, channel, row["order_id"], row["line_id"], row["product_id"], row["sku"],
                     row["source_version"], row["reserved_units"], now(), actor),
                )
            changed_products = set()
            reductions = {}
            for change in changes:
                identifier = change["product_id"]
                row, _ = skus[change["sku"]]
                if row["variant"]:
                    db().execute("UPDATE product_variants SET stock=? WHERE org_id=? AND product_id=? AND sku=?",
                                 (change["stock"], g.org, identifier, change["sku"]))
                else:
                    attrs = json.loads(row["attrs"])
                    category = row["category"] if row["category"] in g.categories else "other"
                    attrs["stock"] = attribute(change["stock"], definitions(category, g.categories)["stock"],
                                               "seller", "verified", evidence="Seller confirmed order stock reconciliation.")
                    db().execute("UPDATE products SET attrs=? WHERE org_id=? AND id=?", (json.dumps(attrs), g.org, identifier))
                    if change["stock"] < change["previous_stock"]:
                        reductions[identifier] = change["stock"]
                changed_products.add(identifier)
                db().execute("INSERT INTO order_stock_changes VALUES (?,?,?,?,?,?,?,?)",
                             (g.org, uid(), identifier, change["sku"], change["previous_stock"], change["stock"], now(), actor))
            for identifier in changed_products:
                db().execute("UPDATE products SET version=version+1,updated_at=? WHERE org_id=? AND id=?", (now(), g.org, identifier))
                snapshot(db(), product(db(), g.org, identifier), actor)
                if identifier in reductions:
                    stock_outbox.queue(db(), g.org, product(db(), g.org, identifier), channel, reductions[identifier])
            if fresh:
                audit(db(), g.org, actor, "inventory.order_reconciled", f"Applied {len(fresh)} confirmed order line snapshots.")
        return jsonify(recorded=len(fresh), unchanged=len(rows) - len(fresh), changes=changes)
