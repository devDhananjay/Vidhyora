"""Durable catalogue intake with a review step and atomic, restartable commits."""

import hashlib
import json
import time
from io import BytesIO

from flask import abort, g, jsonify, request, send_file
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell

from . import spreadsheets, taxonomy_admin
from .catalogue import Invalid, definitions, now
from .db import db, insert_product, product, sku_exists, snapshot, uid, write

TABLE = "catalogue_import_runs"
MAX_ROWS = 10000
CHUNK = 200


def put_routes(api, body, form_int, catalogue_file):
    def scoped(run_id):
        run = db().execute(f"SELECT id,status,filename,message FROM {TABLE} WHERE org_id=? AND id=?",
                           (g.org, run_id)).fetchone()
        if not run:
            abort(404, description="Import was not found.")
        return run

    @api.get("/api/import/runs")
    def import_runs():
        return jsonify(runs=[dict(row) for row in db().execute(
            f"SELECT id,status,filename,message FROM {TABLE} WHERE org_id=? ORDER BY created_at DESC,rowid DESC LIMIT 12",
            (g.org,))])

    @api.post("/api/import/runs")
    def queue_import():
        data, filename = catalogue_file()
        header = form_int("header", 1)
        first = form_int("first", header + 1)
        if not 1 <= header < first <= 101:
            raise Invalid("Choose a valid header row and first product row.")
        try:
            columns = json.loads(request.form.get("columns", "{}"))
        except ValueError:
            raise Invalid("Choose valid import columns.") from None
        supported = {"sku", "category"} | {key for category in g.categories for key in definitions(category, g.categories)}
        if not isinstance(columns, dict) or any(key not in supported or type(n) is not int or
                                                not 0 <= n <= spreadsheets.MAX_COLUMNS for key, n in columns.items()):
            raise Invalid("Choose valid import columns.")
        options = json.dumps({"header": header, "first": first, "sheet": request.form.get("sheet"),
                              "columns": columns}, sort_keys=True)
        fingerprint = hashlib.sha256(data + b"\0" + filename.encode() + b"\0" + options.encode()).hexdigest()
        with write(db()):
            prior = db().execute(f"SELECT id,status FROM {TABLE} WHERE org_id=? AND fingerprint=?",
                                 (g.org, fingerprint)).fetchone()
            if prior and prior["status"] != "failed":
                return jsonify(run=dict(prior))
            if prior:
                db().execute(f"DELETE FROM {TABLE} WHERE org_id=? AND id=?", (g.org, prior["id"]))
            active = db().execute(
                f"SELECT count(*) FROM {TABLE} WHERE org_id=? AND status IN ('queued','parsing','review','applying')",
                (g.org,)).fetchone()[0]
            if active >= 5:
                raise Invalid("Finish or discard an existing import before starting another.")
            run_id = uid()
            db().execute(
                f"INSERT INTO {TABLE}(org_id,id,actor,fingerprint,filename,workbook,options,status,created_at) "
                "VALUES (?,?,?,?,?,?,?,'queued',?)",
                (g.org, run_id, g.member["user_id"], fingerprint, filename, data, options, now()))
        return jsonify(run={"id": run_id, "status": "queued"}), 202

    @api.get("/api/import/runs/<run_id>")
    def read_import(run_id):
        run = dict(scoped(run_id))
        rows = db().execute(
            "SELECT status,count(*) AS count FROM catalogue_import_rows WHERE org_id=? AND run_id=? GROUP BY status",
            (g.org, run_id))
        run["counts"] = {row["status"]: row["count"] for row in rows}
        run["samples"] = [dict(row) for row in db().execute(
            "SELECT line,sku,status,message FROM catalogue_import_rows WHERE org_id=? AND run_id=? "
            "ORDER BY CASE status WHEN 'update' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END,line LIMIT 25",
            (g.org, run_id))]
        for row in run["samples"]:
            if row["status"] == "update":
                row["changes"] = json.loads(row.pop("message"))
        return jsonify(run=run)

    @api.post("/api/import/runs/<run_id>/apply")
    def apply_import(run_id):
        update = body().get("update_existing")
        if type(update) is not bool:
            raise Invalid("Choose whether to update existing products.")
        with write(db()):
            run = scoped(run_id)
            if run["status"] not in {"review", "applying", "completed"}:
                raise Invalid("Wait for the import preview before applying.")
            if run["status"] == "review":
                if not update:
                    db().execute(
                        "UPDATE catalogue_import_rows SET status='skipped',message='Existing SKU kept' "
                        "WHERE org_id=? AND run_id=? AND status='update'", (g.org, run_id))
                db().execute(f"UPDATE {TABLE} SET status='applying',actor=? WHERE org_id=? AND id=?",
                             (g.member["user_id"], g.org, run_id))
        return jsonify(ok=True), 202

    @api.delete("/api/import/runs/<run_id>")
    def discard_import(run_id):
        with write(db()):
            if scoped(run_id)["status"] not in {"review", "failed"}:
                raise Invalid("Only reviewable or failed imports can be discarded.")
            db().execute(f"DELETE FROM {TABLE} WHERE org_id=? AND id=?", (g.org, run_id))
        return jsonify(ok=True)

    @api.get("/api/import/runs/<run_id>/errors")
    def import_errors(run_id):
        scoped(run_id)
        workbook = Workbook(write_only=True)
        sheet = workbook.create_sheet("Import results")
        sheet.append(["Row", "SKU", "Status", "Reason"])
        for row in db().execute(
            "SELECT line,sku,status,message FROM catalogue_import_rows WHERE org_id=? AND run_id=? "
            "AND status IN ('rejected','skipped') ORDER BY line", (g.org, run_id)):
            cells = [WriteOnlyCell(sheet, value=value) for value in row]
            for cell in cells[1:]:
                cell.data_type = "s"
            sheet.append(cells)
        output = BytesIO()
        workbook.save(output)
        output.seek(0)
        return send_file(output, as_attachment=True, download_name="vidyora-import-errors.xlsx")


