"""Explicit seller-controlled image sharing and allowlisted CDN intake."""
import hashlib
import hmac
import http.client
import ipaddress
import os
import re
import secrets
import socket
import ssl
import time
from io import BytesIO
from pathlib import PurePosixPath
from urllib.parse import urlsplit

from flask import abort, g, jsonify, send_file
from werkzeug.datastructures import FileStorage
from werkzeug.utils import secure_filename

from .catalogue import Invalid, now
from .db import db, digest, limit, uid, write
from .workspaces import audit

IMAGE_MIME = {"image/jpeg", "image/png", "image/webp", "application/octet-stream"}
PRODUCT_ID = re.compile(r"^[a-f0-9]{32}$")
IMAGE_DIGEST = re.compile(r"^[a-f0-9]{64}$")
IMAGE_SIG = re.compile(r"^[a-f0-9]{32}$")


def allowed_hosts():
    return {item.strip().lower().strip(".") for item in os.getenv("SELLER_AI_IMAGE_IMPORT_HOSTS", "").split(",") if item.strip()}


def public_base():
    value = os.getenv("SELLER_AI_PUBLIC_URL", "").rstrip("/")
    if not value:
        return None
    try:
        parsed = urlsplit(value)
        if (parsed.scheme == "https" and parsed.hostname and not parsed.username and not parsed.password and not parsed.query and not parsed.fragment):
            return value
    except ValueError:
        return None
    return None


def signing_key():
    explicit = os.getenv("SELLER_AI_IMAGE_SIGNING_KEY", "").strip()
    if explicit:
        return explicit.encode()
    material = (os.getenv("SELLER_AI_PUBLIC_URL") or "vidyora-ai-local").encode()
    return hashlib.sha256(b"vidyora-image-v1:" + material).digest()


def image_signature(product_id, image_digest):
    payload = f"{product_id}:{image_digest}".encode()
    return hmac.new(signing_key(), payload, hashlib.sha256).hexdigest()[:32]


def catalogue_image_url(product_id, image_digest):
    """Stable public HTTPS JPEG preview URL for marketplace IMAGE URL fields."""
    base = public_base()
    sig = image_signature(product_id, image_digest)
    path = f"/shared-product-images/{product_id}/{image_digest}/{sig}.jpg"
    if base:
        return base + path
    prefix = os.getenv("SELLER_AI_PREFIX", "/vidyora-ai").rstrip("/")
    return f"{prefix}{path}"


def catalogue_image_urls(product_id, digests):
    return [catalogue_image_url(product_id, item) for item in digests]


class PinnedHTTPS(http.client.HTTPSConnection):
    def __init__(self, hostname, address):
        super().__init__(hostname, port=443, timeout=5, context=ssl.create_default_context())
        self.address = address

    def connect(self):
        # TLS still authenticates the original host. The socket uses only the already validated address.
        raw = socket.create_connection((self.address, 443), timeout=self.timeout)
        try:
            self.sock = self._context.wrap_socket(raw, server_hostname=self.host)
        except BaseException:
            raw.close()
            raise


def fetch_url(url, maximum, hosts):
    if not isinstance(url, str) or len(url) > 1800 or any(ord(char) < 33 for char in url):
        raise Invalid("Enter a complete HTTPS image URL.")
    try:
        parsed = urlsplit(url)
        hostname = (parsed.hostname or "").lower()
        if parsed.scheme != "https" or hostname not in hosts or parsed.port not in {443, None} or (
            parsed.username or parsed.password or parsed.fragment
        ):
            raise Invalid("Use an HTTPS image URL on a workspace-approved CDN.")
        resolved = socket.getaddrinfo(hostname, 443, type=socket.SOCK_STREAM)
        addresses = list(dict.fromkeys(value[4][0] for value in resolved))
        if not addresses or any(not ipaddress.ip_address(value).is_global or ipaddress.ip_address(value).is_multicast for value in addresses):
            raise Invalid("The selected image host does not resolve exclusively to public addresses.")
        connection = PinnedHTTPS(hostname, addresses[0])
        try:
            target = (parsed.path or "/") + ("?" + parsed.query if parsed.query else "")
            connection.request("GET", target, headers={"Accept": "image/jpeg,image/png,image/webp", "Connection": "close"})
            reply = connection.getresponse()
            if reply.status != 200:
                raise Invalid("The CDN did not return an image directly. Redirects are disabled.")
            kind = reply.getheader("Content-Type", "").partition(";")[0].strip().lower()
            if kind not in IMAGE_MIME:
                raise Invalid("The CDN did not return a supported image type.")
            declared = reply.getheader("Content-Length")
            if declared is not None and (not declared.isdecimal() or int(declared) > maximum):
                raise Invalid("The CDN image exceeds the configured upload limit.")
            chunks = []
            total = 0
            started = time.monotonic()
            while True:
                chunk = reply.read1(min(65536, maximum + 1 - total))
                if not chunk:
                    break
                chunks.append(chunk)
                total += len(chunk)
                if total > maximum or time.monotonic() - started > 8:
                    raise Invalid("The CDN image exceeded the size or transfer deadline.")
        finally:
            connection.close()
    except Invalid:
        raise
    except (ValueError, OSError, http.client.HTTPException) as error:
        raise Invalid("The approved image host could not be reached safely.") from error
    name = secure_filename(PurePosixPath(parsed.path).name)[:150] or "cdn-image"
    return FileStorage(BytesIO(b"".join(chunks)), filename=name, content_type=kind)


