import json
import os
import re
import secrets
import smtplib
import ssl
import time
from email.message import EmailMessage

import click
from flask import abort, current_app, g, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

from .catalogue import Invalid, now
from .db import db, digest, limit, uid, write

EMAIL = re.compile(r"[^\s@]+@[^\s@]+")
LINK_SECONDS = {"invite": 3 * 24 * 3600, "register": 3600, "reset": 3600}


def mail_settings():
    host = os.getenv("SELLER_AI_SMTP_HOST")
    sender = os.getenv("SELLER_AI_SMTP_FROM")
    base = os.getenv("SELLER_AI_PUBLIC_URL", "").rstrip("/")
    if not host or not sender or not base:
        return None
    if not base.startswith(("https://", "http://127.0.0.1:", "http://localhost:")):
        raise RuntimeError("SELLER_AI_PUBLIC_URL must point to the trusted Vidyora AI URL.")
    return host, sender, base


def send_link(email, token, kind, settings):
    host, sender, base = settings
    subject = {"register": "Verify your Vidyora AI workspace", "reset": "Reset your Vidyora AI password",
               "invite": "Join a Vidyora AI workspace"}[kind]
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = sender, email, subject
    message.set_content(subject + "\n\n" + base + "/#account/" + token + "\n\nThis link expires automatically.")
    timeout = 10
    context = ssl.create_default_context()
    with smtplib.SMTP_SSL(host, int(os.getenv("SELLER_AI_SMTP_PORT", "465")), timeout=timeout, context=context) as client:
        user = os.getenv("SELLER_AI_SMTP_USER")
        if user:
            client.login(user, os.environ["SELLER_AI_SMTP_PASSWORD"])
        client.send_message(message)


def audit(connection, org, actor, action, summary):
    connection.execute("INSERT INTO workspace_audit VALUES (?,?,?,?,?,?)", (uid(), org, actor, action, summary, now()))


def plan(connection, org):
    active = connection.execute(
        "SELECT plans.*,CASE WHEN live_plan_access.paid_through<=? THEN 'paused' ELSE organization_plans.status END AS status"
        " FROM organization_plans JOIN plans ON organization_plans.plan_id=plans.id"
        " LEFT JOIN live_plan_access ON live_plan_access.org_id=organization_plans.org_id AND live_plan_access.plan_id=plans.id"
        " WHERE organization_plans.org_id=?", (int(time.time()), org)
    ).fetchone()
    return dict(active) if active else dict(connection.execute("SELECT *, 'active' AS status FROM plans WHERE id='local'").fetchone())


def balance(connection, org):
    return connection.execute("SELECT sum(delta) FROM credit_entries WHERE org_id=?", (org,)).fetchone()[0]


