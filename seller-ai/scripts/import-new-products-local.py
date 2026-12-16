#!/usr/bin/env python3
"""Import New_Products groups into the local seller-ai database via Flask test client."""
from __future__ import annotations

import hashlib
import json
import os
import sys
import time
from io import BytesIO
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
sys.path.insert(0, str(ROOT))

env_path = ROOT / ".env"
if env_path.exists():
    for line in env_path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("'\""))

os.environ.setdefault("SELLER_AI_STANDALONE_SIGN_IN", "1")
os.environ.setdefault("SELLER_AI_SECURE_COOKIE", "0")

from seller_ai.app import create_app  # noqa: E402

GROUPS = ROOT / "data" / "new-products-groups"
MANIFEST = ROOT / "data" / "new-products-manifest.json"
LOGIN_FILE = ROOT / "data" / "local-review-login.txt"

TITLES = {
    "VID-NEW-01": "VIDYORA Yellow Artificial Marigold Garland (Genda Phool) — Festive Décor",
    "VID-NEW-02": "VIDYORA Yellow Artificial Marigold Door Toran / Garland Set",
    "VID-NEW-03": "VIDYORA Multicolour Wheel Latkan Hanging Ornament with Bell",
    "VID-NEW-05": "VIDYORA Yellow & Magenta Artificial Marigold Garland Pair",
    "VID-NEW-06": "VIDYORA Festive Gold Ring Backdrop Décor with Floral Accents",
    "VID-NEW-10": "VIDYORA Multicolour Christmas Bauble Ornaments (Lifestyle)",
    "VID-NEW-16": "VIDYORA Red & Gold Mini Drum Christmas Ornaments Set",
}


def credentials():
    email = password = ""
    for line in LOGIN_FILE.read_text().splitlines():
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        key, value = key.strip().lower(), value.strip()
        if key == "email":
            email = value
        elif key == "password":
            password = value
    return email, password


def main():
    manifest = json.loads(MANIFEST.read_text())
    app = create_app()
    email, password = credentials()
    results = []
    with app.test_client() as client:
        login = client.post(
            "/vidyora-ai/api/login",
            json={"email": email, "password": password},
            headers={"X-Seller-AI": "1"},
        )
        if login.status_code >= 400:
            raise SystemExit(f"Login failed: {login.status_code} {login.get_data(as_text=True)[:300]}")

        for entry in manifest:
            sku = entry["sku"]
            folder = ROOT / entry["folder"]
            title = TITLES.get(sku, f"VIDYORA New Product {sku}")
            paths = sorted(p for p in folder.iterdir() if p.is_file())[:5]
            print(f"→ {sku} ({len(paths)} images)…", flush=True)
            data = {
                "notes": title,
                "request_id": hashlib.md5(f"{sku}-{time.time()}".encode()).hexdigest(),
            }
            # Multiple files under the same field name for request.files.getlist("files")
            data["files"] = [
                (BytesIO(path.read_bytes()), f"{sku}-{index}{path.suffix}")
                for index, path in enumerate(paths, 1)
            ]
            response = client.post(
                "/vidyora-ai/api/products/photo-draft",
                data=data,
                headers={"X-Seller-AI": "1"},
                content_type="multipart/form-data",
            )
            body = response.get_json(silent=True) or {}
            if response.status_code in {200, 201, 202}:
                product = body.get("product") or {}
                results.append({
                    "sku": sku,
                    "ok": True,
                    "product_id": product.get("id"),
                    "job_id": body.get("job_id"),
                    "manufacturer": (product.get("attrs") or {}).get("manufacturer", {}).get("value"),
                    "status": response.status_code,
                })
                print(f"  ok product={results[-1]['product_id']} mfr={results[-1]['manufacturer']}")
            else:
                results.append({
                    "sku": sku,
                    "ok": False,
                    "status": response.status_code,
                    "error": response.get_data(as_text=True)[:400],
                })
                print(f"  FAIL {response.status_code}: {results[-1]['error'][:200]}")

    out = ROOT / "data" / "new-products-import-result.json"
    out.write_text(json.dumps(results, indent=2))
    ok = sum(1 for row in results if row.get("ok"))
    print(f"\nDone: {ok}/{len(results)} created. Results → {out}")
    return 0 if ok == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
