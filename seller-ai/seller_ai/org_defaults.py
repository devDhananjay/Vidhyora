"""Workspace catalogue defaults for 1-click marketplace launches."""
from __future__ import annotations

import json

from .catalogue import attribute, now

DEFAULTS = {
    "brand": "",
    "manufacturer": "",
    "manufacturer_address": "",
    "manufacturer_pincode": "",
    "packer": "",
    "packer_address": "",
    "packer_pincode": "",
    "country_of_origin": "India",
    "default_gst": None,
    "default_stock": 5,
    "meesho_stock_floor": 2,
    "flipkart_stock_floor": 5,
    "cost_to_sell_markup": 1.6,
    "sell_to_mrp_markup": 2.5,
}

PARTY_KEYS = (
    "brand", "manufacturer", "manufacturer_address", "manufacturer_pincode",
    "packer", "packer_address", "packer_pincode", "country_of_origin",
)

COMMERCIAL_KEYS = ("default_gst", "default_stock", "meesho_stock_floor", "flipkart_stock_floor",
                   "cost_to_sell_markup", "sell_to_mrp_markup")


def normalize(payload, *, seller_name=""):
    data = dict(DEFAULTS)
    if isinstance(payload, dict):
        for key in DEFAULTS:
            if key not in payload:
                continue
            data[key] = payload[key]
    seller = str(seller_name or "").strip()
    for key in ("brand", "manufacturer", "packer"):
        value = str(data.get(key) or "").strip()
        data[key] = value or seller
    data["manufacturer_address"] = str(data.get("manufacturer_address") or "").strip()
    data["manufacturer_pincode"] = str(data.get("manufacturer_pincode") or "").strip()
    data["packer_address"] = str(data.get("packer_address") or data["manufacturer_address"] or "").strip()
    data["packer_pincode"] = str(data.get("packer_pincode") or data["manufacturer_pincode"] or "").strip()
    data["country_of_origin"] = str(data.get("country_of_origin") or "India").strip() or "India"
    for key in ("default_stock", "meesho_stock_floor", "flipkart_stock_floor"):
        try:
            data[key] = max(0, int(data[key]))
        except (TypeError, ValueError):
            data[key] = DEFAULTS[key]
    for key in ("cost_to_sell_markup", "sell_to_mrp_markup"):
        try:
            data[key] = max(1.0, float(data[key]))
        except (TypeError, ValueError):
            data[key] = DEFAULTS[key]
    gst = data.get("default_gst")
    if gst in (None, ""):
        data["default_gst"] = None
    else:
        try:
            data["default_gst"] = max(0, min(100, float(gst)))
        except (TypeError, ValueError):
            data["default_gst"] = None
    return data


def load(connection, org_id, *, seller_name=""):
    row = connection.execute(
        "SELECT payload FROM org_defaults WHERE org_id=?", (org_id,),
    ).fetchone()
    payload = {}
    if row:
        try:
            payload = json.loads(row["payload"] if isinstance(row, dict) or hasattr(row, "keys") else row[0])
        except (TypeError, ValueError, json.JSONDecodeError):
            payload = {}
        if not isinstance(payload, dict):
            payload = {}
    return normalize(payload, seller_name=seller_name)


def save(connection, org_id, payload, *, actor=None, seller_name=""):
    cleaned = normalize(payload, seller_name=seller_name)
    connection.execute(
        "INSERT INTO org_defaults(org_id,payload,updated_at,updated_by) VALUES (?,?,?,?)"
        " ON CONFLICT(org_id) DO UPDATE SET payload=excluded.payload, updated_at=excluded.updated_at,"
        " updated_by=excluded.updated_by",
        (org_id, json.dumps(cleaned), now(), actor),
    )
    return cleaned


def _empty(attrs, key):
    record = attrs.get(key) or {}
    return record.get("value") in (None, "")