def put_routes(api, app, body, string):
    def email_value(value):
        email = string(value, 254, "Email").lower()
        if not EMAIL.fullmatch(email):
            raise Invalid("Enter a valid email address.")
        return email

    def password_value(value):
        if not isinstance(value, str) or not 12 <= len(value) <= 160:
            raise Invalid("Choose a password between 12 and 160 characters.")
        return value

    def require_owner():
        if g.member["role"] != "owner":
            abort(403, description="A workspace owner is required.")

    def require_admin():
        if not db().execute("SELECT 1 FROM platform_admins WHERE user_id=?", (g.member["user_id"],)).fetchone():
            abort(403, description="A platform administrator is required.")

    def create_link(kind, email, org, payload):
        token = secrets.token_urlsafe(32)
        expiry = int(time.time()) + LINK_SECONDS[kind]
        with write(db()):
            db().execute("DELETE FROM account_links WHERE kind=? AND email=? AND org_id IS ? AND consumed_at IS NULL",
                         (kind, email, org))
            db().execute("INSERT INTO account_links VALUES (?,?,?,?,?,?,NULL)",
                         (digest(token), kind, email, org, json.dumps(payload), expiry))
        return token

    def find_link(token):
        if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
            raise Invalid("This account link is invalid or expired.")
        link = db().execute(
            "SELECT * FROM account_links WHERE digest=? AND expires>? AND consumed_at IS NULL",
            (digest(token), int(time.time())),
        ).fetchone()
        if not link:
            raise Invalid("This account link is invalid or expired.")
        return link

    @api.get("/api/account/capabilities")
    def account_capabilities():
        return jsonify(email_links=mail_settings() is not None,
                       workspace_login=os.getenv("SELLER_AI_STANDALONE_SIGN_IN") == "1")

    @api.post("/api/account/request")
    def account_request():
        data = body()
        kind = data.get("kind")
        if kind not in ("register", "reset"):
            raise Invalid("Choose registration or password reset.")
        settings = mail_settings()
        if not settings:
            return jsonify(error="Email links require a configured Vidyora AI mail service."), 503
        email = email_value(data.get("email"))
        name = string(data.get("workspace", ""), 120, "Workspace name")
        if kind == "register" and not name:
            raise Invalid("Enter a workspace name.")
        if not limit(db(), "account_link_ip", request.remote_addr or "unknown", 15, 3600) or not limit(
            db(), "account_link_email", email, 4, 3600
        ):
            return jsonify(error="Too many account-link requests. Try again later."), 429
        registered = db().execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone()
        if bool(registered) == (kind == "reset"):
            token = create_link(kind, email, None, {"workspace": name})
            try:
                send_link(email, token, kind, settings)
            except (OSError, smtplib.SMTPException, KeyError, ValueError):
                current_app.logger.warning("Vidyora AI email delivery failed for account link kind %s", kind)
        return jsonify(message="If the address is eligible, an email link will arrive shortly.")

    @api.post("/api/account/inspect")
    def inspect_account_link():
        row = find_link(body().get("token"))
        return jsonify(kind=row["kind"], email=row["email"])

    @api.post("/api/account/complete")
    def complete_account_link():
        data = body()
        password = password_value(data.get("password"))
        if not limit(db(), "account_complete_ip", request.remote_addr or "unknown", 25, 3600):
            return jsonify(error="Too many attempts. Try again later."), 429
        preliminary = find_link(data.get("token"))
        user = db().execute("SELECT * FROM users WHERE email=?", (preliminary["email"],)).fetchone()
        if preliminary["kind"] == "invite" and user and not check_password_hash(user["password_hash"], password):
            raise Invalid("Enter the password for the existing account.")
        password_hash = generate_password_hash(password) if not user or preliminary["kind"] == "reset" else None
        with write(db()):
            row = find_link(data.get("token"))
            email = row["email"]
            stored = db().execute("SELECT id,password_hash FROM users WHERE email=?", (email,)).fetchone()
            kind = row["kind"]
            if (bool(user) != bool(stored)) or (user and user["password_hash"] != stored["password_hash"]):
                raise Invalid("Account credentials changed. Try the account link again.")
            if kind == "reset":
                if not stored:
                    raise Invalid("This account link is invalid or expired.")
                db().execute("UPDATE users SET password_hash=? WHERE id=?", (password_hash, stored["id"]))
                db().execute("DELETE FROM sessions WHERE user_id=?", (stored["id"],))
            else:
                if kind == "register" and stored:
                    raise Invalid("This email already has an account.")
                user_id = stored["id"] if stored else uid()
                if not stored:
                    db().execute("INSERT INTO users VALUES (?,?,?)", (user_id, email, password_hash))
                if kind == "register":
                    org = uid()
                    db().execute("INSERT INTO organizations VALUES (?,?)", (org, json.loads(row["payload"])["workspace"]))
                    db().execute("INSERT INTO members VALUES (?,?,'owner')", (org, user_id))
                    audit(db(), org, user_id, "workspace.created", "Email-verified workspace created.")
                else:
                    org = row["org_id"]
                    active = db().execute("SELECT count(*) FROM members WHERE org_id=?", (org,)).fetchone()[0]
                    already = db().execute("SELECT 1 FROM members WHERE org_id=? AND user_id=?", (org, user_id)).fetchone()
                    if not already and active >= plan(db(), org)["team_seats"]:
                        raise Invalid("The workspace has reached its current seat limit.")
                    db().execute("INSERT OR IGNORE INTO members VALUES (?,?,'editor')", (org, user_id))
                    audit(db(), org, user_id, "team.accepted", "An editor accepted a workspace invitation.")
            db().execute("UPDATE account_links SET consumed_at=? WHERE digest=?", (now(), row["digest"]))
        return jsonify(ok=True)

    @api.get("/api/team")
    def team():
        members = [dict(row) for row in db().execute(
            "SELECT users.id,users.email,members.role FROM members JOIN users ON members.user_id=users.id"
            " WHERE org_id=? ORDER BY role DESC,email", (g.org,)
        )]
        pending = []
        if g.member["role"] == "owner":
            pending = [dict(row) for row in db().execute(
                "SELECT email,expires FROM account_links WHERE org_id=? AND kind='invite' AND expires>? AND consumed_at IS NULL ORDER BY email",
                (g.org, int(time.time())),
            )]
        return jsonify(members=members, pending=pending, plan=plan(db(), g.org))

    @api.post("/api/team/invite")
    def invite():
        require_owner()
        email = email_value(body().get("email"))
        if not limit(db(), "team_invite", g.org, 20, 3600):
            return jsonify(error="Too many invitations. Try again later."), 429
        if db().execute("SELECT 1 FROM users JOIN members ON users.id=members.user_id WHERE members.org_id=? AND users.email=?",
                        (g.org, email)).fetchone():
            raise Invalid("This address is already part of the workspace.")
        current = db().execute("SELECT count(*) FROM members WHERE org_id=?", (g.org,)).fetchone()[0]
        if current >= plan(db(), g.org)["team_seats"]:
            raise Invalid("The workspace has reached its current seat limit.")
        token = create_link("invite", email, g.org, {})
        audit(db(), g.org, g.member["user_id"], "team.invited", "Editor invitation created.")
        return jsonify(path=(app.config["PREFIX"] or "") + "/#account/" + token), 201

    @api.post("/api/team/<user_id>/remove")
    def remove_member(user_id):
        require_owner()
        with write(db()):
            if not db().execute("DELETE FROM members WHERE org_id=? AND user_id=? AND role='editor'", (g.org, user_id)).rowcount:
                abort(404, description="Editor was not found.")
            audit(db(), g.org, g.member["user_id"], "team.removed", "Editor workspace access revoked.")
        return jsonify(ok=True)

    @api.get("/api/workspaces")
    def switches():
        rows = [dict(row) for row in db().execute(
            "SELECT organizations.id,organizations.name,members.role FROM members"
            " JOIN organizations ON members.org_id=organizations.id WHERE user_id=? ORDER BY name",
            (g.member["user_id"],),
        )]
        return jsonify(current=g.org, workspaces=rows)

    @api.post("/api/workspaces/switch")
    def switch():
        org = string(body().get("id"), 40, "Workspace")
        with write(db()):
            if not db().execute("SELECT 1 FROM members WHERE org_id=? AND user_id=?", (org, g.member["user_id"])).fetchone():
                abort(404, description="Workspace was not found.")
            db().execute("UPDATE sessions SET org_id=? WHERE token_hash=? AND user_id=?",
                         (org, g.session_hash, g.member["user_id"]))
        return jsonify(ok=True)

    @api.post("/api/account/delete")
    def delete_account():
        data = body()
        if data.get("confirmation") != "DELETE MY ACCOUNT":
            raise Invalid("Enter DELETE MY ACCOUNT to confirm.")
        password = password_value(data.get("password"))
        user_id = g.member["user_id"]
        user = db().execute("SELECT email,password_hash FROM users WHERE id=?", (user_id,)).fetchone()
        if not user or not check_password_hash(user["password_hash"], password):
            abort(403, description="The account password is incorrect.")
        with write(db()):
            if db().execute("SELECT 1 FROM platform_admins WHERE user_id=?", (user_id,)).fetchone():
                raise Invalid("Remove the platform role before deleting this account.")
            if db().execute("SELECT 1 FROM members WHERE user_id=? AND role='owner'", (user_id,)).fetchone():
                raise Invalid("Transfer or close any owned workspaces before deleting your account.")
            db().execute("DELETE FROM account_links WHERE email=?", (user["email"],))
            db().execute("DELETE FROM members WHERE user_id=?", (user_id,))
            db().execute("DELETE FROM users WHERE id=?", (user_id,))
        return jsonify(ok=True)

    @api.post("/api/team/transfer")
    def transfer_workspace():
        require_owner()
        data = body()
        recipient = string(data.get("user_id"), 40, "Editor")
        password = password_value(data.get("password"))
        owner_id = g.member["user_id"]
        current = db().execute("SELECT password_hash FROM users WHERE id=?", (owner_id,)).fetchone()
        if not check_password_hash(current["password_hash"], password):
            abort(403, description="The account password is incorrect.")
        with write(db()):
            if not db().execute("SELECT 1 FROM members WHERE org_id=? AND user_id=? AND role='owner'",
                                (g.org, owner_id)).fetchone() or not db().execute(
                "UPDATE members SET role='owner' WHERE org_id=? AND user_id=? AND role='editor'", (g.org, recipient)
            ).rowcount:
                raise Invalid("Choose a current editor in this workspace.")
            db().execute("UPDATE members SET role='editor' WHERE org_id=? AND user_id=?", (g.org, owner_id))
            audit(db(), g.org, owner_id, "workspace.transferred", "Workspace ownership transferred to an editor.")
        return jsonify(ok=True)

    @api.post("/api/workspaces/close")
    def close_workspace():
        require_owner()
        data = body()
        if data.get("confirmation") != g.member["name"]:
            raise Invalid("Enter the exact workspace name to confirm permanent deletion.")
        password = password_value(data.get("password"))
        user = db().execute("SELECT password_hash FROM users WHERE id=?", (g.member["user_id"],)).fetchone()
        if not check_password_hash(user["password_hash"], password):
            abort(403, description="The account password is incorrect.")
        org = g.org
        with write(db()):
            if not db().execute("SELECT 1 FROM members WHERE org_id=? AND user_id=? AND role='owner'",
                                (org, g.member["user_id"])).fetchone():
                abort(403, description="Only the current workspace owner can close it.")
            memberships = db().execute("SELECT count(*) FROM members WHERE user_id=?", (g.member["user_id"],)).fetchone()[0]
            if memberships == 1 and data.get("close_account") is not True:
                raise Invalid("Choose account deletion when closing your last workspace.")
            if db().execute("SELECT 1 FROM jobs WHERE org_id=? AND status='running'", (org,)).fetchone():
                raise Invalid("Wait for active analysis jobs before closing the workspace.")
            if db().execute(
                "SELECT 1 FROM marketplace_submissions WHERE org_id=? AND status='sending'"
                " UNION ALL SELECT 1 FROM amazon_stock_updates WHERE org_id=? AND state='sending'"
                " UNION ALL SELECT 1 FROM flipkart_updates WHERE org_id=? AND status='sending'"
                " UNION ALL SELECT 1 FROM order_stock_outbox WHERE org_id=? AND status='sending' LIMIT 1", (org, org, org, org)
            ).fetchone():
                raise Invalid("Wait for active marketplace requests before closing the workspace.")
            if db().execute(
                "SELECT 1 FROM test_subscriptions WHERE org_id=? AND status IN"
                " ('requesting','created','authenticated','active','pending','halted','paused','unknown')", (org,),
            ).fetchone():
                raise Invalid("Resolve outstanding sandbox subscriptions before closing the workspace.")
            if db().execute(
                "SELECT 1 FROM live_subscriptions WHERE org_id=? AND status IN"
                " ('requesting','created','authenticated','active','pending','halted','paused','unknown')", (org,),
            ).fetchone():
                raise Invalid("Resolve or complete live subscriptions before closing this workspace.")
            db().execute("DELETE FROM razorpay_test_events WHERE provider_id IN (SELECT provider_id FROM test_subscriptions WHERE org_id=?)", (org,))
            for ledger in ("razorpay_live_events", "razorpay_live_payments"):
                db().execute(f"DELETE FROM {ledger} WHERE provider_id IN (SELECT provider_id FROM live_subscriptions WHERE org_id=?)", (org,))
            for table in (
                "live_plan_access", "live_subscriptions", "test_subscriptions", "support_requests", "workspace_audit", "credit_entries", "organization_plans",
                "account_links", "trend_observations", "trend_imports", "listing_content", "product_variants",
                "product_documents", "listing_exports", "template_mapping_revisions", "marketplace_templates",
                "content_ai_usage", "order_stock_outbox", "amazon_order_inbox", "amazon_order_sync", "order_stock_changes", "order_stock_lines", "amazon_stock_updates", "flipkart_updates",
                "public_image_links", "marketplace_submissions", "amazon_publish_batches", "disabled_mapping_rules",
                "parties", "importers", "queue_controls", "ai_usage", "jobs", "ai_cache", "revisions", "images", "blobs", "products", "members",
            ):
                db().execute(f"DELETE FROM {table} WHERE org_id=?", (org,))
            db().execute("DELETE FROM organizations WHERE id=?", (org,))
            user_id = g.member["user_id"]
            if data.get("close_account") is True:
                if db().execute("SELECT 1 FROM platform_admins WHERE user_id=?", (user_id,)).fetchone() or db().execute(
                    "SELECT 1 FROM members WHERE user_id=?", (user_id,)
                ).fetchone():
                    raise Invalid("Account deletion requires no other workspace memberships and no platform admin role.")
                db().execute("DELETE FROM account_links WHERE email=?", (g.member["email"],))
                db().execute("DELETE FROM users WHERE id=?", (user_id,))
        return jsonify(ok=True)

    @api.get("/api/billing")
    def billing():
        entries = [dict(row) for row in db().execute(
            "SELECT delta,note,created_at FROM credit_entries WHERE org_id=? ORDER BY created_at DESC,rowid DESC LIMIT 40", (g.org,)
        )]
        return jsonify(plan=plan(db(), g.org), remaining=balance(db(), g.org), credits=entries, mode="manual")

    @api.get("/api/data-export")
    def data_export():
        require_owner()
        connection = db()
        result = {}
        # Only public workspace data and metadata are exported; identity credentials stay in the account store.
        for name, columns in {
            "products": "id,sku,category,attrs,notes,status,version,created_at,updated_at",
            "product_variants": "product_id,sku,combination,price,stock,image_digest",
            "marketplace_templates": "id,marketplace,category,label,filename,digest,version",
            "trend_imports": "id,filename,marketplace,source,created_at",
            "trend_observations": "report_id,keyword,category,metric,period,value",
            "order_stock_lines": "marketplace,order_id,line_id,product_id,sku,source_version,reserved,updated_at",
            "order_stock_changes": "product_id,sku,previous_stock,stock,created_at",
            "amazon_order_inbox": "order_id,line_id,sku,source_version,reserved_units,finding",
            "order_stock_outbox": "product_id,sku,marketplace,quantity,status,detail,updated_at",
            "amazon_publish_batches": "id,validations,created_at",
            "live_subscriptions": "id,plan_id,provider_plan,provider_id,amount,status,paid_through,created_at,updated_at",
        }.items():
            result[name] = [dict(row) for row in connection.execute(f"SELECT {columns} FROM {name} WHERE org_id=?", (g.org,))]
        response = jsonify(workspace=g.member["name"], data=result)
        response.headers["Content-Disposition"] = 'attachment; filename="vidyora-workspace-export.json"'
        return response

    @api.get("/api/support")
    def support():
        rows = [dict(row) for row in db().execute(
            "SELECT id,subject,message,state,created_at FROM support_requests WHERE org_id=? ORDER BY created_at DESC LIMIT 40",
            (g.org,),
        )]
        return jsonify(requests=rows)

    @api.post("/api/support")
    def create_support():
        data = body()
        subject = string(data.get("subject"), 120, "Subject")
        message = string(data.get("message"), 4000, "Support message")
        if not subject or not message:
            raise Invalid("Enter a subject and message.")
        if not limit(db(), "support_create", g.org, 12, 3600):
            return jsonify(error="Support request limit reached. Try again later."), 429
        request_id = uid()
        db().execute("INSERT INTO support_requests VALUES (?,?,?,?,?,'open',?)",
                     (g.org, request_id, g.member["user_id"], subject, message, now()))
        return jsonify(id=request_id), 201

    @api.get("/api/admin")
    def admin():
        require_admin()
        orgs = [dict(row) for row in db().execute(
            "SELECT id,name,(SELECT count(*) FROM members WHERE org_id=organizations.id) AS seats,"
            " (SELECT count(*) FROM products WHERE org_id=organizations.id) AS products,"
            " (SELECT count(*) FROM jobs WHERE org_id=organizations.id AND status='failed') AS failed_jobs,"
            " (SELECT count(*) FROM all_ai_usage WHERE org_id=organizations.id) AS ai_attempts,"
            " (SELECT sum(estimated_cost_usd) FROM all_ai_usage WHERE org_id=organizations.id) AS estimated_usd"
            " FROM organizations ORDER BY name LIMIT 100"
        )]
        support_items = [dict(row) for row in db().execute(
            "SELECT org_id,id,subject,message,state,created_at FROM support_requests ORDER BY created_at DESC LIMIT 60"
        )]
        audit_entries = [dict(row) for row in db().execute(
            "SELECT org_id,action,summary,created_at FROM workspace_audit ORDER BY created_at DESC,rowid DESC LIMIT 80"
        )]
        return jsonify(organizations=[row | {"plan": plan(db(), row["id"]), "credits": balance(db(), row["id"])} for row in orgs],
                       plans=[dict(row) for row in db().execute("SELECT * FROM plans ORDER BY id")],
                       support=support_items, audit=audit_entries)

    @api.post("/api/admin/plans")
    def save_plan():
        require_admin()
        data = body()
        key = string(data.get("id"), 40, "Plan identifier")
        name = string(data.get("name"), 80, "Plan name")
        daily, seats, price = data.get("daily_jobs"), data.get("team_seats"), data.get("monthly_paise")
        if not re.fullmatch(r"[a-z0-9_-]+", key) or not name or type(daily) is not int or not 1 <= daily <= 10000 or (
            type(seats) is not int or not 1 <= seats <= 1000
        ) or (price is not None and (type(price) is not int or not 0 <= price <= 100_000_000)):
            raise Invalid("Enter valid plan controls and an optional price in paise.")
        with write(db()):
            db().execute("INSERT INTO plans VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,"
                         "daily_jobs=excluded.daily_jobs,team_seats=excluded.team_seats,monthly_paise=excluded.monthly_paise",
                         (key, name, daily, seats, price))
            audit(db(), g.org, g.member["user_id"], "plan.saved", f"Plan {key} saved.")
        return jsonify(ok=True)

    @api.post("/api/admin/workspaces/<org>")
    def set_plan(org):
        require_admin()
        data = body()
        plan_id = string(data.get("plan"), 40, "Plan")
        state = data.get("status")
        credit = data.get("credit_delta")
        if state not in ("active", "paused") or (credit is not None and (type(credit) is not int or abs(credit) > 100000)):
            raise Invalid("Select a plan status and a valid credit adjustment.")
        with write(db()):
            if not db().execute("SELECT 1 FROM organizations WHERE id=?", (org,)).fetchone() or not db().execute(
                "SELECT 1 FROM plans WHERE id=?", (plan_id,)
            ).fetchone():
                abort(404, description="Workspace or plan was not found.")
            if credit is not None:
                current = balance(db(), org)
                if (current or 0) + credit < 0:
                    raise Invalid("The credit adjustment would make the balance negative.")
                db().execute("INSERT INTO credit_entries VALUES (?,?,?,?,?)",
                             (org, uid(), credit, "Manual plan credit adjustment", now()))
            db().execute("DELETE FROM live_plan_access WHERE org_id=?", (org,))
            db().execute("INSERT INTO organization_plans VALUES (?,?,?,?) ON CONFLICT(org_id) DO UPDATE SET"
                         " plan_id=excluded.plan_id,status=excluded.status,updated_at=excluded.updated_at",
                         (org, plan_id, state, now()))
            audit(db(), org, g.member["user_id"], "plan.assigned", f"Plan {plan_id} set to {state}.")
        return jsonify(ok=True)

    @api.post("/api/admin/support/<org>/<request_id>/resolve")
    def resolve_support(org, request_id):
        require_admin()
        with write(db()):
            if not db().execute("UPDATE support_requests SET state='resolved' WHERE org_id=? AND id=?",
                                (org, request_id)).rowcount:
                abort(404, description="Support request was not found.")
            audit(db(), org, g.member["user_id"], "support.resolved", "Support request resolved.")
        return jsonify(ok=True)

    @app.cli.command("grant-platform-admin")
    @click.option("--email", required=True)
    def grant_platform_admin(email):
        row = db().execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
        if not row:
            raise click.ClickException("Provision an account before granting platform access.")
        db().execute("INSERT OR IGNORE INTO platform_admins VALUES (?,?)", (row["id"], now()))
        click.echo("Platform admin access granted.")
