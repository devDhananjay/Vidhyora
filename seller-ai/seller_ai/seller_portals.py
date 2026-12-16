"""Human-assisted seller-panel uploads and traceable QC evidence."""
import hashlib
import json
import unicodedata
from io import BytesIO
from urllib.parse import urlsplit

from flask import abort, g, jsonify, request, send_file
from werkzeug.utils import secure_filename

from . import amazon, flipkart
from .catalogue import Invalid, normalized, now
from .db import db, uid, write
from .spreadsheets import header_values, open_catalogue, text
from .workspaces import audit

PORTALS = {
    "amazon_in": ("Amazon Seller Central India", "https://sellercentral.amazon.in/",
                  "Seller Central → Catalogue / Bulk upload → ye file upload → Processing report download karke Vidyora AI pe drop karo."),
    "flipkart": ("Flipkart / Shopsy Seller Hub", "https://seller.flipkart.com/",
                 "Seller Hub → Listings / Bulk → ye file upload → QC report download → Vidyora AI pe drop (fail fields yahin open)."),
    "myntra": ("Myntra Partner Portal", "https://partners.myntrainfo.com/",
               "Partner Portal → Bulk upload → ye file → validation report download → Vidyora AI pe attach."),
    "meesho": ("Meesho Supplier Panel", "https://supplier.meesho.com/",
               "Supplier Panel → Catalog Upload → Add Bulk Catalog → ye file → QC report download → Vidyora AI pe drop."),
}

SHOPPER_DOMAINS = {
    "amazon_in": {"amazon.in", "www.amazon.in"},
    "flipkart": {"flipkart.com", "www.flipkart.com", "shopsy.in", "www.shopsy.in"},
    "myntra": {"myntra.com", "www.myntra.com"},
    "meesho": {"meesho.com", "www.meesho.com"},
}

ALIASES = {
    "sku": ("vendorSkuCode", "seller sku", "seller sku id", "sku id", "sku", "item sku", "vendor article number",
            "sku code", "fsn", "product id"),
    "status": ("error status", "status", "record status", "processing status", "qc status", "result",
               "validation status", "listing status", "lifecycle status", "state"),
    "message": ("system error message", "error message", "error description", "reason", "reject reason", "message",
                "validation error", "qc error", "remarks", "seller comment"),
}

PASSED = {
    "success", "successful", "valid", "validated", "accepted", "passed", "qcpassed",
    "processedwithouterrors", "active", "live", "buyervisible", "published", "approved",
}
PENDING = {
    "pending", "processing", "inprogress", "queued", "submitted", "underreview", "qcprocessing",
    "uploaded", "inqc", "awaitingqc", "draft", "readyforqc",
}
FAILED = {
    "error", "failed", "failure", "invalid", "rejected", "qcrejected", "qcfailed", "notpassed",
    "validationfailed", "inactive", "blocked", "suppressed",
}

# Lifecycle stages surfaced to the launch hub (upload → QC → live / buyer-visible).
STAGES = (
    "not_started", "file_ready", "uploaded", "qc_pending", "qc_passed", "qc_failed",
    "active", "live_confirmed",
)


def sku_identity(value):
    # Keep identifier punctuation intact. Pasting an unrelated article number must not match a different SKU.
    return unicodedata.normalize("NFKC", value).strip().casefold()


def chosen_columns(headers):
    keys = [normalized(label) for label in headers]
    result = {}
    for target, variants in ALIASES.items():
        for alias in variants:
            match = normalized(alias)
            if match in keys:
                result[target] = keys.index(match) + 1
                break
    return result


def probe(content, filename, preferred=None):
    with open_catalogue(content, filename) as (sheets, rows):
        visible = [item["name"] for item in sheets if item["state"] == "visible"]
        if not visible or preferred is not None and preferred not in visible:
            raise Invalid("Select a visible report worksheet.")
        order = [preferred] if preferred else [name for name in visible if not normalized(name).startswith(
            ("instructions", "example", "validationsheet", "summary", "index"))] or visible
        found = []
        for name in order[:24]:
            for index, row in enumerate(rows(name), 1):
                if index > 30:
                    break
                headers = header_values(row)
                columns = chosen_columns(headers)
                strength = (5 if "sku" in columns else 0) + (4 if "status" in columns else 0) + (2 if "message" in columns else 0)
                if strength:
                    found.append((strength, name, index, headers, columns))
        if found:
            _, name, index, headers, columns = max(found, key=lambda item: item[0])
        else:
            name = order[0]
            index = 1
            headers = header_values(next(iter(rows(name)), []))
            columns = {}
        first = index + (2 if normalized(name).endswith("fillthis") else 1)
    return {"sheets": visible, "sheet": name, "header": index, "first": first, "headers": headers, "columns": columns}


