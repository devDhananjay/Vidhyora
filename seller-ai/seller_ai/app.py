import hashlib
import json
import os
import re
import secrets
import sqlite3
import time
from pathlib import Path

import click
from flask import Blueprint, Flask, Response, g, jsonify, redirect, request, send_file, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

from . import ai, amazon, bulk_sources, catalogue_imports, catalogue_tools, credits, flipkart, image_delivery, insights, live_billing, maintenance, mapping_memory, marketplace_api, order_stock, processing, release, seller_portals, spreadsheets, sso, taxonomy_admin, test_billing, worker, workspaces
from .catalogue import (
    SKU, Invalid, attribute, clean, definitions, is_media_filename_sku, missing, next_catalogue_sku, now,
    approval_issues, attrs_for_approval, taxonomy, validate_approval,
)
from . import org_defaults
from .db import close_db, create_owner, database_path, db, digest, initialize, insert_product, limit, product, sku_exists, snapshot, uid, write
from .images import attach, prepare_image

UI = Path(__file__).with_name("ui")
ASSETS = frozenset({
    "app.js", "style.css", "icons.svg", "vidyora-mark.png", "vidyora-campaign.jpg",
    "montserrat.woff2", "bodoni-moda.woff2", "Montserrat-OFL.txt", "Bodoni-Moda-OFL.txt", "workspace.js",
})
SESSION_COOKIE = "vidyora_seller_ai"
SESSION_SECONDS = 12 * 60 * 60
MAX_PRODUCT_IMAGES = 5


class ApprovalBlocked(Invalid):
    def __init__(self, fields):
        super().__init__("Review the highlighted fields before approval.")
        self.fields = fields

DUMMY_HASH = generate_password_hash("unused-placeholder")


