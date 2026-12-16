import csv
import hashlib
import json
import math
from datetime import date
from io import StringIO

from flask import g, jsonify, request

from .catalogue import SKU, Invalid, attribute, clean, definitions, now
from .db import db, product, snapshot, uid, write
from .marketplaces import MARKETPLACES

REPORT_METRICS = {"orders", "impressions", "clicks", "search_volume", "units_sold"}
MAX_ROWS = 3000


def csv_records(contents, required):
    try:
        reader = csv.DictReader(StringIO(contents.decode("utf-8-sig"), newline=""))
        if not reader.fieldnames or len(reader.fieldnames) != len(set(reader.fieldnames)) or not required <= set(reader.fieldnames):
            raise Invalid("Expected CSV columns: " + ", ".join(sorted(required)) + ".")
        for index, entry in enumerate(reader, 1):
            if index > MAX_ROWS:
                raise Invalid(f"Split reports into files with at most {MAX_ROWS} rows.")
            if None in entry or any(value is None for value in entry.values()):
                raise Invalid(f"Check the column count on CSV row {index + 1}.")
            yield index + 1, entry
    except (UnicodeError, csv.Error) as error:
        raise Invalid("Use a valid UTF-8 CSV report.") from error


def put_routes(api, body, string, catalogue_file):
    @api.post("/api/trends/import")
    def import_trends():
        contents, name = catalogue_file()
        marketplace = request.form.get("marketplace")
        source = string(request.form.get("source"), 140, "Report source")
        if marketplace not in MARKETPLACES or not source or not name.lower().endswith(".csv"):
            raise Invalid("Choose a marketplace, report source and authorized CSV.")
        records = []
        metrics = set()
        for row_index, entry in csv_records(contents, {"keyword", "category", "metric", "period", "value"}):
            keyword = string(entry["keyword"], 180, "Keyword")
            category = string(entry["category"], 140, "Category")
            metric = entry["metric"].strip().lower()
            period = entry["period"].strip()
            try:
                day = date.fromisoformat(period)
                value = float(entry["value"])
                if period != day.isoformat() or not math.isfinite(value) or not 0 <= value <= 1_000_000_000_000:
                    raise ValueError
            except ValueError:
                raise Invalid(f"Row {row_index} needs an ISO date and a nonnegative numeric value.") from None
            if not keyword or not category or metric not in REPORT_METRICS:
                raise Invalid(f"Row {row_index} needs a keyword, category and supported metric.")
            key = (keyword.casefold(), category.casefold(), metric, period)
            if key in metrics:
                raise Invalid(f"Row {row_index} duplicates a keyword, category, metric and period.")
            metrics.add(key)
            records.append((keyword, category, metric, period, value))
        if not records:
            raise Invalid("The report has no usable observations.")
        digest = hashlib.sha256(contents).hexdigest()
        with write(db()):
            found = db().execute("SELECT id FROM trend_imports WHERE org_id=? AND marketplace=? AND digest=?",
                                 (g.org, marketplace, digest)).fetchone()
            if found:
                return jsonify(imported=0, id=found["id"], duplicate=True)
            report_id = uid()
            db().execute("INSERT INTO trend_imports VALUES (?,?,?,?,?,?,?,?)",
                         (g.org, report_id, name[:180], marketplace, digest, source, g.member["user_id"], now()))
            db().executemany("INSERT INTO trend_observations VALUES (?,?,?,?,?,?,?)",
                             [(g.org, report_id, *values) for values in records])
        return jsonify(imported=len(records), id=report_id), 201

    @api.get("/api/trends")
    def trends():
        marketplace = request.args.get("marketplace", "")
        metric = request.args.get("metric", "")
        if marketplace and marketplace not in MARKETPLACES or metric and metric not in REPORT_METRICS:
            raise Invalid("Choose a recognized report filter.")
        params = [g.org]
        condition = ""
        if marketplace:
            condition += " AND marketplace=?"
            params.append(marketplace)
        if metric:
            condition += " AND metric=?"
            params.append(metric)
        rows = db().execute(
            "WITH reported AS (SELECT keyword,category,metric,period,value,marketplace,source,filename,created_at,"
            " row_number() OVER (PARTITION BY marketplace,lower(keyword),lower(category),metric,period"
            " ORDER BY created_at DESC,trend_imports.rowid DESC) AS revision"
            " FROM trend_observations JOIN trend_imports ON trend_observations.org_id=trend_imports.org_id"
            " AND trend_observations.report_id=trend_imports.id WHERE trend_observations.org_id=?" + condition + "),"
            " comparison AS (SELECT *,lag(value) OVER (PARTITION BY marketplace,lower(keyword),lower(category),metric"
            " ORDER BY period) AS previous,lag(period) OVER (PARTITION BY marketplace,lower(keyword),lower(category),metric"
            " ORDER BY period) AS previous_period FROM reported WHERE revision=1)"
            " SELECT * FROM comparison ORDER BY period DESC,value DESC LIMIT 250", params,
        )
        return jsonify(observations=[dict(row) | {
            "change_pct": None if not row["previous"] else round((row["value"] - row["previous"]) / row["previous"] * 100, 1)
        } for row in rows], metrics=sorted(REPORT_METRICS))

    def reconcile_entry(entry):
        fields = {key: clean(entry.get(key), definitions("other", g.categories)[key]) for key in ("stock", "selling_price", "mrp")
                  if entry.get(key) not in (None, "")}
        if not fields:
            raise Invalid("Supply stock, selling_price or mrp for each SKU.")
        return fields

    def find_sku(sku):
        if not isinstance(sku, str) or not SKU.fullmatch(sku):
            raise Invalid("Enter a valid seller SKU.")
        row = db().execute("SELECT * FROM products WHERE org_id=? AND sku=? AND status!='archived'", (g.org, sku)).fetchone()
        if not row:
            raise Invalid(f"SKU {sku} was not found in the active catalogue.")
        return row

    @api.post("/api/reconcile/preview")
    def preview_reconcile():
        contents, filename = catalogue_file()
        if not filename.lower().endswith(".csv"):
            raise Invalid("Upload a UTF-8 stock and price report.")
        rows, errors, seen = [], [], set()
        for index, entry in csv_records(contents, {"sku"}):
            try:
                item = find_sku(entry["sku"].strip())
                if item["id"] in seen:
                    raise Invalid("This SKU is repeated in the report.")
                fields = reconcile_entry(entry)
                seen.add(item["id"])
                values = json.loads(item["attrs"])
                rows.append({"sku": item["sku"], "version": item["version"], "next": fields,
                             "previous": {key: values.get(key, {}).get("value") for key in fields}})
            except Invalid as error:
                errors.append({"row": index, "message": str(error)})
        return jsonify(rows=rows, errors=errors)

    @api.post("/api/reconcile/apply")
    def apply_reconcile():
        data = body().get("rows")
        if not isinstance(data, list) or not 1 <= len(data) <= MAX_ROWS:
            raise Invalid("Submit rows from a previewed report.")
        actor = g.member["user_id"]
        with write(db()):
            changes = []
            seen = set()
            for entry in data:
                if not isinstance(entry, dict) or not isinstance(entry.get("next"), dict):
                    raise Invalid("Invalid report update.")
                row = find_sku(entry.get("sku"))
                if row["id"] in seen or type(entry.get("version")) is not int or row["version"] != entry["version"]:
                    return jsonify(error="An SKU is repeated or has changed. Preview the report again."), 409
                seen.add(row["id"])
                next_values = reconcile_entry(entry["next"])
                attributes = json.loads(row["attrs"])
                specs = definitions(row["category"] if row["category"] in g.categories else "other", g.categories)
                for key, value in next_values.items():
                    attributes[key] = attribute(value, specs[key], "seller", "verified", evidence="Seller confirmed a price and inventory report.")
                mrp = attributes.get("mrp", {}).get("value")
                price = attributes.get("selling_price", {}).get("value")
                if isinstance(mrp, (int, float)) and isinstance(price, (int, float)) and price > mrp:
                    raise Invalid(f"Selling price for {row['sku']} exceeds MRP.")
                changes.append((row["id"], json.dumps(attributes)))
            for identifier, attrs in changes:
                db().execute("UPDATE products SET attrs=?,version=version+1,updated_at=? WHERE org_id=? AND id=?",
                             (attrs, now(), g.org, identifier))
                snapshot(db(), product(db(), g.org, identifier), actor)
        return jsonify(updated=len(changes))
