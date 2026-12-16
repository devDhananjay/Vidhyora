#!/usr/bin/env python3
"""Fill Meesho-required jewellery fields, fix template mapping, ready for export."""
from __future__ import annotations

import json
import os
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)

env_path = ROOT / ".env"
if env_path.exists():
    for line in env_path.read_text().splitlines():
        if not line or line.lstrip().startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))

# Marketplace image URLs must be public HTTPS.
os.environ["SELLER_AI_PUBLIC_URL"] = (
    os.environ.get("SELLER_AI_PUBLIC_URL") or "https://vidyora.co.in/vidyora-ai"
).rstrip("/")
if "127.0.0.1" in os.environ["SELLER_AI_PUBLIC_URL"] or "localhost" in os.environ["SELLER_AI_PUBLIC_URL"]:
    os.environ["SELLER_AI_PUBLIC_URL"] = "https://vidyora.co.in/vidyora-ai"

from seller_ai.catalogue import attribute, definitions, now, taxonomy
from seller_ai import image_delivery


def setv(attrs, specs, key, value, evidence="Meesho listing readiness"):
    if key not in specs or value in (None, ""):
        return
    attrs[key] = attribute(value, specs[key], "seller", "verified", 1.0, evidence)


def main():
    db = sqlite3.connect(os.environ.get("SELLER_AI_DB", "data/vidyora-ai.sqlite3"))
    db.row_factory = sqlite3.Row
    cats = taxonomy()
    specs = definitions("jewellery", cats)
    org = db.execute("SELECT id FROM organizations WHERE name=? COLLATE NOCASE", ("Vidyora",)).fetchone()
    org_id = org["id"] if org else db.execute("SELECT id FROM organizations ORDER BY id").fetchone()["id"]

    address = "F-8, IP Extension, Patparganj, New Delhi"
    pin = "110092"
    brand = "VIDYORA by Vidushi"

    rows = db.execute(
        "SELECT * FROM products WHERE org_id=? AND category='jewellery' AND status='approved' ORDER BY sku",
        (org_id,),
    ).fetchall()
    print("jewellery", len(rows))
    print("public_url", os.environ["SELLER_AI_PUBLIC_URL"])

    for row in rows:
        attrs = json.loads(row["attrs"] or "{}")
        setv(attrs, specs, "brand", brand)
        setv(attrs, specs, "manufacturer", brand)
        setv(attrs, specs, "manufacturer_address", address)
        setv(attrs, specs, "manufacturer_pincode", pin)
        setv(attrs, specs, "packer", brand)
        setv(attrs, specs, "packer_address", address)
        setv(attrs, specs, "packer_pincode", pin)
        setv(attrs, specs, "importer", brand)
        setv(attrs, specs, "importer_address", address)
        setv(attrs, specs, "importer_pincode", pin)
        setv(attrs, specs, "country_of_origin", "India")
        setv(attrs, specs, "generic_name", "Jewellery Set")
        setv(attrs, specs, "jewellery_type", "Maangtika and Earrings")
        setv(attrs, specs, "material", "Alloy")
        setv(attrs, specs, "metal", "Alloy")
        setv(attrs, specs, "plating", "Gold Plated")
        setv(attrs, specs, "stone_type", "No Stone")
        setv(attrs, specs, "weight", "25")
        setv(attrs, specs, "size", "Free Size")
        setv(attrs, specs, "ring_size", "Free Size")
        setv(attrs, specs, "sizing", "Adjustable")
        setv(attrs, specs, "occasion", "Bridal")
        setv(attrs, specs, "trend", "Floral")
        setv(attrs, specs, "style", "Floral")
        setv(attrs, specs, "package_contents", "1 pair earrings, 1 maang tikka")
        setv(attrs, specs, "net_quantity_count", 1)
        setv(attrs, specs, "product_dimension_unit", "cm")
        setv(attrs, specs, "length", "8")
        setv(attrs, specs, "product_width", "4")
        setv(attrs, specs, "product_height", "1")
        setv(attrs, specs, "hsn", "71179090")
        setv(attrs, specs, "gst", 3)
        setv(attrs, specs, "quality", "Handmade")
        setv(attrs, specs, "care_instructions",
             "Keep dry. Avoid perfume and chemicals. Wipe with a soft cloth and store separately.")
        setv(attrs, specs, "gender", "Women")
        setv(attrs, specs, "warranty", "No Warranty")
        setv(attrs, specs, "colour", "Multicolor")
        if (attrs.get("mrp") or {}).get("value") in (None, ""):
            setv(attrs, specs, "mrp", 1499)
        if (attrs.get("selling_price") or {}).get("value") in (None, ""):
            setv(attrs, specs, "selling_price", 290)
        if (attrs.get("stock") or {}).get("value") in (None, ""):
            setv(attrs, specs, "stock", 10)

        digests = [item["digest"] for item in db.execute(
            "SELECT digest FROM images WHERE org_id=? AND product_id=? ORDER BY position",
            (org_id, row["id"]),
        )]
        if digests:
            urls = "\n".join(image_delivery.catalogue_image_urls(row["id"], digests))
            setv(attrs, specs, "image_urls", urls, "Public HTTPS JPEG previews from uploaded photos.")

        attrs = {k: v for k, v in attrs.items() if isinstance(v, dict) and v.get("status") == "verified"}
        db.execute(
            "UPDATE products SET attrs=?, notes=?, version=version+1, updated_at=? WHERE id=?",
            (
                json.dumps(attrs),
                "Meesho jewellery-set ready: earrings + maang tikka floral set.",
                now(),
                row["id"],
            ),
        )
        print("updated", row["sku"], "images", len(digests), "has_urls", bool(attrs.get("image_urls")))

    tmpl = db.execute(
        "SELECT * FROM marketplace_templates WHERE org_id=? AND marketplace='meesho' AND category='jewellery' "
        "AND label LIKE '%Jewellery Set%' ORDER BY version DESC LIMIT 1",
        (org_id,),
    ).fetchone()
    if not tmpl:
        raise SystemExit("Meesho Jewellery Set template missing")
    rev = db.execute(
        "SELECT revision, settings FROM template_mapping_revisions WHERE org_id=? AND template_id=? "
        "ORDER BY revision DESC LIMIT 1",
        (org_id, tmpl["id"]),
    ).fetchone()
    settings = json.loads(rev["settings"])
    remap = {
        "Variation": "ring_size",
        "Included Components": "package_contents",
        "Product Height": "product_height",
        "Product Length": "length",
        "Product Width": "product_width",
        "Image 1 (Front)": "image_1",
        "Type": "jewellery_type",
        "Generic Name": "generic_name",
        "Occasion": "occasion",
        "Base Metal": "material",
        "Net Weight (gms)": "weight",
        "Net Quantity (N)": "net_quantity_count",
        "Plating": "plating",
        "Sizing": "sizing",
        "Stone Type": "stone_type",
        "Trend": "trend",
        "Product Dimension Unit": "product_dimension_unit",
        "Color": "colour",
        "Brand": "brand",
        "Brand Name": "brand",
        "SKU ID": "sku",
    }
    # Meesho sheet already has formulas for these; writing values clashes with formulas.
    formula_fields = {
        "Wrong/Defective Returns Price",
        "Importer Name",
        "Importer Address",
        "Importer Pincode",
    }
    for field in settings["fields"]:
        label = field["label"]
        if label in formula_fields:
            field["target"] = ""
            field["required"] = False
            continue
        want = remap.get(label)
        if want:
            field["target"] = want
    settings["reviewed"] = True
    if not any(field.get("target") == "sku" for field in settings["fields"]):
        raise SystemExit("SKU column not mapped on template")
    db.execute(
        "INSERT INTO template_mapping_revisions VALUES (?,?,?,?,?,?)",
        (org_id, tmpl["id"], rev["revision"] + 1, json.dumps(settings), "system-meesho-ready", now()),
    )
    db.commit()
    print("template", tmpl["id"], "rev", rev["revision"] + 1)
    print("SKUS", ",".join(row["sku"] for row in rows))
    print("DONE")


if __name__ == "__main__":
    main()