def parse_run(connection, job, categories, claim):
    org, run_id = job["org_id"], job["id"]
    options = json.loads(job["options"])
    try:
        entries, errors = spreadsheets.records(
            job["workbook"], job["filename"], categories=categories, maximum=MAX_ROWS, report_invalid_only=True, **options)
    except Invalid as error:
        with write(connection):
            connection.execute(f"UPDATE {TABLE} SET status='failed',message=?,workbook=NULL "
                               "WHERE org_id=? AND id=? AND claim=?", (str(error), org, run_id, claim))
        return
    with write(connection):
        current = connection.execute(f"SELECT claim FROM {TABLE} WHERE org_id=? AND id=?", (org, run_id)).fetchone()
        if not current or current["claim"] != claim:
            return
        prior = {row["sku"]: row for row in connection.execute(
            "SELECT sku,id,version,category,attrs,status FROM products WHERE org_id=?", (org,))}
        variants = {row[0] for row in connection.execute("SELECT sku FROM product_variants WHERE org_id=?", (org,))}
        seen = set()
        rows = [(org, run_id, item["row"], None, None, None, None, None, "rejected", item["reason"]) for item in errors]
        for line, sku, category, attrs in entries:
            old = prior.get(sku)
            status, message = "new", None
            if sku in seen or sku in variants:
                status, message = "rejected", "Duplicate SKU in the workbook or an existing variant"
            elif old:
                if old["status"] == "archived":
                    status, message = "rejected", "Restore the archived product before updating it"
                else:
                    previous = json.loads(old["attrs"])
                    attrs = {key: value for key, value in attrs.items()
                             if value["status"] != "conflict" and value["value"] != previous.get(key, {}).get("value")}
                    status = "update" if attrs else "skipped"
                    category = old["category"]
                    specs = definitions(category, categories)
                    attrs = {key: value for key, value in attrs.items() if key in specs}
                    if attrs:
                        message = json.dumps([{"field": key, "before": previous.get(key, {}).get("value"),
                                               "after": val["value"]} for key, val in attrs.items()])
                    else:
                        status, message = "skipped", "No applicable field changes"
            elif any(value["status"] == "conflict" for value in attrs.values()):
                status, message = "rejected", "Invalid values in " + ", ".join(
                    key.replace("_", " ") for key, value in attrs.items() if value["status"] == "conflict")
            seen.add(sku)
            rows.append((org, run_id, line, sku, category, json.dumps(attrs), old["id"] if old else None,
                         old["version"] if old else None, status, message))
        connection.executemany("INSERT INTO catalogue_import_rows VALUES (?,?,?,?,?,?,?,?,?,?)", rows)
        connection.execute(f"UPDATE {TABLE} SET status='review',workbook=NULL,claim=NULL WHERE org_id=? AND id=?",
                           (org, run_id))


def apply_chunk(connection, job):
    org, run_id = job["org_id"], job["id"]
    rows = connection.execute(
        "SELECT * FROM catalogue_import_rows WHERE org_id=? AND run_id=? "
        "AND status IN ('new','update') ORDER BY line LIMIT ?", (org, run_id, CHUNK)).fetchall()
    if not rows:
        connection.execute(f"UPDATE {TABLE} SET status='completed' WHERE org_id=? AND id=?", (org, run_id))
    for row in rows:
        attrs = json.loads(row["attrs"])
        status, message = "added", None
        if row["status"] == "new":
            if sku_exists(connection, org, row["sku"]):
                status, message = "rejected", "SKU was created after the preview"
            else:
                insert_product(connection, org, row["sku"], row["category"], attrs, job["actor"], status="review")
        else:
            old = product(connection, org, row["product_id"])
            if not old or old["version"] != row["version"]:
                status, message = "rejected", "Product changed after preview. Import a fresh correction file."
            else:
                merged = json.loads(old["attrs"]) | attrs
                connection.execute(
                    "UPDATE products SET attrs=?,status='review',version=version+1,updated_at=? WHERE org_id=? AND id=?",
                    (json.dumps(merged), now(), org, old["id"]))
                snapshot(connection, product(connection, org, old["id"]), job["actor"])
                status = "updated"
        connection.execute(
            "UPDATE catalogue_import_rows SET status=?,message=?,attrs=NULL WHERE org_id=? AND run_id=? AND line=?",
            (status, message, org, run_id, row["line"]))


def process(connection, categories):
    claim = uid()
    with write(connection):
        job = connection.execute(
            f"SELECT * FROM {TABLE} WHERE status IN ('queued','applying') OR (status='parsing' AND lease<=?) "
            "ORDER BY created_at,id LIMIT 1", (int(time.time()),)).fetchone()
        if not job:
            return False
        if job["status"] == "applying":
            apply_chunk(connection, job)
            return True
        connection.execute(f"UPDATE {TABLE} SET status='parsing',lease=?,claim=? WHERE org_id=? AND id=?",
                           (int(time.time()) + 120, claim, job["org_id"], job["id"]))
    parse_run(connection, job, taxonomy_admin.active_categories(connection, categories), claim)
    return True