def disposition(status, message):
    token = normalized(status)
    if token in FAILED:
        return "failed"
    if token in PENDING:
        return "pending"
    if token in PASSED:
        return "passed" if not message else "review"
    return "review" if status or message else "unreported"


def guess_fix_target(message):
    """Map portal QC text to a catalogue field for Go Live / studio jump links."""
    blob = normalized(message or "")
    if not blob:
        return None
    rules = (
        ("thickness", ("thickness", "micron", "mm", "productthickness")),
        ("hsn", ("hsn",)),
        ("gst", ("gst", "taxcode")),
        ("selling_price", ("sellingprice", "selling price", "isp", "meeshoprice")),
        ("mrp", ("mrp", "maximumretail")),
        ("stock", ("stock", "inventory", "quantity")),
        ("manufacturer", ("manufacturer",)),
        ("packer", ("packer",)),
        ("manufacturer_address", ("manufactureraddress",)),
        ("pack_quantity", ("packof", "pack quantity", "netquantity", "combo")),
        ("jewellery_type", ("jewellerytype", "vertical", "brooch", "necklace", "pendant")),
        ("description", ("description", "productdescription")),
        ("image_urls", ("image", "photo", "picture")),
        ("colour", ("colour", "color")),
        ("material", ("material", "fabric")),
        ("weight", ("weight", "gram")),
        ("name", ("title", "product name", "producttitle")),
        ("brand", ("brand",)),
        ("country_of_origin", ("countryoforigin", "country of origin")),
    )
    text_l = (message or "").casefold()
    for target, needles in rules:
        if any(needle.replace(" ", "") in blob or needle in text_l for needle in needles):
            return target
    return None


def evidence_rows(content, filename, sheet, header, columns, expected, *, first=None):
    expected_map = {sku_identity(sku): sku for sku in expected}
    matched, outside = {}, 0
    precedence = {"failed": 5, "review": 4, "pending": 3, "passed": 2, "unreported": 1}
    with open_catalogue(content, filename) as (sheets, rows):
        if sheet not in {item["name"] for item in sheets if item["state"] == "visible"}:
            raise Invalid("The selected report worksheet was not found.")
        for index, row in enumerate(rows(sheet), 1):
            if index < (first if first is not None else header + 1):
                continue
            if index > 12000:
                raise Invalid("The report exceeds 12,000 visible rows. Use the relevant marketplace report tab.")
            def cell(key, size):
                column = columns.get(key)
                return text(row[column - 1])[:size] if column and column <= len(row) else ""

            identifier = cell("sku", 160)
            sku = expected_map.get(sku_identity(identifier))
            if not sku:
                if identifier:
                    outside += 1
                continue
            status, message = cell("status", 180), cell("message", 1500)
            verdict = disposition(status, message)
            previous = matched.get(sku)
            if previous is None or precedence[verdict] > precedence[previous["outcome"]]:
                matched[sku] = {
                    "sku": sku, "outcome": verdict, "portal_status": status, "message": message,
                    "row": index, "target": guess_fix_target(message) if verdict in {"failed", "review"} else None,
                }
    items = [
        matched.get(sku, {
            "sku": sku, "outcome": "unreported", "portal_status": "", "message": "", "row": None, "target": None,
        })
        for sku in expected
    ]
    return items, outside


