import hashlib
import json
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from flask import abort, g, jsonify, request, send_file
from werkzeug.utils import secure_filename

from . import marketplace_categories, native_xls, templates
from .catalogue import Invalid, attribute, clean, definitions, normalized, now
from .db import db, uid, write
from .marketplaces import MARKETPLACES


MYNTRA_RING_FIELDS = {
    "circumferenceinches": "circumference_inches",
    "isstandardsizepresentonlabel": "standard_size_on_label",
}


def myntra_ring_fields(marketplace, category, settings):
    if marketplace != "myntra" or category != "jewellery" or normalized(settings["sheet"]) != "ring":
        return []
    return [(field, MYNTRA_RING_FIELDS[normalized(field["label"])])
            for field in settings["fields"] if normalized(field["label"]) in MYNTRA_RING_FIELDS]


def put_routes(api, body, string, form_int, catalogue_file):
    def scoped_template(template_id):
        row = db().execute("SELECT * FROM marketplace_templates WHERE org_id=? AND id=?", (g.org, template_id)).fetchone()
        if not row:
            abort(404, description="Template was not found.")
        return row

    def latest(row):
        revision = db().execute(
            "SELECT revision,settings FROM template_mapping_revisions WHERE org_id=? AND template_id=? ORDER BY revision DESC LIMIT 1",
            (g.org, row["id"]),
        ).fetchone()
        return revision["revision"], json.loads(revision["settings"])

    def summary(row):
        return {key: row[key] for key in ("id", "marketplace", "category", "label", "filename", "digest", "version", "created_at")}

    def details(row):
        revision, settings = latest(row)
        return summary(row) | {"revision": revision, "settings": settings}

    @api.get("/api/templates")
    def marketplace_templates():
        category = request.args.get("category")
        rows = db().execute(
            "SELECT t.id,t.marketplace,t.category,t.label,t.filename,t.digest,t.version,t.created_at,"
            " (SELECT json_extract(r.settings,'$.reviewed') FROM template_mapping_revisions r"
            " WHERE r.org_id=t.org_id AND r.template_id=t.id ORDER BY r.revision DESC LIMIT 1) AS reviewed"
            " FROM marketplace_templates t WHERE t.org_id=?" + (" AND t.category=?" if category else "") +
            " ORDER BY t.created_at DESC,t.version DESC LIMIT 120", (g.org, category) if category else (g.org,),
        )
        return jsonify(
            templates=[summary(row) | {"reviewed": bool(row["reviewed"])} for row in rows],
            marketplaces=MARKETPLACES,
            portal_categories=marketplace_categories.catalog_summary(),
        )

    @api.post("/api/templates/preview")
    def preview_template():
        data, name = catalogue_file()
        return jsonify(templates.peek(data, name, request.form.get("sheet")))

    @api.post("/api/templates")
    def upload_template():
        data, filename = catalogue_file()
        filename = secure_filename(filename)[:180]
        marketplace = request.form.get("marketplace")
        category = request.form.get("category")
        categories = g.categories
        if marketplace not in MARKETPLACES or category not in categories or category == "other":
            raise Invalid("Choose a marketplace and a mapped master category.")
        label = string(request.form.get("label", Path(filename).stem), 100, "Template name")
        if not label:
            raise Invalid("Enter a template name.")
        sheet = request.form.get("sheet") or templates.peek(data, filename)["sheet"]
        header = form_int("header", 1)
        first = form_int("first", header + 1)
        settings = templates.inspect_template(data, filename, sheet, header, first, definitions(category, categories))
        for field, target in myntra_ring_fields(marketplace, category, settings):
            field.update(target=target, required=True, required_by_template=True)
        settings["category_label"] = marketplace_categories.suggest_category_label(
            category, marketplace, None,
            string(request.form.get("category_label", ""), 140, "Marketplace category"),
        )
        portal = marketplace_categories.resolve(category, marketplace)
        if portal:
            settings["portal_category"] = portal.get("category") or ""
            settings["portal_subcategory"] = portal.get("subcategory") or ""
            settings["portal_path"] = marketplace_categories.path_label(portal)
        digest = hashlib.sha256(data).hexdigest()
        identity = (g.org, marketplace, category, label)
        with write(db()):
            prior = db().execute(
                "SELECT * FROM marketplace_templates WHERE org_id=? AND marketplace=? AND category=? AND label=?"
                " ORDER BY version DESC LIMIT 1", identity
            ).fetchone()
            if prior and prior["digest"] == digest and all(json.loads(prior["settings"]).get(key) == settings[key] for key in ("sheet", "header", "first", "category_label")):
                return jsonify(template=details(prior))
            memory = {}
            for saved in db().execute(
                "SELECT mapping.settings FROM template_mapping_revisions mapping JOIN marketplace_templates workbooks"
                " ON mapping.org_id=workbooks.org_id AND mapping.template_id=workbooks.id WHERE workbooks.org_id=?"
                " AND workbooks.marketplace=? AND workbooks.category=? ORDER BY mapping.created_at DESC,mapping.rowid DESC LIMIT 30",
                (g.org, marketplace, category),
            ):
                learned = json.loads(saved["settings"])
                if learned.get("reviewed"):
                    for field in learned["fields"]:
                        token = normalized(field["label"])
                        if field["target"] and token not in memory:
                            memory[token] = field["target"]
            allowed = set(definitions(category, categories)) | set(templates.MAPPING_FIELDS)
            for field in settings["fields"]:
                token = normalized(field["label"])
                if memory.get(token) in allowed:
                    field["target"] = memory[token]
                    field["suggestion"] = "Previous reviewed mapping"
                elif field["target"]:
                    field["suggestion"] = "Header match"
            for field, target in myntra_ring_fields(marketplace, category, settings):
                field["target"] = target
                field["suggestion"] = "Myntra ring measurement requirement"
            version = prior["version"] + 1 if prior else 1
            identifier = uid()
            encoded = json.dumps(settings)
            db().execute(
                "INSERT INTO marketplace_templates VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (g.org, identifier, marketplace, category, label, filename, digest, version, data, encoded, now()),
            )
            db().execute("INSERT INTO template_mapping_revisions VALUES (?,?,?,?,?,?)",
                         (g.org, identifier, 1, encoded, g.member["user_id"], now()))
        return jsonify(template=details(scoped_template(identifier))), 201

    @api.get("/api/templates/<template_id>")
    def get_template(template_id):
        row = scoped_template(template_id)
        return jsonify(template=details(row))

    @api.patch("/api/templates/<template_id>")
    def update_template(template_id):
        data = body()
        with write(db()):
            row = scoped_template(template_id)
            revision, settings = latest(row)
            if data.get("revision") != revision:
                return jsonify(error="The mapping changed. Reload the template before saving."), 409
            fields = data.get("fields")
            if not isinstance(fields, list) or len(fields) != len(settings["fields"]):
                raise Invalid("Send a mapping for each template field.")
            targets = set(definitions(row["category"], g.categories)) | set(templates.MAPPING_FIELDS)
            used_sku = False
            for old, new in zip(settings["fields"], fields, strict=True):
                if not isinstance(new, dict) or new.get("column") != old["column"] or (
                    not isinstance(new.get("target"), str) or new.get("target") not in targets | {""}
                ) or type(new.get("required")) is not bool:
                    raise Invalid("Invalid template field mapping.")
                maximum = new.get("max_length")
                if maximum is not None and (type(maximum) is not int or not 1 <= maximum <= 32767):
                    raise Invalid("Enter a valid character limit.")
                if old["required"] and not new["required"] and old.get("required_by_template"):
                    raise Invalid("A required template field must remain required.")
                old.setdefault("required_by_template", old["required"])
                old.update({"target": new["target"], "required": new["required"] or old["required_by_template"], "max_length": maximum})
                used_sku |= new["target"] == "sku"
            if not used_sku:
                raise Invalid("Map the seller SKU column before saving.")
            settings["category_label"] = marketplace_categories.suggest_category_label(
                row["category"], row["marketplace"], None,
                string(data.get("category_label", ""), 140, "Marketplace category"),
            )
            portal = marketplace_categories.resolve(row["category"], row["marketplace"])
            if portal:
                settings["portal_category"] = portal.get("category") or ""
                settings["portal_subcategory"] = portal.get("subcategory") or ""
                settings["portal_path"] = marketplace_categories.path_label(portal)
            settings["reviewed"] = True
            db().execute("INSERT INTO template_mapping_revisions VALUES (?,?,?,?,?,?)",
                         (g.org, template_id, revision + 1, json.dumps(settings), g.member["user_id"], now()))
        return get_template(template_id)

    @api.post("/api/templates/<template_id>/confirm")
    def confirm_template(template_id):
        """One-click: keep suggested mappings and mark the template ready for launch."""
        with write(db()):
            row = scoped_template(template_id)
            revision, settings = latest(row)
            if not any(field.get("target") == "sku" for field in settings.get("fields", [])):
                raise Invalid("Map the seller SKU column before confirming this template.")
            if settings.get("reviewed"):
                return get_template(template_id)
            settings["reviewed"] = True
            db().execute(
                "INSERT INTO template_mapping_revisions VALUES (?,?,?,?,?,?)",
                (g.org, template_id, revision + 1, json.dumps(settings), g.member["user_id"], now()),
            )
        return get_template(template_id)

    @api.post("/api/templates/<template_id>/apply-preset")
    def apply_template_preset(template_id):
        """Fill blank column targets from a Vidyora Flipkart/Meesho jewellery/décor preset."""
        from . import template_presets
        from .catalogue import normalized
        data = body()
        preset_id = data.get("preset_id") or data.get("preset")
        with write(db()):
            row = scoped_template(template_id)
            revision, settings = latest(row)
            key = f"{row['marketplace']}:{row['category']}"
            preset = template_presets.get(preset_id) if preset_id else template_presets.PRESETS.get(key)
            if not preset:
                raise Invalid("No Vidyora preset for this marketplace and category yet.")
            by_norm = {normalized(label): target for label, target in preset["fields"].items()}
            filled = 0
            for field in settings.get("fields", []):
                if field.get("target"):
                    continue
                target = by_norm.get(normalized(field.get("label") or ""))
                if target:
                    field["target"] = target
                    field["suggestion"] = "Vidyora recommended mapping"
                    filled += 1
            if not any(field.get("target") == "sku" for field in settings.get("fields", [])):
                raise Invalid("Preset could not map the seller SKU column — check the workbook headers.")
            settings["reviewed"] = True
            settings["preset_id"] = preset["id"]
            db().execute(
                "INSERT INTO template_mapping_revisions VALUES (?,?,?,?,?,?)",
                (g.org, template_id, revision + 1, json.dumps(settings), g.member["user_id"], now()),
            )
        return jsonify(template=details(scoped_template(template_id)), filled=filled, preset=preset["id"])

    @api.get("/api/templates/<template_id>/original")
    def original_template(template_id):
        row = scoped_template(template_id)
        return send_file(BytesIO(row["original"]), download_name=row["filename"], as_attachment=True, mimetype="application/octet-stream")

    def build_batch(batch):
        if not isinstance(batch, dict):
            raise Invalid("Select a template and one or more SKUs.")
        template_id = string(batch.get("template_id"), 40, "Template")
        row = scoped_template(template_id)
        revision, settings = latest(row)
        skus = batch.get("skus")
        if not isinstance(skus, list) or not 1 <= len(skus) <= templates.MAX_EXPORT_ROWS or not all(
            isinstance(sku, str) and 1 <= len(sku) <= 80 for sku in skus
        ):
            raise Invalid("Enter one to 500 seller SKUs.")
        lowered = [sku.casefold() for sku in skus]
        if len(lowered) != len(set(lowered)):
            raise Invalid("Remove duplicate SKUs from the export selection.")
        products = []
        for sku in skus:
            record = db().execute("SELECT id,sku,category,attrs,status,version FROM products WHERE org_id=? AND sku=?",
                                  (g.org, sku)).fetchone()
            variant = None
            if not record:
                variant = db().execute(
                    "SELECT v.sku,v.combination,v.price,v.stock,p.id,p.sku AS parent_sku,p.category,p.attrs,p.status,p.version"
                    " FROM product_variants v JOIN products p ON v.org_id=p.org_id AND v.product_id=p.id"
                    " WHERE v.org_id=? AND v.sku=?", (g.org, sku),
                ).fetchone()
                record = variant
            if not record or record["status"] == "archived":
                raise Invalid(f"SKU {sku} is missing or archived in this workspace.")
            mapped = dict(record)
            if variant:
                mapped["variant"] = json.loads(variant["combination"]) | {"parent_sku": variant["parent_sku"]}
                if variant["price"] is not None:
                    mapped["variant"]["selling_price"] = variant["price"]
                if variant["stock"] is not None:
                    mapped["variant"]["stock"] = variant["stock"]
            products.append(mapped)
        override_fields = {"name", "short_description", "description"}
        overrides = batch.get("listing_copy", {})
        if not isinstance(overrides, dict) or any(key not in override_fields for key in overrides):
            raise Invalid("Only listing title and descriptions can be customised per export.")
        if overrides:
            if len(products) != 1 or products[0]["status"] != "approved":
                raise Invalid("Custom listing copy requires one approved SKU.")
            specs = definitions(products[0]["category"], g.categories)
            attrs = json.loads(products[0]["attrs"])
            for key, raw in overrides.items():
                if key not in specs or not isinstance(raw, str) or not raw.strip():
                    raise Invalid("Enter text for each customised listing field.")
                value = clean(raw, specs[key])
                attrs[key] = attribute(value, specs[key], "seller", "verified")
            products[0]["attrs"] = json.dumps(attrs)
        content_by_sku = {}
        for product in products:
            draft = db().execute(
                "SELECT content FROM listing_content WHERE org_id=? AND product_id=? AND marketplace=?"
                " ORDER BY created_at DESC,rowid DESC LIMIT 1",
                (g.org, product["id"], row["marketplace"]),
            ).fetchone()
            if draft:
                try:
                    content_by_sku[product["sku"]] = json.loads(draft["content"])
                except (TypeError, ValueError, json.JSONDecodeError):
                    pass
        values, issues = templates.listing_rows(products, settings, row["original"], row["filename"], {
            "category": row["category"],
            "category_label": settings.get("category_label", ""),
            "marketplace": row["marketplace"],
            "content_by_sku": content_by_sku,
        })
        for field, target in myntra_ring_fields(row["marketplace"], row["category"], settings):
            if field["target"] != target or not field["required"]:
                issues.insert(0, {"level": "critical", "sku": "", "row": None, "column": field["label"],
                                  "message": "Map this required Myntra field to the matching verified master attribute."})
        existing = templates.first_existing_sku(row["original"], row["filename"], settings)
        if existing is not None:
            issues.insert(0, {"level": "critical", "sku": "", "row": existing, "column": "SKU",
                              "message": "This workbook already contains seller SKUs. Upload a blank listing template."})
        native = None
        if settings.get("legacy_handoff"):
            mode = batch.get("xls_mode", "native" if native_xls.available() else "handoff")
            if mode not in ("native", "handoff"):
                raise Invalid("Choose native XLS or manual handoff.")
            if mode == "handoff":
                issues.insert(0, {"level": "warning", "sku": "", "row": settings["first"], "column": "",
                                  "message": "Manual-paste XLS handoff preserves the original workbook and provides values in a separate CSV."})
            elif not any(issue["level"] == "critical" for issue in issues):
                try:
                    native = native_xls.render(row["original"], settings["sheet"], settings["first"], values)
                except Invalid as error:
                    issues.insert(0, {"level": "critical", "sku": "", "row": settings["first"], "column": "XLS",
                                      "message": str(error)})
                else:
                    issues.insert(0, {"level": "warning", "sku": "", "row": settings["first"], "column": "XLS",
                                      "message": "Native XLS structure checks passed. Confirm the marketplace's own worksheet rules in the seller panel."})
        if not settings.get("reviewed"):
            issues.insert(0, {"level": "critical", "sku": "", "row": None, "column": "", "message": "Review and save the template mapping."})
        return row, products, revision, settings, values, issues, native

    @api.post("/api/listing/preview")
    def preview_listing():
        row, products, revision, settings, values, issues, native = build_batch(body())
        return jsonify(template=summary(row), revision=revision,
                       product_versions={product["id"]: product["version"] for product in products}, rows=[
            {"sku": product["sku"], "values": {field["label"]: value[field["column"]]
                                               for field in settings["fields"] if field["column"] in value}}
            for product, value in zip(products, values, strict=True)
        ], issues=issues, xls_native=bool(native))

    @api.post("/api/listing/export")
    def create_export():
        payload = body()
        requested = payload.get("batches")
        if not isinstance(requested, list) or not 1 <= len(requested) <= 6:
            raise Invalid("Select one to six export batches.")
        all_outputs = []
        for batch in requested:
            row, products, revision, settings, values, issues, native = build_batch(batch)
            versions = {product["id"]: product["version"] for product in products}
            if ("expected_revision" in batch and batch["expected_revision"] != revision) or (
                "expected_versions" in batch and batch["expected_versions"] != versions
            ):
                return jsonify(error="The product or template mapping changed. Check the listing again before preparing the file."), 409
            if any(issue["level"] == "critical" for issue in issues):
                return jsonify(error="Resolve critical listing issues before export.", issues=issues), 422
            if any(issue["level"] == "warning" for issue in issues) and payload.get("accept_warnings") is not True:
                return jsonify(error="Review and confirm template warnings before export.", issues=issues), 422
            name = f"{row['marketplace']}-{secure_filename(row['label']) or 'listing'}-v{row['version']}-r{revision}"
            extension = Path(row["filename"]).suffix.lower()
            if extension in templates.OOXML:
                data = templates.render_xlsx(row["original"], settings["sheet"], settings["first"], values, filename=row["filename"])
                mime = ("application/vnd.ms-excel.sheet.macroEnabled.12" if extension == ".xlsm" else
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
            elif extension == ".xls":
                if native is not None:
                    data = native
                    mime = "application/vnd.ms-excel"
                else:
                    data = templates.legacy_handoff(row["original"], row["filename"], settings, values)
                    mime = "application/zip"
                    extension = "-legacy-handoff.zip"
            else:
                data = templates.render_delimited(row["original"], row["filename"], settings["first"], values)
                mime = "text/tab-separated-values" if extension == ".tsv" else "text/csv"
            all_outputs.append((uid(), row["id"], revision, versions, name + extension, mime, data, issues, [item["sku"] for item in products]))
        with write(db()):
            for out_id, template_id, revision, versions, name, mime, data, issues, selection in all_outputs:
                current_revision, _ = latest(scoped_template(template_id))
                if revision != current_revision or any(
                    not db().execute("SELECT 1 FROM products WHERE org_id=? AND id=? AND version=?",
                                     (g.org, product_id, version)).fetchone()
                    for product_id, version in versions.items()
                ):
                    return jsonify(error="A product or mapping changed during export. Review the new version."), 409
            for out_id, template_id, revision, versions, name, mime, data, issues, selection in all_outputs:
                db().execute("INSERT INTO listing_exports VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", (
                    g.org, out_id, template_id, revision, json.dumps(versions), name, mime,
                    data, json.dumps(issues), g.member["user_id"], now(), json.dumps(selection),
                ))
        return jsonify(exports=[{"id": result[0], "filename": result[4]} for result in all_outputs]), 201

    @api.get("/api/listing/exports")
    def export_history():
        rows = db().execute(
            "SELECT id,template_id,mapping_revision,filename,created_at,findings,selection FROM listing_exports"
            " WHERE org_id=? ORDER BY created_at DESC,rowid DESC LIMIT 100", (g.org,)
        )
        return jsonify(exports=[dict(row) | {"findings": json.loads(row["findings"]), "selection": json.loads(row["selection"])} for row in rows])

    def get_download(export_id):
        record = db().execute(
            "SELECT filename,content_type,data FROM listing_exports WHERE org_id=? AND id=?", (g.org, export_id)
        ).fetchone()
        if not record:
            abort(404, description="Export was not found.")
        return record

    @api.get("/api/listing/exports/<export_id>/download")
    def download_listing(export_id):
        record = get_download(export_id)
        return send_file(BytesIO(record["data"]), mimetype=record["content_type"], download_name=record["filename"], as_attachment=True)

    @api.get("/api/listing/zip")
    def download_listing_zip():
        ids = list(dict.fromkeys(request.args.getlist("id")))
        if not 1 <= len(ids) <= 6:
            raise Invalid("Select one to six exports.")
        buffer = BytesIO()
        with ZipFile(buffer, "w", ZIP_DEFLATED) as archive:
            for index, export_id in enumerate(ids, 1):
                record = get_download(export_id)
                archive.writestr(f"{index:02d}-{record['filename']}", record["data"])
        buffer.seek(0)
        return send_file(buffer, mimetype="application/zip", download_name="vidyora-marketplace-exports.zip", as_attachment=True)