def create_app(overrides=None):
    app = Flask(__name__, static_folder=None)
    prefix = os.getenv("SELLER_AI_PREFIX", "/vidyora-ai").rstrip("/")
    if prefix and not re.fullmatch(r"/[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*", prefix):
        raise RuntimeError("Invalid Vidyora AI URL prefix")
    app.config.update(
        DATABASE=database_path(), PREFIX=prefix, COOKIE_SECURE=os.getenv("SELLER_AI_SECURE_COOKIE", "0") == "1",
        MAX_CONTENT_LENGTH=int(os.getenv("SELLER_AI_REQUEST_MB", "32")) * 1024 * 1024,
        MAX_FORM_MEMORY_SIZE=512 * 1024, MAX_FORM_PARTS=80,
        FILE_LIMIT=int(os.getenv("SELLER_AI_FILE_MB", "8")) * 1024 * 1024,
        DAILY_LIMIT=int(os.getenv("SELLER_AI_DAILY_JOB_LIMIT", "100")),
        PROVIDERS=ai.providers(), CATEGORIES=taxonomy(),
    )
    if overrides:
        app.config.update(overrides)
    worker.threshold()
    initialize(app.config["DATABASE"])
    app.teardown_appcontext(close_db)
    api = Blueprint("seller_ai", __name__, url_prefix=app.config["PREFIX"])
    categories = app.config["CATEGORIES"]
    asset_hash = hashlib.sha256()
    for name in sorted(ASSETS):
        asset_hash.update((UI / name).read_bytes())
    asset_version = asset_hash.hexdigest()[:20]

    @app.after_request
    def headers(response):
        public_image = "/shared-product-images/" in request.path or "/shared-images/" in request.path
        if request.endpoint == "seller_ai.versioned_asset" and response.status_code in (200, 206, 304):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "public, max-age=86400" if public_image else "private, no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Robots-Tag"] = "noindex, nofollow"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; object-src 'none'; img-src 'self' blob:; "
            "base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        )
        return response

    @app.errorhandler(ApprovalBlocked)
    def approval_blocked(error):
        return jsonify(error=str(error), fields=error.fields), 400

    @app.errorhandler(Invalid)
    def invalid(error):
        return jsonify(error=str(error)), 400

    @app.errorhandler(HTTPException)
    def http_error(error):
        return jsonify(error=error.description), error.code

    @app.errorhandler(500)
    def internal_error(_error):
        return jsonify(error="Vidyora AI encountered an internal error."), 500

    @api.before_request
    def access():
        if "/api/" not in request.path:
            return
        if request.endpoint in {"seller_ai.razorpay_test_webhook", "seller_ai.razorpay_live_webhook"}:
            return
        if request.method not in {"GET", "HEAD", "OPTIONS"} and request.headers.get("X-Seller-AI") != "1":
            return jsonify(error="Refresh Vidyora AI and try again."), 403
        if request.endpoint in {"seller_ai.health", "seller_ai.login", "seller_ai.sso_consume",
                                "seller_ai.account_capabilities", "seller_ai.account_request",
                                "seller_ai.inspect_account_link", "seller_ai.complete_account_link"}:
            return
        token = request.cookies.get(SESSION_COOKIE, "")
        if len(token) < 32 or len(token) > 100:
            return jsonify(error="Sign in to continue."), 401
        row = db().execute(
            "SELECT sessions.org_id,sessions.user_id,users.email,organizations.name,members.role FROM sessions"
            " JOIN organizations ON organizations.id=sessions.org_id JOIN users ON users.id=sessions.user_id"
            " JOIN members USING(org_id,user_id) WHERE token_hash=? AND expires>?",
            (digest(token), int(time.time())),
        ).fetchone()
        if not row:
            return jsonify(error="Sign in to continue."), 401
        g.session_hash = digest(token)
        g.member = dict(row)
        g.org = row["org_id"]
        g.categories = taxonomy_admin.active_categories(db(), categories)

    def body():
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            raise Invalid("Send a JSON object.")
        return data

    def string(value, maximum, label):
        if not isinstance(value, str) or len(value) > maximum or "\0" in value:
            raise Invalid(f"{label} must be text up to {maximum} characters.")
        return value.strip()

    def sku_value(value):
        value = string(value, 80, "SKU")
        if not SKU.fullmatch(value):
            raise Invalid("Enter a SKU using letters, numbers, spaces, hyphens, dots, underscores or slashes.")
        return value

    def bounded_int(value, minimum, maximum, label):
        if type(value) is not int or not minimum <= value <= maximum:
            raise Invalid(f"{label} must be between {minimum} and {maximum}.")
        return value

    def form_int(key, default=None):
        value = request.form.get(key)
        if value in (None, ""):
            return default
        if not re.fullmatch(r"[0-9]{1,4}", value):
            raise Invalid(f"Enter a valid {key}.")
        return int(value)

    def scoped_product(product_id):
        row = product(db(), g.org, product_id)
        if not row:
            from flask import abort
            abort(404, description="Product was not found.")
        return row

    def workspace_defaults_payload():
        return org_defaults.load(db(), g.org, seller_name=g.member.get("name", ""))

    def product_json(row, detail=False):
        from .enrichment import apply_defaults, clarifying_questions
        from .channel_rules import product_channel_readiness
        result = dict(row)
        result.pop("org_id")
        result["attrs"] = json.loads(result["attrs"])
        category = row["category"] if row["category"] in g.categories else "other"
        specs = definitions(category, g.categories)
        defaults = workspace_defaults_payload()
        if detail:
            result["images"] = [dict(image) for image in db().execute(
                "SELECT images.digest,images.filename,blobs.width,blobs.height FROM images JOIN blobs USING(org_id,digest)"
                " WHERE org_id=? AND product_id=? ORDER BY position", (g.org, row["id"])
            )]
            if result["images"] and row["status"] in {"draft", "review"}:
                # In-memory only so Approve still validates the stored attrs; Save/Analyse persists choices.
                result["attrs"] = apply_defaults(
                    category, result["attrs"], g.categories, seller_name=g.member.get("name", ""),
                    workspace_defaults=defaults,
                )
            result["questions"] = clarifying_questions(category, result["attrs"], g.categories) if result["images"] else []
            result["channel_readiness"] = product_channel_readiness(
                {"sku": row["sku"], "attrs": result["attrs"]},
                stock_floors={
                    "meesho": defaults.get("meesho_stock_floor"),
                    "flipkart": defaults.get("flipkart_stock_floor"),
                },
            )
            result["price_suggestions"] = org_defaults.price_suggestions(
                defaults,
                cost=(result["attrs"].get("cost_price") or {}).get("value"),
                selling=(result["attrs"].get("selling_price") or {}).get("value"),
                mrp=(result["attrs"].get("mrp") or {}).get("value"),
            )
        result["missing"] = missing(result["attrs"], specs)
        if detail:
            result["approval_issues"] = approval_issues(category, result["attrs"], specs)
        return result

    def catalogue_file():
        upload = request.files.get("file")
        if not upload or not upload.filename:
            raise Invalid("Choose an Excel or CSV catalogue.")
        maximum = app.config["FILE_LIMIT"]
        contents = upload.stream.read(maximum + 1)
        if not contents or len(contents) > maximum:
            raise Invalid("Catalogue is empty or exceeds the file size limit.")
        return contents, upload.filename

    @api.get("/")
    def home():
        page = (UI / "index.html").read_text(encoding="utf-8")
        return Response(page.replace('="assets/', f'="assets/{asset_version}/'), mimetype="text/html")

    @api.get("/assets/<name>")
    def assets(name):
        if name not in ASSETS:
            return "", 404
        return send_from_directory(UI, name)

    @api.get("/assets/<version>/<name>")
    def versioned_asset(version, name):
        if version != asset_version:
            return "", 404
        return assets(name)

    @api.get("/api/health")
    def health():
        db().execute("SELECT 1 FROM organizations LIMIT 1")
        return jsonify(status="ok")

    def issue_session(user_id, org_id):
        token = secrets.token_urlsafe(32)
        connection = db()
        with write(connection):
            connection.execute("DELETE FROM sessions WHERE expires<=?", (int(time.time()),))
            old = request.cookies.get(SESSION_COOKIE, "")
            if len(old) <= 100:
                connection.execute("DELETE FROM sessions WHERE token_hash=?", (digest(old),))
            connection.execute("INSERT INTO sessions VALUES (?,?,?,?)",
                               (digest(token), user_id, org_id, int(time.time()) + SESSION_SECONDS))
        return token

    @api.post("/api/login")
    def login():
        data = body()
        email = string(data.get("email"), 254, "Email").lower()
        password = data.get("password")
        if not isinstance(password, str) or len(password) > 160:
            raise Invalid("Enter your password.")
        connection = db()
        if not limit(connection, "login_ip", request.remote_addr or "unknown", 30, 900):
            return jsonify(error="Too many sign-in attempts. Try again later."), 429
        if not limit(connection, "login_email", email, 10, 900):
            return jsonify(error="Too many sign-in attempts. Try again later."), 429
        user = connection.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        password_ok = check_password_hash(user["password_hash"] if user else DUMMY_HASH, password)
        if not user or not password_ok:
            return jsonify(error="Email or password is incorrect."), 401
        membership = connection.execute("SELECT org_id FROM members WHERE user_id=? ORDER BY org_id LIMIT 1", (user["id"],)).fetchone()
        if not membership:
            return jsonify(error="No workspace membership."), 403
        token = issue_session(user["id"], membership["org_id"])
        response = jsonify(ok=True)
        response.set_cookie(SESSION_COOKIE, token, max_age=SESSION_SECONDS, httponly=True,
                            secure=app.config["COOKIE_SECURE"], samesite="Lax", path=prefix or "/")
        return response

    @api.get("/api/sso/consume")
    def sso_consume():
        connection = db()
        if not limit(connection, "sso_ip", request.remote_addr or "unknown", 40, 900):
            return redirect((prefix or "") + "/#sso-error")
        try:
            email, name = sso.verify_token(request.args.get("token", ""))
            user_id, org_id = sso.resolve_membership(connection, email, name)
        except sso.SsoError:
            return redirect((prefix or "") + "/#sso-error")
        next_path = request.args.get("next", "") or ""
        if not re.fullmatch(r"[A-Za-z0-9/_-]{0,80}", next_path):
            next_path = ""
        landing = (prefix or "") + "/" + (("#" + next_path) if next_path else "")
        token = issue_session(user_id, org_id)
        response = redirect(landing)
        response.set_cookie(SESSION_COOKIE, token, max_age=SESSION_SECONDS, httponly=True,
                            secure=app.config["COOKIE_SECURE"], samesite="Lax", path=prefix or "/")
        return response

    @api.post("/api/logout")
    def logout():
        db().execute("DELETE FROM sessions WHERE token_hash=?", (digest(request.cookies[SESSION_COOKIE]),))
        response = jsonify(ok=True)
        response.delete_cookie(SESSION_COOKIE, path=prefix or "/", secure=app.config["COOKIE_SECURE"],
                               httponly=True, samesite="Lax")
        return response

    @api.get("/api/workspace")
    def workspace():
        modes = [{"provider": provider.name, "model": provider.model} for provider in app.config["PROVIDERS"]]
        from . import marketplace_categories, template_presets
        defaults = workspace_defaults_payload()
        return jsonify(workspace={"name": g.member["name"], "email": g.member["email"], "role": g.member["role"]},
                       categories=g.categories, common=definitions("other", g.categories), ai=modes,
                       portal_categories=marketplace_categories.catalog_summary(),
                       defaults=defaults,
                       template_presets=template_presets.catalog(),
                       is_admin=bool(db().execute("SELECT 1 FROM platform_admins WHERE user_id=?",
                                                  (g.member["user_id"],)).fetchone()),
                       file_limit=app.config["FILE_LIMIT"])

    @api.get("/api/workspace/defaults")
    def get_workspace_defaults():
        return jsonify(defaults=workspace_defaults_payload())

    @api.put("/api/workspace/defaults")
    def put_workspace_defaults():
        data = body()
        payload = data.get("defaults", data)
        if not isinstance(payload, dict):
            raise Invalid("Send a defaults object.")
        with write(db()):
            saved = org_defaults.save(
                db(), g.org, payload, actor=g.member["user_id"],
                seller_name=g.member.get("name", ""),
            )
            # Keep parties directory in sync for manufacturer / packer / brand pickers.
            for kind, name_key, address_key, pin_key in (
                ("manufacturer", "manufacturer", "manufacturer_address", "manufacturer_pincode"),
                ("packer", "packer", "packer_address", "packer_pincode"),
                ("brand", "brand", None, None),
            ):
                name = str(saved.get(name_key) or "").strip()
                if not name:
                    continue
                address = str(saved.get(address_key) or "").strip() if address_key else ""
                pincode = str(saved.get(pin_key) or "").strip() if pin_key else ""
                prior = db().execute(
                    "SELECT id FROM parties WHERE org_id=? AND kind=? AND name=? COLLATE NOCASE",
                    (g.org, kind, name),
                ).fetchone()
                if prior:
                    db().execute(
                        "UPDATE parties SET address=?, pincode=?, updated_at=? WHERE org_id=? AND id=?",
                        (address, pincode, now(), g.org, prior["id"]),
                    )
                else:
                    db().execute(
                        "INSERT INTO parties VALUES (?,?,?,?,?,?,?,?)",
                        (g.org, uid(), kind, name, address, pincode, now(), now()),
                    )
        return jsonify(defaults=saved)

    @api.get("/api/products/<product_id>/channel-readiness")
    def channel_readiness(product_id):
        from .channel_rules import product_channel_readiness
        row = scoped_product(product_id)
        defaults = workspace_defaults_payload()
        attrs = json.loads(row["attrs"])
        readiness = product_channel_readiness(
            {"sku": row["sku"], "attrs": attrs},
            stock_floors={
                "meesho": defaults.get("meesho_stock_floor"),
                "flipkart": defaults.get("flipkart_stock_floor"),
            },
        )
        return jsonify(
            readiness=readiness,
            price_suggestions=org_defaults.price_suggestions(
                defaults,
                cost=(attrs.get("cost_price") or {}).get("value"),
                selling=(attrs.get("selling_price") or {}).get("value"),
                mrp=(attrs.get("mrp") or {}).get("value"),
            ),
            defaults=defaults,
        )

    @api.get("/api/dashboard")
    def dashboard():
        connection = db()
        totals = {row["status"]: row["count"] for row in connection.execute(
            "SELECT status,count(*) AS count FROM products WHERE org_id=? GROUP BY status", (g.org,)
        )}
        jobs_total = connection.execute("SELECT count(*) FROM jobs WHERE org_id=? AND status IN ('queued','running')", (g.org,)).fetchone()[0]
        usage = dict(connection.execute(
            "SELECT count(*) AS attempts,coalesce(sum(input_tokens),0) AS input_tokens,"
            " coalesce(sum(output_tokens),0) AS output_tokens, sum(estimated_cost_usd) AS estimated_cost_usd,"
            " count(estimated_cost_usd) AS priced_attempts FROM all_ai_usage WHERE org_id=?", (g.org,),
        ).fetchone())
        recent_usage = [dict(row) for row in connection.execute(
            "SELECT provider,model,outcome,input_tokens,output_tokens,estimated_cost_usd,duration_ms,created_at,operation"
            " FROM all_ai_usage WHERE org_id=? ORDER BY created_at DESC,id DESC LIMIT 20", (g.org,),
        )]
        recent = [product_json(row) for row in connection.execute(
            "SELECT * FROM products WHERE org_id=? ORDER BY updated_at DESC,id DESC LIMIT 5", (g.org,)
        )]
        unfinished = connection.execute(
            "SELECT id FROM products WHERE org_id=? AND status IN ('draft','review') ORDER BY updated_at DESC,id LIMIT 1",
            (g.org,)).fetchone()
        active_import = connection.execute(
            "SELECT id FROM catalogue_import_runs WHERE org_id=? AND status IN ('queued','parsing','review','applying')"
            " ORDER BY created_at DESC,rowid DESC LIMIT 1", (g.org,)).fetchone()
        return jsonify(totals=totals, active_jobs=jobs_total, usage=usage, recent_usage=recent_usage, recent=recent,
                       unfinished=dict(unfinished) if unfinished else None,
                       active_import=dict(active_import) if active_import else None)

    @api.get("/api/products")
    def list_products():
        query = string(request.args.get("q", ""), 120, "Search")
        status = request.args.get("status", "")
        category = request.args.get("category", "")
        page_text = request.args.get("page", "1")
        if not re.fullmatch(r"[0-9]{1,6}", page_text) or int(page_text) < 1:
            raise Invalid("Invalid page.")
        page = int(page_text)
        ordering = {"recent": "updated_at DESC,id", "sku": "sku ASC,id"}
        sort = ordering.get(request.args.get("sort", "recent"))
        if sort is None:
            raise Invalid("Invalid sort.")
        where = "org_id=?"
        params = [g.org]
        if status:
            if status not in {"draft", "review", "approved", "archived"}:
                raise Invalid("Invalid product status.")
            where += " AND status=?"
            params.append(status)
        else:
            where += " AND status!='archived'"
        if category:
            if category not in g.categories:
                raise Invalid("Invalid category.")
            where += " AND category=?"
            params.append(category)
        if query:
            where += " AND (instr(lower(sku),lower(?))>0 OR instr(lower(coalesce(json_extract(attrs,'$.name.value'),'')),lower(?))>0)"
            params.extend([query, query])
        total = db().execute(f"SELECT count(*) FROM products WHERE {where}", params).fetchone()[0]
        rows = db().execute(f"SELECT * FROM products WHERE {where} ORDER BY {sort} LIMIT 25 OFFSET ?",
                            (*params, (page - 1) * 25))
        return jsonify(products=[product_json(row) for row in rows], page=page, total=total, page_size=25)

    @api.get("/api/catalogue/find")
    def catalogue_find():
        sku = sku_value(request.args.get("sku"))
        row = db().execute("SELECT * FROM products WHERE org_id=? AND sku=? AND status!='archived'", (g.org, sku)).fetchone()
        if not row:
            return jsonify(error="This SKU was not found in the current workspace."), 404
        return jsonify(product=product_json(row, detail=True))

    @api.post("/api/products")
    def add_product():
        data = body()
        sku = sku_value(data.get("sku"))
        notes = string(data.get("notes", ""), 4000, "Notes")
        try:
            with write(db()):
                product_id = insert_product(db(), g.org, sku, "other", {}, g.member["user_id"], notes)
        except sqlite3.IntegrityError:
            return jsonify(error="This SKU is already in your catalogue."), 409
        return jsonify(product=product_json(scoped_product(product_id), detail=True)), 201

    @api.post("/api/products/photo-draft")
    def create_photo_draft():
        files = request.files.getlist("files")
        if not 1 <= len(files) <= 5:
            raise Invalid("Upload one to five product photos.")
        notes = string(request.form.get("notes", ""), 4000, "Seller notes")
        key = request.form.get("request_id", "")
        if not re.fullmatch(r"[a-f0-9]{32}", key):
            raise Invalid("Start a new photo analysis request.")
        maximum = min(app.config["FILE_LIMIT"], 5 * 1024 * 1024)
        photos = {}
        for file in files:
            photo = prepare_image(file, maximum)
            photos.setdefault(photo[0], photo)
        fingerprint = hashlib.sha256(json.dumps([notes, list(photos)]).encode()).hexdigest()
        with write(db()):
            prior = db().execute(
                "SELECT r.fingerprint,r.job_id,j.product_id FROM photo_draft_requests r"
                " JOIN jobs j ON r.org_id=j.org_id AND r.job_id=j.id WHERE r.org_id=? AND r.request_id=?",
                (g.org, key),
            ).fetchone()
            if prior:
                if prior["fingerprint"] != fingerprint:
                    return jsonify(error="Start a new photo analysis when the selection or notes change."), 409
                product_id, job_id = prior["product_id"], prior["job_id"]
            else:
                connection = db()
                sku = "DRAFT-" + uid()[:14].upper()
                while sku_exists(connection, g.org, sku):
                    sku = "DRAFT-" + uid()[:14].upper()
                from .enrichment import apply_defaults
                seed = apply_defaults(
                    "other", {}, g.categories, seller_name=g.member.get("name", ""),
                    workspace_defaults=org_defaults.load(
                        connection, g.org, seller_name=g.member.get("name", ""),
                    ),
                )
                product_id = insert_product(connection, g.org, sku, "other", seed, g.member["user_id"], notes)
                attach(connection, g.org, product_id, photos.values())
                allowance = credits.job_allowance(connection, g.org, app.config["DAILY_LIMIT"])
                job_id = worker.queue(connection, g.org, [product_id], uid, allowance)[0]
                connection.execute("INSERT INTO photo_draft_requests VALUES (?,?,?,?)", (g.org, key, job_id, fingerprint))
        return jsonify(product=product_json(scoped_product(product_id), detail=True), job_id=job_id), 200 if prior else 202

    @api.get("/api/jobs/<job_id>")
    def job_detail(job_id):
        row = db().execute(
            "SELECT j.id,j.status,j.product_id,j.message,coalesce(q.paused,0) AS queue_paused,"
            " coalesce(c.paused,0) AS paused FROM jobs j LEFT JOIN queue_controls q USING(org_id)"
            " LEFT JOIN job_controls c ON c.org_id=j.org_id AND c.job_id=j.id WHERE j.org_id=? AND j.id=?",
            (g.org, job_id),
        ).fetchone()
        if not row:
            return jsonify(error="Analysis job was not found."), 404
        return jsonify(job=dict(row))

    @api.get("/api/products/<product_id>")
    def get_product(product_id):
        return jsonify(product=product_json(scoped_product(product_id), detail=True))

    @api.patch("/api/products/<product_id>")
    def update_product(product_id):
        data = body()
        category = data.get("category")
        status = data.get("status", "draft")
        fields = data.get("fields", {})
        remember = data.get("remember_corrections", False)
        if type(remember) is not bool:
            raise Invalid("Invalid mapping memory preference.")
        if not isinstance(category, str) or category not in g.categories or status not in ("draft", "review", "approved", "archived"):
            raise Invalid("Choose a valid category and status.")
        if not isinstance(fields, dict):
            raise Invalid("Invalid attribute values.")
        specs = definitions(category, g.categories)
        sku = sku_value(data.get("sku"))
        notes = string(data.get("notes", ""), 4000, "Notes")
        version = bounded_int(data.get("version"), 1, 2**31 - 1, "Version")
        if fields.keys() - specs.keys():
            raise Invalid("Unknown fields for this category.")
        try:
            with write(db()):
                row = scoped_product(product_id)
                if row["version"] != version:
                    return jsonify(error="Product changed. Reload it before saving."), 409
                attrs = json.loads(row["attrs"])
                for key, update in fields.items():
                    if not isinstance(update, dict) or type(update.get("verify", False)) is not bool:
                        raise Invalid("Invalid attribute update.")
                    try:
                        value = clean(update.get("value"), specs[key])
                    except Invalid as error:
                        raise Invalid(f"{key.replace('_', ' ').title()}. {error}") from error
                    prior = attrs.get(key)
                    if value is None:
                        if not prior or prior["status"] != "conflict" or update.get("verify"):
                            attrs.pop(key, None)
                    elif prior and value == prior["value"]:
                        if update.get("verify") and prior["status"] != "verified":
                            attrs[key] = prior | {"status": "verified", "updated_at": now()}
                    else:
                        if remember and update.get("verify") and row["category"] == category:
                            mapping_memory.record(db(), g.org, product_id, g.member["user_id"], category, key, prior, value)
                        attrs[key] = attribute(value, specs[key], "seller",
                                               "verified" if update.get("verify") else "needs_review")
                if status in {"draft", "review"}:
                    from .enrichment import apply_defaults
                    attrs = apply_defaults(
                        category, attrs, g.categories, seller_name=g.member.get("name", ""),
                        workspace_defaults=org_defaults.load(
                            db(), g.org, seller_name=g.member.get("name", ""),
                        ),
                    )
                attrs = sync_image_urls(db(), product_id, attrs, category)
                if status == "approved":
                    issues = approval_issues(category, attrs, specs)
                    if issues:
                        raise ApprovalBlocked(issues)
                    # Keep verified + safe workspace/category defaults so 1-click exports stay complete.
                    attrs = attrs_for_approval(attrs, specs)
                    validate_approval(category, attrs, specs)
                db().execute(
                    "UPDATE products SET sku=?,category=?,attrs=?,notes=?,status=?,version=version+1,updated_at=? WHERE org_id=? AND id=?",
                    (sku, category, json.dumps(attrs), notes, status, now(), g.org, product_id),
                )
                snapshot(db(), scoped_product(product_id), g.member["user_id"])
        except sqlite3.IntegrityError:
            return jsonify(error="This SKU is already in your catalogue."), 409
        return get_product(product_id)

    def sync_image_urls(connection, product_id, attrs, category):
        """Fill Image URLs from uploaded photos as public HTTPS JPEG links (marketplace-ready)."""
        specs = definitions(category if category in g.categories else "other", g.categories)
        if "image_urls" not in specs:
            return attrs
        prior = attrs.get("image_urls")
        # Keep seller-typed custom URLs; refresh anything auto-filled from uploads.
        if (
            prior and prior.get("status") == "verified" and prior.get("source") == "seller"
            and prior.get("value") not in (None, "")
        ):
            return attrs
        digests = [row["digest"] for row in connection.execute(
            "SELECT digest FROM images WHERE org_id=? AND product_id=? ORDER BY position",
            (g.org, product_id),
        )]
        if not digests:
            if prior and prior.get("source") in {"upload", "category_default", "image"}:
                attrs.pop("image_urls", None)
            return attrs
        urls = "\n".join(image_delivery.catalogue_image_urls(product_id, digests))
        if prior and prior.get("value") == urls and prior.get("status") == "verified" and prior.get("source") == "upload":
            return attrs
        attrs["image_urls"] = attribute(
            urls, specs["image_urls"], "upload", "verified", .99,
            "Public HTTPS JPEG preview URLs from uploaded photos (originals kept as JPEG/PNG/WebP).",
        )
        return attrs

    def purge_product(connection, product_id):
        row = product(connection, g.org, product_id)
        if not row:
            raise Invalid("Product was not found.")
        if row["status"] == "approved":
            raise Invalid("Archive the approved product before deleting it.")
        digests = [entry["digest"] for entry in connection.execute(
            "SELECT digest FROM images WHERE org_id=? AND product_id=?", (g.org, product_id),
        )]
        job_ids = [entry["id"] for entry in connection.execute(
            "SELECT id FROM jobs WHERE org_id=? AND product_id=?", (g.org, product_id),
        )]
        for job_id in job_ids:
            connection.execute("DELETE FROM ai_usage WHERE org_id=? AND job_id=?", (g.org, job_id))
            connection.execute("DELETE FROM job_controls WHERE org_id=? AND job_id=?", (g.org, job_id))
            connection.execute("DELETE FROM active_analyses WHERE org_id=? AND job_id=?", (g.org, job_id))
            connection.execute("DELETE FROM job_notifications WHERE org_id=? AND job_id=?", (g.org, job_id))
            connection.execute("DELETE FROM notification_receipts WHERE org_id=? AND job_id=?", (g.org, job_id))
            connection.execute("DELETE FROM photo_draft_requests WHERE org_id=? AND job_id=?", (g.org, job_id))
        for table in (
            "public_image_links", "product_variants", "product_documents", "listing_content",
            "content_ai_usage", "marketplace_submissions", "flipkart_updates", "amazon_stock_updates",
            "order_stock_changes", "order_stock_lines", "order_stock_outbox", "mapping_corrections",
            "revisions", "images", "jobs",
        ):
            connection.execute(f"DELETE FROM {table} WHERE org_id=? AND product_id=?", (g.org, product_id))
        connection.execute("DELETE FROM products WHERE org_id=? AND id=?", (g.org, product_id))
        for digest in digests:
            if not connection.execute(
                "SELECT 1 FROM images WHERE org_id=? AND digest=? LIMIT 1", (g.org, digest),
            ).fetchone():
                connection.execute("DELETE FROM blobs WHERE org_id=? AND digest=?", (g.org, digest))

    @api.delete("/api/products/<product_id>")
    def delete_product(product_id):
        with write(db()):
            purge_product(db(), product_id)
        return jsonify(ok=True)

    @api.post("/api/products/bulk-delete")
    def bulk_delete_products():
        ids = body().get("product_ids")
        if not isinstance(ids, list) or not 1 <= len(ids) <= 50 or not all(
            isinstance(item, str) and re.fullmatch(r"[a-f0-9]{32}", item) for item in ids
        ):
            raise Invalid("Select one to 50 products to delete.")
        deleted = []
        skipped = []
        with write(db()):
            for product_id in dict.fromkeys(ids):
                row = product(db(), g.org, product_id)
                if not row:
                    skipped.append({"id": product_id, "reason": "Not found"})
                    continue
                if row["status"] == "approved":
                    skipped.append({"id": product_id, "sku": row["sku"], "reason": "Archive approved products first"})
                    continue
                try:
                    purge_product(db(), product_id)
                    deleted.append(product_id)
                except Invalid as error:
                    skipped.append({"id": product_id, "sku": row["sku"], "reason": str(error)})
        return jsonify(deleted=deleted, skipped=skipped)

    PARTY_KINDS = frozenset({"importer", "manufacturer", "packer", "brand"})

    def party_kind(value):
        kind = string(value or "", 32, "Directory kind").casefold()
        if kind not in PARTY_KINDS:
            raise Invalid("Choose importer, manufacturer, packer or brand.")
        return kind

    def party_payload(row):
        return {
            "id": row["id"], "kind": row["kind"], "name": row["name"],
            "address": row["address"], "pincode": row["pincode"],
            "updated_at": row["updated_at"],
        }

    def list_parties_for(kind=None):
        if kind:
            rows = db().execute(
                "SELECT id,kind,name,address,pincode,updated_at FROM parties"
                " WHERE org_id=? AND kind=? ORDER BY name COLLATE NOCASE,rowid",
                (g.org, kind),
            )
        else:
            rows = db().execute(
                "SELECT id,kind,name,address,pincode,updated_at FROM parties"
                " WHERE org_id=? ORDER BY kind, name COLLATE NOCASE,rowid",
                (g.org,),
            )
        return [party_payload(row) for row in rows]

    def create_party_row(kind, name, address="", pincode=""):
        name = string(name, 200, f"{kind.title()} name")
        if not name:
            raise Invalid(f"Enter a {kind} name.")
        address = string(address or "", 800, "Address")
        pincode = string(pincode or "", 20, "Pincode")
        party_id = uid()
        stamp = now()
        with write(db()):
            existing = db().execute(
                "SELECT id FROM parties WHERE org_id=? AND kind=? AND name=? COLLATE NOCASE"
                " AND address=? AND pincode=? LIMIT 1",
                (g.org, kind, name, address, pincode),
            ).fetchone()
            if existing:
                db().execute(
                    "UPDATE parties SET updated_at=? WHERE org_id=? AND id=?",
                    (stamp, g.org, existing["id"]),
                )
                row = db().execute(
                    "SELECT id,kind,name,address,pincode,updated_at FROM parties WHERE org_id=? AND id=?",
                    (g.org, existing["id"]),
                ).fetchone()
                return party_payload(row), False
            db().execute(
                "INSERT INTO parties VALUES (?,?,?,?,?,?,?,?)",
                (g.org, party_id, kind, name, address, pincode, stamp, stamp),
            )
        return {
            "id": party_id, "kind": kind, "name": name, "address": address, "pincode": pincode,
            "updated_at": stamp,
        }, True

    @api.get("/api/parties")
    def list_parties():
        kind = request.args.get("kind")
        chosen = party_kind(kind) if kind not in (None, "") else None
        return jsonify(parties=list_parties_for(chosen))

    @api.post("/api/parties")
    def create_party():
        data = body()
        kind = party_kind(data.get("kind"))
        party, created = create_party_row(kind, data.get("name"), data.get("address", ""), data.get("pincode", ""))
        return jsonify(party=party), 201 if created else 200

    @api.delete("/api/parties/<party_id>")
    def delete_party(party_id):
        chosen = string(party_id, 64, "Saved entry")
        with write(db()):
            if not db().execute("DELETE FROM parties WHERE org_id=? AND id=?", (g.org, chosen)).rowcount:
                raise Invalid("Saved entry was not found.")
        return jsonify(ok=True)

    @api.get("/api/importers")
    def list_importers():
        return jsonify(importers=list_parties_for("importer"))

    @api.post("/api/importers")
    def create_importer():
        data = body()
        party, created = create_party_row("importer", data.get("name"), data.get("address", ""), data.get("pincode", ""))
        return jsonify(importer=party, party=party), 201 if created else 200

    @api.delete("/api/importers/<importer_id>")
    def delete_importer(importer_id):
        return delete_party(importer_id)

    @api.get("/api/products/<product_id>/history")
    def history(product_id):
        scoped_product(product_id)
        rows = db().execute(
            "SELECT version,snapshot,updated_at FROM revisions WHERE org_id=? AND product_id=? ORDER BY version DESC LIMIT 30",
            (g.org, product_id),
        )
        result = []
        for row in rows:
            saved = json.loads(row["snapshot"])
            saved.pop("org_id")
            saved["attrs"] = json.loads(saved["attrs"])
            result.append(saved)
        return jsonify(versions=result)

    @api.post("/api/products/<product_id>/images")
    def upload_images(product_id):
        scoped_product(product_id)
        files = request.files.getlist("files")
        if not 1 <= len(files) <= MAX_PRODUCT_IMAGES:
            raise Invalid("Choose one to five product images.")
        images = [prepare_image(file, app.config["FILE_LIMIT"]) for file in files]
        return attach_prepared_images(product_id, images, refresh_ai=True)

    def cancel_active_analysis(product_id):
        rows = db().execute(
            "SELECT id FROM jobs WHERE org_id=? AND product_id=? AND status IN ('queued','running')",
            (g.org, product_id),
        ).fetchall()
        message = "Cancelled because product images changed."
        for job in rows:
            db().execute(
                "UPDATE jobs SET status='cancelled',message=?,updated_at=? WHERE org_id=? AND id=?",
                (message, now(), g.org, job["id"]),
            )
            processing.notify(db(), g.org, job["id"], "cancelled", message)
            credits.refund(db(), g.org, job["id"])

    def refresh_fields_for_images(product_id, *, analyse=True):
        """Clear stale AI fields after image changes and re-queue analysis for the current photos."""
        from .enrichment import strip_image_suggestions
        row = scoped_product(product_id)
        attrs = strip_image_suggestions(json.loads(row["attrs"]))
        category = row["category"] if row["category"] in g.categories else "other"
        attrs = sync_image_urls(db(), product_id, attrs, category)
        status = "draft" if row["status"] == "draft" else "review"
        if row["status"] == "archived":
            status = "archived"
        cancel_active_analysis(product_id)
        sku = row["sku"]
        if is_media_filename_sku(sku):
            sku = next_catalogue_sku(lambda value: sku_exists(db(), g.org, value))
        db().execute(
            "UPDATE products SET sku=?,attrs=?,status=?,version=version+1,updated_at=? WHERE org_id=? AND id=?",
            (sku, json.dumps(attrs), status, now(), g.org, product_id),
        )
        snapshot(db(), scoped_product(product_id), g.member["user_id"])
        job_id = None
        has_images = db().execute(
            "SELECT 1 FROM images WHERE org_id=? AND product_id=? LIMIT 1", (g.org, product_id),
        ).fetchone()
        if analyse and has_images and status != "archived":
            try:
                queued = worker.queue(db(), g.org, [product_id], uid, app.config["DAILY_LIMIT"])
                job_id = queued[0] if queued else None
            except Invalid:
                job_id = None
        return job_id

    def attach_prepared_images(product_id, images, *, refresh_ai=False):
        job_id = None
        with write(db()):
            row = scoped_product(product_id)
            if row["status"] == "archived":
                raise Invalid("Restore the product before attaching images.")
            existing = {image["digest"] for image in db().execute(
                "SELECT digest FROM images WHERE org_id=? AND product_id=?", (g.org, product_id),
            )}
            fresh = {image[0]: image for image in images if image[0] not in existing}
            if len(existing) + len(fresh) > MAX_PRODUCT_IMAGES:
                raise Invalid("A product can contain up to five images.")
            if fresh:
                attach(db(), g.org, product_id, fresh.values(), len(existing))
                status = "review" if row["status"] == "approved" else row["status"]
                attrs = sync_image_urls(db(), product_id, json.loads(row["attrs"]), row["category"])
                db().execute(
                    "UPDATE products SET attrs=?,version=version+1,updated_at=?,status=? WHERE org_id=? AND id=?",
                    (json.dumps(attrs), now(), status, g.org, product_id),
                )
                snapshot(db(), scoped_product(product_id), g.member["user_id"])
                if refresh_ai:
                    job_id = refresh_fields_for_images(product_id, analyse=True)
        payload = get_product(product_id)
        if refresh_ai and job_id:
            data = payload.get_json()
            data["job_id"] = job_id
            data["analysis"] = "queued"
            return jsonify(data)
        if refresh_ai:
            data = payload.get_json()
            data["analysis"] = "skipped" if job_id is None else "queued"
            data["job_id"] = job_id
            return jsonify(data)
        return payload

    @api.delete("/api/products/<product_id>/images/<image_digest>")
    def remove_image(product_id, image_digest):
        chosen = string(image_digest, 64, "Image")
        job_id = None
        with write(db()):
            row = scoped_product(product_id)
            if row["status"] == "archived":
                raise Invalid("Restore the product before editing its images.")
            removed = db().execute(
                "DELETE FROM images WHERE org_id=? AND product_id=? AND digest=?",
                (g.org, product_id, chosen),
            ).rowcount
            if not removed:
                raise Invalid("Choose an attached product image.")
            remaining = [entry["digest"] for entry in db().execute(
                "SELECT digest FROM images WHERE org_id=? AND product_id=? ORDER BY position",
                (g.org, product_id),
            )]
            for position, value in enumerate(remaining):
                db().execute(
                    "UPDATE images SET position=? WHERE org_id=? AND product_id=? AND digest=?",
                    (position, g.org, product_id, value),
                )
            orphan = db().execute(
                "SELECT 1 FROM images WHERE org_id=? AND digest=? LIMIT 1", (g.org, chosen),
            ).fetchone()
            if not orphan:
                db().execute("DELETE FROM blobs WHERE org_id=? AND digest=?", (g.org, chosen))
            status = "review" if row["status"] == "approved" else row["status"]
            db().execute(
                "UPDATE products SET version=version+1,updated_at=?,status=? WHERE org_id=? AND id=?",
                (now(), status, g.org, product_id),
            )
            snapshot(db(), scoped_product(product_id), g.member["user_id"])
            job_id = refresh_fields_for_images(product_id, analyse=bool(remaining))
        payload = get_product(product_id).get_json()
        payload["job_id"] = job_id
        payload["analysis"] = "queued" if job_id else ("cleared" if not remaining else "skipped")
        return jsonify(payload)

    @api.get("/api/products/<product_id>/images/<image_digest>")
    def get_image(product_id, image_digest):
        from io import BytesIO
        row = db().execute(
            "SELECT preview,original,filename FROM images JOIN blobs USING(org_id,digest)"
            " WHERE org_id=? AND product_id=? AND digest=?", (g.org, product_id, image_digest),
        ).fetchone()
        if not row:
            return "", 404
        if request.args.get("original") == "1":
            return send_file(BytesIO(row["original"]), mimetype="application/octet-stream", as_attachment=True,
                             download_name=row["filename"])
        return send_file(BytesIO(row["preview"]), mimetype="image/jpeg")

    @api.post("/api/bulk-images")
    def bulk_images():
        files = request.files.getlist("files")
        if not 1 <= len(files) <= 20:
            raise Invalid("Choose 1 to 20 images, one per product.")
        seen = set()
        created, skipped = [], []
        items = []
        reserved = set()
        for file in files:
            name = file.filename or ""
            try:
                stem = Path(name).stem
                if is_media_filename_sku(stem):
                    sku = next_catalogue_sku(lambda value: sku_exists(db(), g.org, value) or value in reserved)
                else:
                    sku = sku_value(stem)
                image = prepare_image(file, app.config["FILE_LIMIT"])
                if image[0] in seen:
                    raise Invalid("Duplicate image in this batch.")
                seen.add(image[0])
                reserved.add(sku)
                items.append((sku, image))
            except Invalid as error:
                skipped.append({"file": name, "reason": str(error)})
        with write(db()):
            for sku, image in items:
                if sku_exists(db(), g.org, sku):
                    if is_media_filename_sku(sku):
                        sku = next_catalogue_sku(lambda value: sku_exists(db(), g.org, value))
                    else:
                        skipped.append({"file": image[-1], "reason": "SKU already exists"})
                        continue
                identifier = insert_product(db(), g.org, sku, "other", {}, g.member["user_id"])
                attach(db(), g.org, identifier, [image])
                created.append(identifier)
        return jsonify(created=created, skipped=skipped)

    @api.post("/api/import/preview")
    def preview():
        file, filename = catalogue_file()
        return jsonify(spreadsheets.sample(file, filename, request.form.get("sheet")))

    @api.post("/api/import")
    def import_products():
        file, filename = catalogue_file()
        header = form_int("header", 1)
        first = form_int("first", header + 1)
        rows, skipped = spreadsheets.records(file, filename, request.form.get("sheet"), header, first,
                                              g.categories, sku_column=form_int("sku_column"))
        created = []
        with write(db()):
            for number, sku, category, attrs in rows:
                if sku_exists(db(), g.org, sku):
                    skipped.append({"row": number, "reason": "SKU already exists"})
                    continue
                created.append(insert_product(db(), g.org, sku, category, attrs, g.member["user_id"], status="review"))
        return jsonify(created=created, skipped=skipped)

    catalogue_imports.put_routes(api, body, form_int, catalogue_file)

    @api.get("/api/export")
    def export():
        rows = db().execute("SELECT * FROM products WHERE org_id=? AND status!='archived' ORDER BY sku LIMIT 10001", (g.org,)).fetchall()
        if len(rows) > 10000:
            raise Invalid("Master catalogue export supports up to 10,000 products per workbook.")
        workbook = spreadsheets.export_workbook([product_json(row) for row in rows], g.categories)
        return send_file(workbook, mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                         as_attachment=True, download_name="vidyora-master-catalogue.xlsx")

    @api.post("/api/jobs")
    def enqueue():
        ids = body().get("product_ids")
        if not isinstance(ids, list) or not 1 <= len(ids) <= 50 or not all(
            isinstance(item, str) and re.fullmatch(r"[a-f0-9]{32}", item) for item in ids
        ):
            raise Invalid("Select one to 50 products.")
        with write(db()):
            for product_id in dict.fromkeys(ids):
                row = product(db(), g.org, product_id)
                if row and is_media_filename_sku(row["sku"]) and row["status"] in {"draft", "review"}:
                    clean_sku = next_catalogue_sku(lambda value: sku_exists(db(), g.org, value))
                    db().execute(
                        "UPDATE products SET sku=?,version=version+1,updated_at=? WHERE org_id=? AND id=?",
                        (clean_sku, now(), g.org, product_id),
                    )
            jobs = worker.queue(db(), g.org, ids, uid, credits.job_allowance(db(), g.org, app.config["DAILY_LIMIT"]))
        if not jobs:
            raise Invalid("Select draft or review products with images, source documents or seller notes.")
        return jsonify(jobs=jobs, selected=len(set(ids))), 202

    @api.get("/api/mapping-memory")
    def memory_rules():
        return jsonify(rules=mapping_memory.list_rules(db(), g.org))

    @api.post("/api/mapping-memory")
    def control_memory():
        data = body()
        category, field_name, key = data.get("category"), data.get("field"), data.get("observed_key")
        enabled = data.get("enabled")
        if not all(isinstance(value, str) for value in (category, field_name, key)) or type(enabled) is not bool:
            raise Invalid("Select a mapping rule.")
        if not db().execute("SELECT 1 FROM mapping_corrections WHERE org_id=? AND category=? AND field=? AND observed_key=?",
                            (g.org, category, field_name, key)).fetchone():
            return jsonify(error="Mapping rule was not found."), 404
        if enabled:
            db().execute("DELETE FROM disabled_mapping_rules WHERE org_id=? AND category=? AND field=? AND observed_key=?",
                         (g.org, category, field_name, key))
        else:
            db().execute("INSERT OR IGNORE INTO disabled_mapping_rules VALUES (?,?,?,?)", (g.org, category, field_name, key))
        return jsonify(ok=True)

    @api.get("/api/jobs")
    def jobs():
        results = [dict(row) for row in db().execute(
            "SELECT jobs.id,jobs.product_id,jobs.status,jobs.message,jobs.created_at,jobs.updated_at,products.sku,"
            " coalesce(job_controls.paused,0) AS paused,coalesce(job_controls.cancel_requested,0) AS cancelling"
            " FROM jobs JOIN products ON jobs.org_id=products.org_id AND jobs.product_id=products.id"
            " LEFT JOIN job_controls ON jobs.org_id=job_controls.org_id AND jobs.id=job_controls.job_id"
            " WHERE jobs.org_id=? ORDER BY jobs.created_at DESC,jobs.rowid DESC LIMIT 100", (g.org,)
        )]
        state = db().execute("SELECT paused FROM queue_controls WHERE org_id=?", (g.org,)).fetchone()
        return jsonify(jobs=results, queue_paused=bool(state and state["paused"]))

    @api.post("/api/jobs/<job_id>/cancel")
    def cancel(job_id):
        with write(db()):
            row = db().execute("SELECT status FROM jobs WHERE org_id=? AND id=?", (g.org, job_id)).fetchone()
            if not row or row["status"] not in {"queued", "running"}:
                return jsonify(error="Only queued or active jobs can be cancelled."), 409
            if row["status"] == "running":
                db().execute(
                    "INSERT INTO job_controls (org_id,job_id,cancel_requested) VALUES (?,?,1)"
                    " ON CONFLICT(org_id,job_id) DO UPDATE SET cancel_requested=1", (g.org, job_id)
                )
                return jsonify(ok=True, pending=True), 202
            message = "Cancelled before processing."
            db().execute("UPDATE jobs SET status='cancelled',message=?,updated_at=? WHERE org_id=? AND id=?",
                         (message, now(), g.org, job_id))
            processing.notify(db(), g.org, job_id, "cancelled", message)
            credits.refund(db(), g.org, job_id)
        return jsonify(ok=True, pending=False)

    image_delivery.put_routes(api, body, scoped_product, attach_prepared_images)
    flipkart.put_routes(api, body, scoped_product)
    amazon.put_routes(api, body, scoped_product)
    seller_portals.put_routes(api, body, string, form_int, catalogue_file)
    processing.put_routes(api, body)
    @api.get("/api/admin/release-checks")
    def current_release_checks():
        if not db().execute("SELECT 1 FROM platform_admins WHERE user_id=?", (g.member["user_id"],)).fetchone():
            return jsonify(error="Platform administrator access is required."), 403
        return jsonify(checks=release.status(org=g.org, connection=db()))

    marketplace_api.put_routes(api, body, string, form_int, catalogue_file)
    catalogue_tools.put_routes(api, body, string, sku_value, scoped_product, catalogue_file)
    workspaces.put_routes(api, app, body, string)
    insights.put_routes(api, body, string, catalogue_file)
    order_stock.put_routes(api, body, catalogue_file)
    bulk_sources.put_routes(api, sku_value)
    taxonomy_admin.put_routes(api, body)
    test_billing.put_routes(api, body, string)
    live_billing.put_routes(api, body, string)
    app.register_blueprint(api)
    maintenance.add_cli(app)

    @app.cli.command("create-owner")
    @click.option("--email", required=True)
    @click.option("--workspace", required=True)
    @click.password_option()
    def create_owner_command(email, workspace, password):
        if not re.fullmatch(r"[^\s@]+@[^\s@]+", email) or len(email) > 254 or not 12 <= len(password) <= 160:
            raise click.ClickException("Use a valid email and a password between 12 and 160 characters.")
        if not workspace.strip() or len(workspace) > 120:
            raise click.ClickException("Enter a workspace name up to 120 characters.")
        try:
            create_owner(db(), email.lower(), password, workspace.strip())
        except sqlite3.IntegrityError:
            raise click.ClickException("Email is already registered.") from None
        click.echo("Workspace owner created.")

    @app.cli.command("workspace-id")
    @click.option("--email", required=True)
    @click.option("--workspace", required=True)
    def workspace_id(email, workspace):
        rows = db().execute(
            "SELECT o.id FROM organizations o JOIN members m ON o.id=m.org_id JOIN users u ON m.user_id=u.id"
            " WHERE u.email=? AND o.name=? AND m.role='owner'", (email.strip().lower(), workspace.strip())
        ).fetchall()
        if len(rows) != 1:
            raise click.ClickException("Choose the unique workspace name and its owner email.")
        click.echo(rows[0]["id"])

    @app.cli.command("worker")
    @click.option("--once", is_flag=True)
    def run_worker(once):
        worker.run(once)

    return app