def put_routes(api, body, scoped_product, upload_prepared):
    @api.get("/api/products/<product_id>/image-delivery")
    def image_delivery(product_id):
        scoped_product(product_id)
        links = [dict(row) for row in db().execute(
            "SELECT id,image_digest,created_at,expires,revoked_at FROM public_image_links"
            " WHERE org_id=? AND product_id=? ORDER BY created_at DESC,rowid DESC LIMIT 60", (g.org, product_id),
        )]
        return jsonify(sharing=public_base() is not None, cdn_hosts=sorted(allowed_hosts()), links=links)

    @api.post("/api/products/<product_id>/images/from-url")
    def intake_url(product_id):
        from flask import current_app
        from .images import prepare_image

        scoped_product(product_id)
        hosts = allowed_hosts()
        if not hosts:
            raise Invalid("An operator must configure approved image CDN hosts first.")
        data = body()
        urls = data.get("urls")
        if not isinstance(urls, list) or not 1 <= len(urls) <= 4:
            raise Invalid("Provide one to four CDN image URLs.")
        if not limit(db(), "image_url_fetch", g.org, 20, 3600):
            return jsonify(error="Remote image intake limit reached."), 429
        maximum = current_app.config["FILE_LIMIT"]
        images = [prepare_image(fetch_url(url, maximum, hosts), maximum) for url in urls]
        return upload_prepared(product_id, images)

    @api.post("/api/products/<product_id>/image-delivery")
    def share_image(product_id):
        base = public_base()
        if not base:
            raise Invalid("Configure an approved HTTPS Vidyora AI public URL before publishing image links.")
        data = body()
        fingerprint = data.get("image_digest")
        days = data.get("days")
        if not isinstance(fingerprint, str) or not re.fullmatch(r"[a-f0-9]{64}", fingerprint) or type(days) is not int or not 1 <= days <= 365:
            raise Invalid("Choose an image and a link expiry between 1 and 365 days.")
        if not limit(db(), "image_link_create", g.org, 40, 3600):
            return jsonify(error="Public image link creation limit reached."), 429
        token, link_id = secrets.token_urlsafe(32), uid()
        expiry = int(time.time()) + days * 86400
        with write(db()):
            row = scoped_product(product_id)
            if row["status"] == "archived":
                raise Invalid("Restore the product before publishing an image link.")
            if not db().execute("SELECT 1 FROM images WHERE org_id=? AND product_id=? AND digest=?",
                                (g.org, product_id, fingerprint)).fetchone():
                abort(404, description="Image was not found.")
            db().execute("INSERT INTO public_image_links VALUES (?,?,?,?,?,?,?,?,NULL)", (
                g.org, link_id, product_id, fingerprint, digest(token), expiry, g.member["user_id"], now(),
            ))
            audit(db(), g.org, g.member["user_id"], "image.link_created", f"Public preview link created for {row['sku']}.")
        return jsonify(id=link_id, url=base + "/shared-images/" + token, expires=expiry), 201

    @api.post("/api/products/<product_id>/image-delivery/<link_id>/revoke")
    def revoke_share(product_id, link_id):
        scoped_product(product_id)
        with write(db()):
            if not db().execute("UPDATE public_image_links SET revoked_at=? WHERE org_id=? AND product_id=? AND id=? AND revoked_at IS NULL",
                                (now(), g.org, product_id, link_id)).rowcount:
                abort(404, description="Active public image link was not found.")
            audit(db(), g.org, g.member["user_id"], "image.link_revoked", "Public preview link revoked.")
        return jsonify(ok=True)

    @api.get("/shared-images/<token>")
    def shared_image(token):
        if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
            abort(404)
        row = db().execute(
            "SELECT b.preview FROM public_image_links s JOIN blobs b ON s.org_id=b.org_id AND s.image_digest=b.digest"
            " JOIN products p ON s.org_id=p.org_id AND s.product_id=p.id"
            " WHERE s.token_hash=? AND s.expires>? AND s.revoked_at IS NULL AND p.status!='archived'",
            (digest(token), int(time.time())),
        ).fetchone()
        if not row:
            abort(404)
        return send_file(BytesIO(row["preview"]), mimetype="image/jpeg", download_name="product.jpg")

    @api.get("/shared-product-images/<product_id>/<image_digest>/<sig>.jpg")
    def shared_catalogue_image(product_id, image_digest, sig):
        """Public marketplace JPEG preview for auto-filled IMAGE URLS (no login)."""
        if not PRODUCT_ID.fullmatch(product_id) or not IMAGE_DIGEST.fullmatch(image_digest) or not IMAGE_SIG.fullmatch(sig):
            abort(404)
        if not hmac.compare_digest(sig, image_signature(product_id, image_digest)):
            abort(404)
        row = db().execute(
            "SELECT blobs.preview FROM images JOIN blobs USING(org_id,digest)"
            " JOIN products ON images.org_id=products.org_id AND images.product_id=products.id"
            " WHERE images.product_id=? AND images.digest=? AND products.status!='archived'",
            (product_id, image_digest),
        ).fetchone()
        if not row:
            abort(404)
        response = send_file(BytesIO(row["preview"]), mimetype="image/jpeg", download_name="product.jpg")
        response.headers["Cache-Control"] = "public, max-age=86400"
        return response
