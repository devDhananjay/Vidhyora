#!/usr/bin/env python3
from __future__ import annotations

import json
import os
import sqlite3
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
for line in (ROOT / ".env").read_text().splitlines():
    if line and not line.lstrip().startswith("#") and "=" in line:
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))
os.environ["SELLER_AI_PUBLIC_URL"] = "https://vidyora.co.in/vidyora-ai"

from seller_ai import templates


def main():
    db = sqlite3.connect(os.environ.get("SELLER_AI_DB", "data/vidyora-ai.sqlite3"))
    db.row_factory = sqlite3.Row
    org = "10e921282b4d4eb1a66a6d0de68d5ea0"
    tid = "32524a791ee641d49a15f71e6939e0e7"
    row = db.execute("SELECT * FROM marketplace_templates WHERE id=?", (tid,)).fetchone()
    rev = db.execute(
        "SELECT revision,settings FROM template_mapping_revisions WHERE template_id=? ORDER BY revision DESC LIMIT 1",
        (tid,),
    ).fetchone()
    settings = json.loads(rev["settings"])
    products = [
        dict(item)
        for item in db.execute(
            "SELECT * FROM products WHERE org_id=? AND category=? AND status=? ORDER BY sku",
            (org, "jewellery", "approved"),
        )
    ]
    print("rev", rev["revision"], "products", [product["sku"] for product in products])
    for product in products:
        attrs = json.loads(product["attrs"])
        urls = (attrs.get("image_urls") or {}).get("value", "")
        print(product["sku"], "url0", (urls.splitlines() or [""])[0][:120])
    rows, findings = templates.listing_rows(
        products,
        settings,
        row["original"],
        row["filename"],
        {"category": "jewellery", "category_label": settings.get("category_label", "")},
    )
    crit = [item for item in findings if item["level"] == "critical"]
    warn = [item for item in findings if item["level"] == "warning"]
    print("critical", len(crit), "warnings", len(warn), "rows", len(rows))
    print(Counter((item["column"], item["message"]) for item in crit))
    if crit:
        for item in crit[:20]:
            print("CRIT", item)
    else:
        print("READY")


if __name__ == "__main__":
    main()