def put_routes(api, body, string, form_int, catalogue_file):
    def selected_export(export_id):
        row = db().execute(
            "SELECT e.id,e.filename,e.selection,e.data,t.marketplace,t.label FROM listing_exports e"
            " JOIN marketplace_templates t ON e.org_id=t.org_id AND e.template_id=t.id"
            " WHERE e.org_id=? AND e.id=?", (g.org, export_id),
        ).fetchone()
        if not row:
            abort(404, description="Export was not found.")
        return row

    def selected_receipt(receipt_id):
        row = db().execute("SELECT * FROM portal_receipts WHERE org_id=? AND id=?", (g.org, receipt_id)).fetchone()
        if not row:
            abort(404, description="Portal receipt was not found.")
        return row

    def show_portal(market):
        name, url, guidance = PORTALS[market]
        return {"name": name, "url": url, "guidance": guidance}

    @api.get("/api/products/<product_id>/listing-progress")
    def listing_progress(product_id):
        product = db().execute("SELECT sku,version FROM products WHERE org_id=? AND id=?",
                               (g.org, product_id)).fetchone()
        if not product:
            abort(404, description="Product was not found.")
        progress = {}
        for market in PORTALS:
            export = db().execute(
                "SELECT e.id,e.filename,e.product_versions FROM listing_exports e"
                " JOIN marketplace_templates t ON t.org_id=e.org_id AND t.id=e.template_id"
                " WHERE e.org_id=? AND t.marketplace=?"
                " AND EXISTS (SELECT 1 FROM json_each(e.product_versions) WHERE key=?)"
                " AND EXISTS (SELECT 1 FROM json_each(e.selection) WHERE value=?)"
                " ORDER BY e.created_at DESC,e.rowid DESC LIMIT 1",
                (g.org, market, product_id, product["sku"]),
            ).fetchone()
            status = {"portal": show_portal(market), "stage": "not_started", "evidence_required": True}
            progress[market] = status
            if not export:
                continue
            status.update(export_id=export["id"], filename=export["filename"], stage="file_ready",
                          stale=json.loads(export["product_versions"])[product_id] != product["version"])
            receipt = db().execute(
                "SELECT id,recorded_at FROM portal_receipts WHERE org_id=? AND export_id=?"
                " ORDER BY recorded_at DESC,rowid DESC LIMIT 1", (g.org, export["id"]),
            ).fetchone()
            if not receipt:
                continue
            # Upload recorded — QC evidence still required until a report lands.
            status.update(stage="uploaded", receipt_id=receipt["id"], evidence_required=True)
            reports = db().execute(
                "SELECT id,outcomes_json FROM portal_reports WHERE org_id=? AND receipt_id=?"
                " ORDER BY recorded_at DESC,rowid DESC", (g.org, receipt["id"]),
            ).fetchall()
            if reports:
                status["stage"] = "qc_pending"
            for report in reports:
                outcome = next((row for row in json.loads(report["outcomes_json"])["rows"]
                                if row["sku"] == product["sku"] and row["row"] is not None), None)
                if outcome:
                    status["stage"] = {
                        "passed": "qc_passed",
                        "failed": "qc_failed",
                        "pending": "qc_pending",
                    }.get(outcome["outcome"], "qc_pending")
                    status["finding"] = outcome["message"]
                    status["fix_target"] = outcome.get("target") or guess_fix_target(outcome.get("message"))
                    status["evidence_required"] = status["stage"] in {"qc_pending", "uploaded"}
                    if status["stage"] == "qc_passed" and not status["stale"]:
                        status["visibility_report"] = report["id"]
                        visibility = db().execute(
                            "SELECT url,confirmed_at FROM portal_visibility WHERE org_id=? AND report_id=? AND sku=?",
                            (g.org, report["id"], product["sku"])).fetchone()
                        if visibility:
                            # Buyer-visible proof captured — treat as active + live.
                            status.update(stage="live_confirmed", active=True, visibility=dict(visibility),
                                          evidence_required=False)
                        else:
                            status.update(stage="active", active=True, evidence_required=False)
                    break
        if g.member["role"] == "owner":
            amz = amazon.config_for(g.org)
            if amz:
                progress["amazon_in"]["connection"] = {
                    "activity": amazon.product_activity(amz, product_id, product["version"]),
                }
            if flipkart.connection(g.org):
                progress["flipkart"]["connection"] = {}
        return jsonify(marketplaces=progress)

    @api.post("/api/products/<product_id>/listing-visibility")
    def record_visibility(product_id):
        if g.member["role"] != "owner":
            abort(403, description="A workspace owner must confirm listing visibility.")
        data = body()
        market = data.get("marketplace")
        if not isinstance(market, str) or market not in SHOPPER_DOMAINS or data.get("confirmed_visible") is not True:
            raise Invalid("Confirm the marketplace and that you viewed the shopper listing.")
        url = string(data.get("url"), 1000, "Shopper listing URL")
        try:
            parsed = urlsplit(url)
            if (parsed.scheme != "https" or parsed.netloc.lower() not in SHOPPER_DOMAINS[market]
                    or parsed.path in {"", "/"} or any(character.isspace() for character in url)
                    or "\\" in url):
                raise ValueError
        except ValueError:
            raise Invalid("Enter the HTTPS product-page link for this marketplace.") from None
        with write(db()):
            current = listing_progress(product_id).get_json()["marketplaces"][market]
            report = current.get("visibility_report")
            if not report or data.get("report_id") != report:
                raise Invalid("Attach passing QC evidence for the current export before recording visibility.")
            sku = db().execute("SELECT sku FROM products WHERE org_id=? AND id=?", (g.org, product_id)).fetchone()[0]
            saved = db().execute(
                "INSERT OR IGNORE INTO portal_visibility VALUES (?,?,?,?,?,?)",
                (g.org, report, sku, parsed._replace(query="", fragment="").geturl(), g.member["user_id"], now()))
            if saved.rowcount:
                audit(db(), g.org, g.member["user_id"], "portal.visibility_confirmed",
                      "Seller confirmed shopper visibility for a QC-passed SKU.")
        return jsonify(ok=True), 201 if saved.rowcount else 200

    @api.get("/api/portal-uploads")
    def portal_uploads():
        rows = db().execute(
            "SELECT e.id,e.filename,e.created_at,t.marketplace,t.label"
            " FROM listing_exports e JOIN marketplace_templates t ON e.org_id=t.org_id AND e.template_id=t.id"
            " WHERE e.org_id=? ORDER BY e.created_at DESC,e.rowid DESC LIMIT 100", (g.org,),
        )
        return jsonify(exports=[dict(row) | {"portal": show_portal(row["marketplace"])} for row in rows])

    @api.get("/api/portal-uploads/<export_id>")
    def portal_activity(export_id):
        exported = selected_export(export_id)
        entries = [dict(row) for row in db().execute(
            "SELECT id,provider_reference,artifact_sha256,uploaded_filename,recorded_at FROM portal_receipts WHERE org_id=? AND export_id=?"
            " ORDER BY recorded_at DESC,rowid DESC", (g.org, export_id),
        )]
        for receipt in entries:
            reports = [dict(row) for row in db().execute(
                "SELECT id,filename,recorded_at,report_sha256,outcomes_json FROM portal_reports WHERE org_id=? AND receipt_id=?"
                " ORDER BY recorded_at DESC,rowid DESC LIMIT 25", (g.org, receipt["id"]),
            )]
            for report in reports:
                report["outcomes"] = json.loads(report.pop("outcomes_json"))
            receipt["reports"] = reports
        return jsonify(filename=exported["filename"], portal=show_portal(exported["marketplace"]), receipts=entries,
                       sku_count=len(json.loads(exported["selection"])), artifact_sha256=hashlib.sha256(exported["data"]).hexdigest(),
                       manual_paste=exported["filename"].endswith("-legacy-handoff.zip"))

    @api.post("/api/portal-uploads/<export_id>/receipts")
    def add_portal_receipt(export_id):
        exported = selected_export(export_id)
        multipart = request.mimetype == "multipart/form-data"
        reference = string(request.form.get("reference") if multipart else body().get("reference"), 150, "Seller panel reference")
        if not reference or not json.loads(exported["selection"]):
            raise Invalid("Record a reference for an export with a saved seller SKU selection.")
        if multipart and request.files.get("file"):
            file, name = catalogue_file()
            uploaded_filename = secure_filename(name)[:180]
            if not uploaded_filename.lower().endswith((".xls", ".xlsx", ".xlsm", ".csv", ".tsv")):
                raise Invalid("Select the actual workbook or delimited file uploaded to the seller portal.")
            artifact = hashlib.sha256(file).hexdigest()
        else:
            if exported["filename"].endswith("-legacy-handoff.zip"):
                raise Invalid("Select the completed XLS workbook that you uploaded. The ZIP handoff is not the portal upload file.")
            uploaded_filename = exported["filename"]
            artifact = hashlib.sha256(exported["data"]).hexdigest()
        with write(db()):
            new = uid()
            saved = db().execute(
                 "INSERT OR IGNORE INTO portal_receipts VALUES (?,?,?,?,?,?,?,?)",
                (g.org, new, export_id, reference, artifact, uploaded_filename, g.member["user_id"], now()),
            )
            if saved.rowcount:
                audit(db(), g.org, g.member["user_id"], "portal.receipt_recorded", "Seller recorded a portal upload reference.")
            else:
                prior = db().execute("SELECT id,artifact_sha256 FROM portal_receipts WHERE org_id=? AND export_id=? AND provider_reference=?",
                                     (g.org, export_id, reference)).fetchone()
                if prior["artifact_sha256"] != artifact:
                    return jsonify(error="This seller panel reference already belongs to a different uploaded file."), 409
                new = prior["id"]
        return jsonify(id=new), 201 if saved.rowcount else 200

    @api.post("/api/portal-receipts/<receipt_id>/preview")
    def preview_portal_report(receipt_id):
        selected_receipt(receipt_id)
        content, filename = catalogue_file()
        return jsonify(probe(content, filename, request.form.get("sheet") or None))

    @api.post("/api/portal-receipts/<receipt_id>/reports")
    def attach_portal_report(receipt_id):
        receipt = selected_receipt(receipt_id)
        exported = selected_export(receipt["export_id"])
        expected = json.loads(exported["selection"])
        content, filename = catalogue_file()
        sheet = string(request.form.get("sheet"), 140, "Report worksheet")
        header = form_int("header", 1)
        first = form_int("first", header + 1)
        columns = {key: form_int(key) for key in ALIASES}
        if not 1 <= header <= 200 or not header < first <= 202 or not columns["sku"] or not (columns["status"] or columns["message"]) or (
            any(not 1 <= column <= 256 for column in columns.values() if column is not None)
        ) or len({value for value in columns.values() if value}) != sum(1 for value in columns.values() if value):
            raise Invalid("Select the header, SKU column and at least one distinct status or error column.")
        outcomes, outside = evidence_rows(content, filename, sheet, header, columns, expected, first=first)
        if not any(item["row"] is not None for item in outcomes):
            raise Invalid("No report SKUs match this export. Verify the report and selected SKU column.")
        report_key = hashlib.sha256(content).hexdigest()
        mapping = json.dumps(columns, sort_keys=True)
        filename = secure_filename(filename)[:180] or "seller-report"
        with write(db()):
            prior = db().execute("SELECT id FROM portal_reports WHERE org_id=? AND receipt_id=? AND report_sha256=?"
                                  " AND sheet=? AND header=? AND first_row=? AND columns_json=?",
                                 (g.org, receipt_id, report_key, sheet, header, first, mapping)).fetchone()
            if prior:
                return jsonify(id=prior["id"], duplicate=True)
            identifier = uid()
            if db().execute("SELECT count(*) FROM portal_reports WHERE org_id=? AND receipt_id=?", (g.org, receipt_id)).fetchone()[0] >= 25:
                raise Invalid("This upload reference already contains 25 report files.")
            payload = {"rows": outcomes, "outside_export": outside,
                       "all_reported_passed": bool(outcomes) and all(item["outcome"] == "passed" for item in outcomes)}
            db().execute("INSERT INTO portal_reports VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                         (g.org, identifier, receipt_id, filename, content, report_key, sheet, header, first, mapping,
                          json.dumps(payload, ensure_ascii=False), g.member["user_id"], now()))
            audit(db(), g.org, g.member["user_id"], "portal.report_imported", "Seller attached portal evidence.")
        return jsonify(id=identifier, duplicate=False, outcomes=payload), 201

    @api.get("/api/portal-reports/<report_id>/download")
    def portal_report_download(report_id):
        report = db().execute("SELECT filename,original FROM portal_reports WHERE org_id=? AND id=?", (g.org, report_id)).fetchone()
        if not report:
            abort(404, description="Portal report was not found.")
        return send_file(BytesIO(report["original"]), download_name=report["filename"], as_attachment=True, mimetype="application/octet-stream")