def apply_to_attrs(attrs, specs, defaults):
    """Fill empty product attrs from workspace defaults (verified category_default)."""
    filled = dict(attrs or {})
    defaults = normalize(defaults)

    def set_default(key, value, evidence, confidence=.92):
        if key not in specs or value in (None, ""):
            return
        prior = filled.get(key)
        if prior and prior.get("status") == "verified" and prior.get("value") not in (None, ""):
            return
        if prior and prior.get("source") == "seller" and prior.get("value") not in (None, ""):
            return
        if not _empty(filled, key) and prior and prior.get("source") not in {
            None, "category_default", "ai", "workspace_default",
        }:
            return
        filled[key] = attribute(
            value, specs[key], "workspace_default", "verified", confidence, evidence,
        )

    for key in PARTY_KEYS:
        set_default(key, defaults.get(key), "Workspace catalogue defaults for marketplace compliance.")

    if defaults.get("default_gst") is not None and "gst" in specs:
        set_default("gst", defaults["default_gst"], "Workspace default GST % — confirm against invoice.")

    if defaults.get("default_stock") and "stock" in specs and _empty(filled, "stock"):
        set_default(
            "stock", defaults["default_stock"],
            "Workspace default stock floor for marketplace uploads.",
            confidence=.85,
        )

    # Pricing helpers: if cost exists and sell/MRP empty, suggest from markups (verified for 1-click).
    try:
        cost = float((filled.get("cost_price") or {}).get("value"))
    except (TypeError, ValueError):
        cost = None
    if cost is not None and cost > 0:
        sell = round(cost * float(defaults["cost_to_sell_markup"]), 2)
        mrp = round(sell * float(defaults["sell_to_mrp_markup"]), 2)
        if "selling_price" in specs and _empty(filled, "selling_price"):
            set_default(
                "selling_price", sell,
                f"Suggested from cost × {defaults['cost_to_sell_markup']} workspace markup.",
                confidence=.8,
            )
        if "mrp" in specs and _empty(filled, "mrp"):
            set_default(
                "mrp", mrp,
                f"Suggested from selling price × {defaults['sell_to_mrp_markup']} workspace markup.",
                confidence=.8,
            )
    return filled


def price_suggestions(defaults, *, cost=None, selling=None, mrp=None):
    """Sibling price chips for Go Live / studio."""
    defaults = normalize(defaults)
    chips = []
    try:
        cost_n = float(cost) if cost not in (None, "") else None
    except (TypeError, ValueError):
        cost_n = None
    try:
        sell_n = float(selling) if selling not in (None, "") else None
    except (TypeError, ValueError):
        sell_n = None
    try:
        mrp_n = float(mrp) if mrp not in (None, "") else None
    except (TypeError, ValueError):
        mrp_n = None

    if cost_n and cost_n > 0:
        sell = round(cost_n * defaults["cost_to_sell_markup"], 2)
        chips.append({"key": "selling_price", "value": sell, "label": f"Sell ₹{sell:.0f} from cost"})
        derived_mrp = round(sell * defaults["sell_to_mrp_markup"], 2)
        chips.append({"key": "mrp", "value": derived_mrp, "label": f"MRP ₹{derived_mrp:.0f}"})
    elif sell_n and sell_n > 0:
        derived_mrp = round(sell_n * defaults["sell_to_mrp_markup"], 2)
        chips.append({"key": "mrp", "value": derived_mrp, "label": f"MRP ₹{derived_mrp:.0f}"})
        if not cost_n:
            cost_guess = round(sell_n / defaults["cost_to_sell_markup"], 2)
            chips.append({"key": "cost_price", "value": cost_guess, "label": f"Cost ≈ ₹{cost_guess:.0f}"})
    elif mrp_n and mrp_n > 0:
        sell = round(mrp_n / defaults["sell_to_mrp_markup"], 2)
        chips.append({"key": "selling_price", "value": sell, "label": f"Sell ₹{sell:.0f} from MRP"})
    return chips
