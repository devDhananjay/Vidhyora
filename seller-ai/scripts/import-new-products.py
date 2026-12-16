#!/usr/bin/env python3
"""Group New_Products WhatsApp photos and create Vidyora AI photo-draft products.

Usage:
  SELLER_AI_URL=https://vidyora.co.in/vidyora-ai \\
  SELLER_AI_EMAIL=... SELLER_AI_PASSWORD=... \\
  .venv/bin/python scripts/import-new-products.py
"""
from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
GROUPS = ROOT / "data" / "new-products-groups"
MANIFEST = ROOT / "data" / "new-products-manifest.json"
BASE = os.environ.get("SELLER_AI_URL", "https://vidyora.co.in/vidyora-ai").rstrip("/")
EMAIL = os.environ.get("SELLER_AI_EMAIL", "")
PASSWORD = os.environ.get("SELLER_AI_PASSWORD", "")
LOGIN_FILE = Path(os.environ.get("SELLER_AI_LOGIN_FILE", ROOT / "data" / "staging-review-login.txt"))


def load_credentials():
    email, password = EMAIL, PASSWORD
    if (not email or not password) and LOGIN_FILE.exists():
        for line in LOGIN_FILE.read_text().splitlines():
            if ":" not in line:
                continue
            key, value = line.split(":", 1)
            key, value = key.strip().lower(), value.strip()
            if key == "email" and not email:
                email = value
            elif key == "password" and not password:
                password = value
    return email, password

# Seed titles so drafts are usable even before AI finishes.
TITLES = {
    "VID-NEW-01": "VIDYORA Yellow Artificial Marigold Garland (Genda Phool) — Festive Décor",
    "VID-NEW-02": "VIDYORA Yellow Artificial Marigold Door Toran / Garland Set",
    "VID-NEW-03": "VIDYORA Multicolour Wheel Latkan Hanging Ornament with Bell",
    "VID-NEW-05": "VIDYORA Yellow & Magenta Artificial Marigold Garland Pair",
    "VID-NEW-06": "VIDYORA Festive Gold Ring Backdrop Décor with Floral Accents",
    "VID-NEW-10": "VIDYORA Multicolour Christmas Bauble Ornaments (Lifestyle)",
    "VID-NEW-16": "VIDYORA Red & Gold Mini Drum Christmas Ornaments Set",
}


def session():
    email, password = load_credentials()
    if not email or not password:
        raise SystemExit("Set SELLER_AI_EMAIL/SELLER_AI_PASSWORD or provide data/staging-review-login.txt")
    client = requests.Session()
    client.headers.update({"Accept": "application/json", "X-Seller-AI": "1"})
    reply = client.post(f"{BASE}/api/login", json={"email": email, "password": password}, timeout=60)
    if reply.status_code >= 400:
        raise SystemExit(f"Login failed: {reply.status_code} {reply.text[:300]}")
    return client


def create_photo_draft(client, sku, folder: Path, title: str):
    import hashlib
    files = []
    open_handles = []
    try:
        for index, path in enumerate(sorted(folder.iterdir())[:5], 1):
            handle = path.open("rb")
            open_handles.append(handle)
            files.append(("files", (f"{sku}-{index}{path.suffix}", handle, "image/jpeg")))
        request_id = hashlib.md5(f"{sku}-{title}-{time.time()}".encode()).hexdigest()
        data = {
            "notes": title or f"New product draft from New_Products · {sku}",
            "request_id": request_id,
        }
        response = client.post(f"{BASE}/api/products/photo-draft", data=data, files=files, timeout=180)
        return response
    finally:
        for handle in open_handles:
            handle.close()


def main():
    if not GROUPS.exists():
        raise SystemExit(f"Missing groups folder: {GROUPS}")
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else [
        {"sku": p.name, "folder": str(p)} for p in sorted(GROUPS.iterdir()) if p.is_dir()
    ]
    client = session()
    results = []
    for entry in manifest:
        sku = entry["sku"]
        folder = Path(entry.get("folder") or (GROUPS / sku))
        if not folder.is_dir():
            results.append({"sku": sku, "ok": False, "error": "folder missing"})
            continue
        title = TITLES.get(sku, f"VIDYORA New Product {sku}")
        print(f"→ {sku} ({len(list(folder.iterdir()))} images)…", flush=True)
        response = create_photo_draft(client, sku, folder, title)
        if response.status_code in {200, 201}:
            payload = response.json()
            results.append({
                "sku": sku,
                "ok": True,
                "product_id": payload.get("product", {}).get("id") or payload.get("product_id"),
                "job_id": payload.get("job_id"),
                "status": response.status_code,
            })
            print(f"  ok product={results[-1]['product_id']} job={results[-1]['job_id']}")
        else:
            results.append({"sku": sku, "ok": False, "status": response.status_code, "error": response.text[:400]})
            print(f"  FAIL {response.status_code}: {response.text[:200]}")
        time.sleep(0.4)
    out = ROOT / "data" / "new-products-import-result.json"
    out.write_text(json.dumps(results, indent=2))
    ok = sum(1 for row in results if row.get("ok"))
    print(f"\nDone: {ok}/{len(results)} created. Results → {out}")
    return 0 if ok == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
