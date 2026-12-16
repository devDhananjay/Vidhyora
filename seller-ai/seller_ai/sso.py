"""HMAC SSO bridge from the Vidyora storefront Auth.js session."""
import base64
import hashlib
import hmac
import json
import os
import re
import time

from werkzeug.security import generate_password_hash

from .db import uid, write


class SsoError(ValueError):
    pass


def _secret():
    value = os.getenv("SELLER_AI_SSO_SECRET") or os.getenv("VIDYORA_AI_SSO_SECRET") or ""
    if len(value) < 24:
        raise SsoError("SSO is not configured on Vidyora AI.")
    return value.encode()


def _b64url_decode(value):
    padded = value + "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(padded.encode())


def verify_token(token):
    if not isinstance(token, str) or token.count(".") != 1 or len(token) > 2000:
        raise SsoError("Invalid SSO token.")
    payload, signature = token.split(".", 1)
    expected = base64.urlsafe_b64encode(hmac.new(_secret(), payload.encode(), hashlib.sha256).digest()).rstrip(b"=").decode()
    if not hmac.compare_digest(signature, expected):
        raise SsoError("Invalid SSO signature.")
    try:
        data = json.loads(_b64url_decode(payload))
    except (ValueError, json.JSONDecodeError) as error:
        raise SsoError("Invalid SSO payload.") from error
    if not isinstance(data, dict):
        raise SsoError("Invalid SSO payload.")
    email = data.get("email")
    name = data.get("name") or ""
    exp = data.get("exp")
    if not isinstance(email, str) or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(email) > 254:
        raise SsoError("Invalid SSO email.")
    if not isinstance(exp, int) or exp < int(time.time()):
        raise SsoError("SSO token expired. Try again.")
    if not isinstance(name, str) or len(name) > 120 or "\0" in name:
        name = ""
    return email.strip().lower(), name.strip()


def allowed_email(email):
    domains = [item.strip().lower() for item in os.getenv("SELLER_AI_SSO_ALLOWED_DOMAINS", "vidyora.co.in").split(",") if item.strip()]
    host = email.rsplit("@", 1)[-1]
    return host in domains


def resolve_membership(connection, email, name=""):
    user = connection.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    if user:
        membership = connection.execute(
            "SELECT org_id FROM members WHERE user_id=? ORDER BY CASE role WHEN 'owner' THEN 0 ELSE 1 END, org_id LIMIT 1",
            (user["id"],),
        ).fetchone()
        if membership:
            return user["id"], membership["org_id"]
        raise SsoError("No workspace membership for this account.")
    if not allowed_email(email):
        raise SsoError("Ask your Vidyora AI workspace owner to invite this email first.")
    org = connection.execute(
        "SELECT id FROM organizations WHERE name=? COLLATE NOCASE ORDER BY id LIMIT 1",
        ("Vidyora",),
    ).fetchone()
    if not org:
        org = connection.execute("SELECT id FROM organizations ORDER BY id LIMIT 1").fetchone()
    if not org:
        raise SsoError("No Vidyora AI workspace is ready for SSO yet.")
    user_id = uid()
    with write(connection):
        connection.execute(
            "INSERT INTO users VALUES (?,?,?)",
            (user_id, email, generate_password_hash(os.urandom(24).hex())),
        )
        connection.execute("INSERT INTO members VALUES (?,?,?)", (org["id"], user_id, "editor"))
    return user_id, org["id"]
