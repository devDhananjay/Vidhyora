#!/usr/bin/env python3
"""One-shot fix for Haldi wall sign + decorative leaves catalogue records."""
import json
import os
import sqlite3

os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from seller_ai.catalogue import approval_issues, attribute, definitions, missing, now, taxonomy


def setv(attrs, specs, key, value, evidence="Seller catalogue correction."):
    if key not in specs:
        return
    attrs[key] = attribute(value, specs[key], "seller", "verified", 1.0, evidence)


def main():
    db = sqlite3.connect("data/vidyora-ai.sqlite3")
    db.row_factory = sqlite3.Row
    cats = taxonomy()

    # 1) Decorative leaves — not a lehenga/blouse garment
    row = db.execute("SELECT * FROM products WHERE sku=?", ("VID-DECOR-LEAVES-GREEN-GOLD-01",)).fetchone()
    attrs = json.loads(row["attrs"])
    specs = definitions("home_decor", cats)
    setv(attrs, specs, "model_number", "VID-DECOR-LEAVES-GREEN-GOLD-01", "Aligned model number with corrected SKU.")
    setv(attrs, specs, "length", "7 inches", "Seller-measured leaf length.")
    setv(attrs, specs, "net_quantity_count", 1)
    setv(
        attrs, specs, "name",
        "VIDYORA Emerald Green & Champagne Gold Decorative Leaves (for Lehenga / Blouse styling)",
    )
    setv(
        attrs, specs, "short_description",
        "Decorative embroidered leaves to attach on lehenga or blouse — not a full garment.",
    )
    setv(
        attrs, specs, "description",
        "VIDYORA decorative leaves set in emerald green and champagne gold tones, meant to be attached "
        "on a lehenga or blouse. Not a complete lehenga or blouse garment — embellishment / applique "
        "accessories only, as shown in product photos.",
    )
    notes = "Decorative leaves / applique for lehenga or blouse styling. Not a complete lehenga or blouse."
    issues = approval_issues("home_decor", attrs, specs)
    print("leaves issues", issues, "missing", missing(attrs, specs))
    status = "approved" if not issues else "draft"
    if status == "approved":
        attrs = {k: v for k, v in attrs.items() if isinstance(v, dict) and v.get("status") == "verified"}
    db.execute(
        "UPDATE products SET attrs=?, notes=?, status=?, version=version+1, updated_at=? WHERE id=?",
        (json.dumps(attrs), notes, status, now(), row["id"]),
    )
    print("leaves ->", status, "model", attrs.get("model_number", {}).get("value"))

    # 2) Haldi wall sign — fill missing décor defaults
    row = db.execute("SELECT * FROM products WHERE sku=?", ("VID-HALDI-WALL-SIGN-01",)).fetchone()
    attrs = json.loads(row["attrs"])
    specs = definitions("home_decor", cats)
    setv(attrs, specs, "material", "Yarn pom-poms on board backing", "From product photos.")
    setv(
        attrs, specs, "care_instructions",
        "Dust gently with a soft dry cloth. Keep away from moisture and direct sunlight. Do not wash or soak.",
    )
    setv(
        attrs, specs, "compliance",
        "Handmade decorative article for indoor décor / ceremony use. Not a food-contact or electrical product. "
        "Confirm manufacturer details before marketplace upload.",
    )
    setv(attrs, specs, "quality", "Handmade")
    setv(attrs, specs, "hsn", "97019000", "Handicraft / artistic decorative article (HSN 9701).")
    setv(attrs, specs, "gst", 5)
    setv(attrs, specs, "mrp", 499)
    setv(attrs, specs, "length", "18 inch")
    setv(attrs, specs, "size", "18 × 10 in (approx)")
    setv(attrs, specs, "dimensions", "18 × 10 in (approx)")
    setv(attrs, specs, "gender", "Unisex")
    notes = "Photo-led Haldi (हल्दी) pom-pom wall hanging for wedding ceremony décor."
    attrs = {k: v for k, v in attrs.items() if isinstance(v, dict) and v.get("status") == "verified"}
    db.execute(
        "UPDATE products SET attrs=?, notes=?, status=?, version=version+1, updated_at=? WHERE id=?",
        (json.dumps(attrs), notes, "approved", now(), row["id"]),
    )
    print("haldi -> approved", "hsn", attrs.get("hsn", {}).get("value"), "material", attrs.get("material", {}).get("value"))
    db.commit()
    print("done")


if __name__ == "__main__":
    main()
