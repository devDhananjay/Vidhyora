#!/usr/bin/env python3
"""Create Meesho Jewellery Set listing export (4 floral SKUs) and write local copy."""
from __future__ import annotations

import json
import os
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
for line in (ROOT / ".env").read_text().splitlines():
    if line and not line.lstrip().startswith("#") and "=" in line:
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))
os.environ["SELLER_AI_PUBLIC_URL"] = "https://vidyora.co.in/vidyora-ai"

from seller_ai import templates
from seller_ai.catalogue import now
from seller_ai.db import uid


def main():
    db_path = os.environ.get("SELLER_AI_DB", "data/vidyora-ai.sqlite3")
    db = sqlite3.connect(db_path)
    db.row_factory = sqlite3.Row
    org = "10e921282b4d4eb1a66a6d0de68d5ea0"
    tid = "32524a791ee641d49a15f71e6939e0e7"
    # owner user for audit
    member = db.execute(
        "SELECT user_id FROM members WHERE org_id=? ORDER BY CASE role WHEN 'owner' THEN 0 ELSE 1 END LIMIT 1",
        (org,),
    ).fetchone()
    user_id = member["user_id"] if member else "system"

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
    values, findings = templates.listing_rows(
        products,
        settings,
        row["original"],
        row["filename"],
        {"category": "jewellery", "category_label": settings.get("category_label", "")},
    )
    if any(item["level"] == "critical" for item in findings):
        raise SystemExit(f"critical findings remain: {findings}")

    data = templates.render_xlsx(
        row["original"], settings["sheet"], settings["first"], values, filename=row["filename"]
    )
    mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    name = f"meesho-{row['label'].replace(' ', '-')}-v{row['version']}-r{rev['revision']}.xlsx"
    # sanitize filename a bit
    name = "".join(ch if ch.isalnum() or ch in "-._" else "-" for ch in name)
    export_id = uid()
    versions = {product["id"]: product["version"] for product in products}
    selection = [product["sku"] for product in products]
    db.execute(
        "INSERT INTO listing_exports VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        (
            org,
            export_id,
            tid,
            rev["revision"],
            json.dumps(versions),
            name,
            mime,
            data,
            json.dumps(findings),
            user_id,
            now(),
            json.dumps(selection),
        ),
    )
    db.commit()

    out = Path("data/exports")
    out.mkdir(parents=True, exist_ok=True)
    path = out / name
    path.write_bytes(data)
    print("export_id", export_id)
    print("filename", name)
    print("bytes", len(data))
    print("path", path)
    print("download", f"/vidyora-ai/api/listing/exports/{export_id}/download")
    print("DONE")


if __name__ == "__main__":
    main()
