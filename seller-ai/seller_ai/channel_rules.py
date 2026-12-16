"""Marketplace completeness and listing-quality guards before export.

Covers Flipkart / Shopsy / Meesho / Myntra challenges seen in live QC:
wrong category cues, thickness/units, image–title clash, pack confusion,
price/HSN/GST, min stock / inactive stock, blank desc/keywords, evidence-bound
claims, and distinct upload → QC → active → buyer-visible lifecycle (tracked
separately in seller_portals).
"""
from __future__ import annotations

import json
import re

from .catalogue import normalized
from .enrichment import EVIDENCE_FIELDS

# Minimum sellable inventory. Flipkart Seller Hub often shows a higher pack floor;
# we warn below that, and block hard zeros (inactive listings).
MIN_STOCK = {
    "amazon_in": 1,
    "flipkart": 1,
    "myntra": 1,
    "meesho": 2,
}
SOFT_MIN_STOCK = {
    "flipkart": 5,  # Seller Hub pack visibility floor seen on jewellery/décor drafts
}

DESCRIPTION_ALIASES = {
    "description", "productdescription", "productdetails", "longdescription",
    "aboutthisitem", "productoverview",
}
KEYWORD_ALIASES = {
    "searchkeywords", "keywords", "searchterms", "bullets", "keyfeatures",
    "featurebullets", "generickeywords",
}
UNIT_ALIASES = {
    "productdimensionunit", "dimensionunit", "unitofmeasure", "uom", "sizeunit",
}
THICKNESS_ALIASES = {
    "thickness", "productthickness", "bandthickness", "metalthickness",
}
HSN_ALIASES = {"hsn", "hsncode", "hsnsac", "hsncodeofproduct"}
GST_ALIASES = {"gst", "gstrate", "gstpercentage", "tax", "taxrate"}
STOCK_ALIASES = {"stock", "inventory", "inventoryquantity", "quantity", "qty"}
PACK_ALIASES = {
    "packof", "packquantity", "numberofitems", "netquantityn", "netquantity", "packsize",
}
PRICE_ALIASES = {"sellingprice", "yoursellingprice", "isp", "meeshoprice", "price"}
MRP_ALIASES = {"mrp", "maximumretailprice", "flipkartmrp"}
MANUFACTURER_ALIASES = {"manufacturer", "manufacturername", "manufacturernameandaddresswithpincode"}
PACKER_ALIASES = {"packer", "packername", "packernameandaddresswithpincode"}

# Title / type tokens that historically caused Flipkart wrong-category QC.
EMBELLISHMENT_TOKENS = (
    "latkan", "latkans", "applique", "appliqué", "felt", "embroidered leaf",
    "decorative leaf", "decorative leaves", "embellishment", "sew on", "iron on",
)
APPAREL_SET_TOKENS = (
    "lehenga set", "blouse piece", "saree set", "full bridal", "complete set",
)
JEWELLERY_VERTICAL = {
    "ring", "earrings", "necklace", "pendant", "bracelet", "bangle", "chain",
    "anklet", "nosepin", "mangalsutra", "brooch", "toering", "hairaccessory",
}

# Portal quality score also depends on delivered orders — not fixable in export.
INFO_MESSAGES = {
    "order_history": (
        "Marketplace listing-quality scores also depend on delivered-order history; "
        "content fixes alone cannot clear “Not Enough Orders Delivered”."
    ),
}


def _label_key(label):
    return normalized(label or "")


def _text_blob(*parts):
    return " ".join(str(part).casefold() for part in parts if part not in (None, ""))


def _attrs_map(product):
    attrs = product.get("attrs")
    if isinstance(attrs, str):
        attrs = json.loads(attrs)
    return attrs or {}


def _verified(attrs):
    return {key: item["value"] for key, item in attrs.items()
            if isinstance(item, dict) and item.get("status") == "verified" and item.get("value") not in (None, "")}


def _issue(level, sku, column, message, target=None, row=None):
    return {"sku": sku, "row": row, "column": column, "level": level, "message": message, "target": target}


def parse_measured(value):
    """Split numeric measurements that still carry a unit suffix (e.g. '2.5 mm')."""
    if value in (None, ""):
        return None, None
    if isinstance(value, (int, float)):
        return float(value), None
    text = str(value).strip()
    match = re.fullmatch(r"([+-]?\d+(?:\.\d+)?)\s*([a-zA-Zµμ]+)?", text)
    if not match:
        return None, None
    number = float(match.group(1))
    unit = (match.group(2) or "").casefold() or None
    aliases = {
        "mm": "mm", "millimetre": "mm", "millimeter": "mm", "millimetres": "mm", "millimeters": "mm",
        "cm": "cm", "centimetre": "cm", "centimeter": "cm",
        "in": "in", "inch": "in", "inches": "in", "\"": "in",
    }
    return number, aliases.get(unit, unit)


def listing_copy_fallbacks(verified, content=None):
    """Fill blank description / keywords from master fields and optional Content Studio draft."""
    filled = dict(verified)
    draft = content or {}
    if draft.get("title") and not filled.get("name"):
        filled["name"] = str(draft["title"]).strip()[:300]
    if draft.get("description") and not filled.get("description"):
        filled["description"] = str(draft["description"]).strip()[:4000]
    if draft.get("keywords") and not filled.get("search_keywords"):
        keywords = draft["keywords"]
        if isinstance(keywords, list):
            filled["search_keywords"] = ", ".join(str(item).strip() for item in keywords if item)[:500]
        else:
            filled["search_keywords"] = str(keywords).strip()[:500]
    if draft.get("bullets") and isinstance(draft["bullets"], list) and not filled.get("search_keywords"):
        filled["search_keywords"] = ", ".join(str(item).strip() for item in draft["bullets"] if item)[:500]

    name = str(filled.get("name") or "").strip()
    short = str(filled.get("short_description") or "").strip()
    description = str(filled.get("description") or "").strip()
    if not description:
        description = short or name
        if description:
            filled["description"] = description
    if not short and name:
        filled["short_description"] = name[:120]
    keywords = str(filled.get("search_keywords") or "").strip()
    if not keywords and name:
        parts = [name]
        for key in ("colour", "material", "metal", "jewellery_type", "style", "brand"):
            value = filled.get(key)
            if value:
                parts.append(str(value).strip())
        filled["search_keywords"] = ", ".join(dict.fromkeys(part for part in parts if part))[:500]
    return filled


def unit_consistent(values):
    """Return a warning when numeric size fields disagree with the declared unit."""
    unit = str(values.get("product_dimension_unit") or "").strip().casefold()
    thickness_number, thickness_unit = parse_measured(values.get("thickness"))
    if thickness_unit and unit:
        normalized_unit = {"millimetre": "mm", "millimeter": "mm", "inch": "in", "inches": "in"}.get(unit, unit)
        if thickness_unit != normalized_unit and not (
            normalized_unit in {"mm", "cm"} and thickness_unit in {"mm", "cm"}
        ):
            return f"Thickness includes unit '{thickness_unit}' but dimension unit is '{unit}'."
    if thickness_unit == "cm" and thickness_number is not None:
        # Flipkart jewellery QC often expects mm for brooch/metal thickness.
        return "Convert thickness to mm before Flipkart/Shopsy QC (cm values are frequently rejected)."
    if not unit:
        return None
    mm_fields = ("circumference_mm", "thickness", "product_diameter", "product_height", "product_width")
    inch_fields = ("circumference_inches",)
    has_mm = any(values.get(key) not in (None, "") for key in mm_fields)
    has_inch = any(values.get(key) not in (None, "") for key in inch_fields)
    if unit in {"mm", "millimetre", "millimeter", "millimetres", "millimeters"} and has_inch and not has_mm:
        return "Declared dimension unit is mm, but only inch measurements are verified."
    if unit in {"in", "inch", "inches"} and has_mm and not has_inch:
        return "Declared dimension unit is inches, but only mm measurements are verified."
    return None


def hsn_valid(value):
    if value in (None, ""):
        return True
    text = re.sub(r"\D", "", str(value))
    return len(text) in {4, 6, 8} and text.isdigit()


def jewellery_type_ok(values, marketplace):
    """Flag article types that Flipkart/Shopsy QC often rejects without thickness/type clarity."""
    article = str(values.get("jewellery_type") or "").strip()
    if not article:
        return None
    token = normalized(article)
    if marketplace == "flipkart" and token in {"brooch", "brooches"}:
        if values.get("thickness") in (None, ""):
            return "Flipkart/Shopsy brooch listings need verified thickness (mm) before QC."
    if token in {"other", "asperimage"}:
        return "Replace vague jewellery type with a specific article type before listing."
    return None


def category_mismatch(product, values):
    """Heuristic wrong-category guard from live Flipkart QC (leaves/latkan vs jewellery vertical)."""
    blob = _text_blob(values.get("name"), values.get("short_description"), values.get("description"),
                      values.get("package_contents"), values.get("generic_name"))
    article = normalized(str(values.get("jewellery_type") or ""))
    category = product.get("category") or ""
    if any(token in blob for token in EMBELLISHMENT_TOKENS):
        if article and article in JEWELLERY_VERTICAL - {"brooch", "hairaccessory"}:
            return (
                "Title/package reads as decorative leaves/latkan/applique, but jewellery type is "
                f"{values.get('jewellery_type')}. Flipkart QC often wants Brooch (or Home Decor) — confirm vertical."
            )
        if category in {"shirt", "saree", "jeans", "kids_clothing"}:
            return (
                "Product text looks like garment embellishment, not apparel. "
                "Use Home Decor / Brooch marketplace vertical before export."
            )
    if any(token in blob for token in APPAREL_SET_TOKENS) and article == "brooch":
        return "Listing text sounds like a full apparel set while type is Brooch — confirm pack and vertical."
    return None


def image_title_mismatch(values):
    """Soft check when listing claims clash with each other (vision QC still portal-side)."""
    blob = _text_blob(values.get("name"), values.get("description"), values.get("short_description"))
    package = _text_blob(values.get("package_contents"), values.get("generic_name"))
    if any(token in blob for token in EMBELLISHMENT_TOKENS) and any(
        token in package for token in ("lehenga", "blouse set", "saree", "kurta")
    ) and "attach" not in package and "lagane" not in package:
        return (
            "Name describes embellishment/leaves but package contents read like a full garment — "
            "align photos, title and pack before QC."
        )
    article = normalized(str(values.get("jewellery_type") or ""))
    if article == "earrings" and any(token in blob for token in ("brooch", "latkan", "applique", "leaf")):
        return "Jewellery type is Earrings but title mentions brooch/latkan/leaf — confirm photos match the type."
    return None


def pack_confusion(values, product):
    """Catch combo vs single pack ambiguity that broke Flipkart drafts."""
    pack = values.get("pack_quantity")
    if pack in (None, ""):
        pack = values.get("net_quantity_count")
    package = str(values.get("package_contents") or "").casefold()
    try:
        count = int(float(pack)) if pack not in (None, "") else None
    except (TypeError, ValueError):
        count = None
    if count is not None and count > 1 and re.search(r"\b1\b", package) and "pack" not in package and "set" not in package:
        return "Pack quantity is greater than 1 but package contents still say a single piece — clarify combo vs single."
    if count == 1 and any(token in package for token in ("combo", "pair of packs", "set of", "multi pack")):
        return "Package contents describe a combo/set but pack quantity is 1 — confirm what the SKU sells."
    variant = product.get("variant") or {}
    if variant.get("pack_quantity") not in (None, "") and values.get("pack_quantity") not in (None, ""):
        if str(variant.get("pack_quantity")) != str(values.get("pack_quantity")):
            return "Variant pack quantity disagrees with master pack quantity — export the SKU you intend to sell."
    return None


def evidence_gaps(attrs, values):
    """Warn when evidence-gated facts were verified from AI/defaults without document proof."""
    gaps = []
    for key in EVIDENCE_FIELDS | {"thickness", "search_keywords"}:
        if values.get(key) in (None, ""):
            continue
        record = attrs.get(key) or {}
        if record.get("status") != "verified":
            continue
        source = record.get("source") or ""
        evidence = record.get("evidence")
        if source in {"category_default", "ai_suggested", "ai_detected", "mapping_memory"} and not evidence:
            gaps.append(key)
        elif key in {"hsn", "gst", "manufacturer", "packer", "thickness", "circumference_mm",
                     "circumference_inches", "weight", "standard_size_on_label"} and source in {
            "category_default", "ai_suggested", "ai_detected",
        }:
            gaps.append(key)
    return gaps


def channel_completeness(marketplace, product, settings, values, *, row=None, content=None):
    """Marketplace-aware issues for one export row after template cells are resolved."""
    attrs = _attrs_map(product)
    verified = listing_copy_fallbacks(_verified(attrs), content)
    verified.update(product.get("variant") or {})
    verified.update({key: value for key, value in values.items() if value not in (None, "")})
    # Prefer numeric thickness without unit suffix for downstream Excel rules.
    number, unit = parse_measured(verified.get("thickness"))
    if number is not None and unit and isinstance(verified.get("thickness"), str):
        verified["thickness"] = number
        if not verified.get("product_dimension_unit"):
            verified["product_dimension_unit"] = unit

    sku = product.get("sku", "")
    findings = []
    mapped = {_label_key(field["label"]): field for field in settings.get("fields", []) if field.get("label")}

    def mapped_target(*alias_sets):
        for aliases in alias_sets:
            for key, field in mapped.items():
                if key in aliases and field.get("target"):
                    return field
        return None

    stock_field = mapped_target(STOCK_ALIASES)
    stock = verified.get("stock")
    if stock_field:
        if stock in (None, ""):
            findings.append(_issue(
                "critical", sku, stock_field["label"],
                "Verify stock before export — zero/blank inventory makes listings inactive on marketplaces.",
                stock_field.get("target"), row,
            ))
        else:
            try:
                quantity = int(float(stock))
            except (TypeError, ValueError):
                quantity = None
            minimum = MIN_STOCK.get(marketplace, 1)
            soft = SOFT_MIN_STOCK.get(marketplace)
            if quantity is not None and quantity <= 0:
                findings.append(_issue(
                    "critical", sku, stock_field["label"],
                    "Stock is 0 — marketplace listings stay inactive until inventory is available.",
                    stock_field.get("target"), row,
                ))
            elif quantity is not None and quantity < minimum:
                findings.append(_issue(
                    "critical", sku, stock_field["label"],
                    f"{marketplace.replace('_', ' ').title()} needs at least {minimum} units in stock before upload.",
                    stock_field.get("target"), row,
                ))
            elif soft and quantity is not None and quantity < soft:
                findings.append(_issue(
                    "warning", sku, stock_field["label"],
                    f"Flipkart/Shopsy Seller Hub often expects around {soft} packs for visibility — confirm portal minimum.",
                    stock_field.get("target"), row,
                ))

    for aliases, key, label, level in (
        (HSN_ALIASES, "hsn", "Enter a verified HSN code for tax compliance.", "critical"),
        (GST_ALIASES, "gst", "Enter a verified GST % for this listing.", "critical"),
        (DESCRIPTION_ALIASES, "description", "Add a product description before export.", "critical"),
        (KEYWORD_ALIASES, "search_keywords", "Add search keywords or feature bullets before export.", "warning"),
        (THICKNESS_ALIASES, "thickness", "Verify product thickness in mm for size-sensitive jewellery QC.", "warning"),
        (PACK_ALIASES, "pack_quantity", "Confirm pack / net quantity for this SKU (combo vs single).", "warning"),
        (PRICE_ALIASES, "selling_price", "Enter a verified selling price for this marketplace row.", "critical"),
        (MRP_ALIASES, "mrp", "Enter a verified MRP for this marketplace row.", "critical"),
        (MANUFACTURER_ALIASES, "manufacturer", "Confirm manufacturer details from invoice/label evidence.", "warning"),
        (PACKER_ALIASES, "packer", "Confirm packer details from invoice/label evidence.", "warning"),
    ):
        field = mapped_target(aliases)
        if not field:
            continue
        target = field.get("target") or key
        value = verified.get(target)
        if value in (None, "") and key == "pack_quantity":
            value = verified.get("net_quantity_count")
        if value in (None, ""):
            severity = "critical" if field.get("required") or key in {
                "hsn", "gst", "description", "selling_price", "mrp",
            } else level
            findings.append(_issue(severity, sku, field["label"], label, target, row))
        elif key == "hsn" and not hsn_valid(value):
            findings.append(_issue(
                "critical", sku, field["label"],
                "HSN must be 4, 6, or 8 digits.", target, row,
            ))

    mrp = verified.get("mrp")
    selling = verified.get("selling_price")
    if mrp not in (None, "") and selling not in (None, ""):
        try:
            if float(selling) > float(mrp):
                findings.append(_issue(
                    "critical", sku, "Selling price",
                    "Selling price must be at or below MRP.", "selling_price", row,
                ))
        except (TypeError, ValueError):
            pass

    unit_field = mapped_target(UNIT_ALIASES)
    unit_message = unit_consistent(verified)
    if unit_message:
        column = unit_field["label"] if unit_field else "Dimension unit"
        level = "critical" if "cm values are frequently rejected" in unit_message or "includes unit" in unit_message else "warning"
        findings.append(_issue(level, sku, column, unit_message,
                               unit_field.get("target") if unit_field else "product_dimension_unit", row))

    type_message = jewellery_type_ok(verified, marketplace)
    if type_message:
        type_field = next((field for field in settings.get("fields", [])
                           if field.get("target") == "jewellery_type"), None)
        findings.append(_issue(
            "critical" if "thickness" in type_message or "vague" in type_message else "warning",
            sku, type_field["label"] if type_field else "Jewellery type", type_message,
            "jewellery_type", row,
        ))

    category_message = category_mismatch(product, verified)
    if category_message:
        findings.append(_issue("critical", sku, "Category", category_message, "jewellery_type", row))

    image_message = image_title_mismatch(verified)
    if image_message:
        findings.append(_issue("warning", sku, "Images / title", image_message, "name", row))

    pack_message = pack_confusion(verified, product)
    if pack_message:
        findings.append(_issue("warning", sku, "Pack", pack_message, "pack_quantity", row))

    images = [verified.get(f"image_{index}") for index in range(1, 9)]
    image_count = sum(1 for link in images if link)
    if marketplace in {"flipkart", "meesho", "myntra"} and image_count < 2:
        image_targets = [field for field in settings.get("fields", [])
                         if str(field.get("target", "")).startswith("image_")]
        if image_targets:
            findings.append(_issue(
                "warning", sku, image_targets[0]["label"],
                "Upload at least two HTTPS product images that match the title and pack before QC.",
                image_targets[0].get("target"), row,
            ))

    for key in evidence_gaps(attrs, verified):
        findings.append(_issue(
            "warning", sku, key,
            f"Verify {key.replace('_', ' ')} against invoice/label/scale evidence before marketplace QC.",
            key, row,
        ))

    if marketplace in {"flipkart", "meesho"}:
        findings.append(_issue(
            "info", sku, "Listing quality",
            INFO_MESSAGES["order_history"], None, row,
        ))

    return findings


def apply_fallbacks_to_row(settings, verified, row, content=None):
    """Write description/keyword fallbacks into mapped template columns when still blank."""
    filled = listing_copy_fallbacks(verified, content)
    number, unit = parse_measured(filled.get("thickness"))
    if number is not None:
        filled["thickness"] = number
        if unit and not filled.get("product_dimension_unit"):
            filled["product_dimension_unit"] = unit
    for field in settings.get("fields", []):
        target = field.get("target")
        column = field.get("column")
        if not target or not column:
            continue
        if column in row and row[column] not in (None, ""):
            continue
        value = filled.get(target)
        if value in (None, "") and target == "pack_quantity":
            value = filled.get("net_quantity_count")
        if value not in (None, ""):
            row[column] = value
    return row


def product_channel_readiness(product, *, marketplaces=("flipkart", "meesho"), stock_floors=None):
    """Pre-template Go Live blockers from master product attrs (price/stock/HSN/GST/parties)."""
    attrs = _attrs_map(product)
    values = {}
    for key, record in attrs.items():
        if isinstance(record, dict) and record.get("value") not in (None, "") and record.get("status") in {
            "verified", "ai_suggested", "ai_detected", "needs_review",
        }:
            values[key] = record["value"]
    values.update(product.get("variant") or {})
    sku = product.get("sku", "")
    floors = stock_floors or {}
    result = {}
    for market in marketplaces:
        issues = []
        minimum = max(MIN_STOCK.get(market, 1), int(floors.get(market) or 0) or MIN_STOCK.get(market, 1))
        soft = SOFT_MIN_STOCK.get(market)

        def need(key, message, level="critical"):
            if values.get(key) in (None, ""):
                issues.append(_issue(level, sku, key.replace("_", " ").title(), message, key))

        need("selling_price", "Pehle selling price daalo — marketplace file ke liye zaroori hai.")
        need("mrp", "Pehle MRP daalo — selling price se kam nahi hona chahiye.")
        need("hsn", "HSN code verify karo (invoice / CA).")
        need("gst", "GST % verify karo.")
        need("description", "Product description add karo.")
        need("manufacturer", "Manufacturer name set karo (Workspace defaults se auto-fill hota hai).")
        stock = values.get("stock")
        if stock in (None, ""):
            issues.append(_issue(
                "critical", sku, "Stock",
                f"Stock daalo (kam se kam {minimum} for {market.replace('_', ' ').title()}).",
                "stock",
            ))
        else:
            try:
                quantity = int(float(stock))
            except (TypeError, ValueError):
                quantity = None
            if quantity is not None and quantity < minimum:
                issues.append(_issue(
                    "critical", sku, "Stock",
                    f"{market.replace('_', ' ').title()} upload ke liye kam se kam {minimum} units chahiye.",
                    "stock",
                ))
            elif soft and quantity is not None and quantity < soft:
                issues.append(_issue(
                    "warning", sku, "Stock",
                    f"Flipkart often expects around {soft} packs — confirm portal minimum.",
                    "stock",
                ))
        if values.get("mrp") not in (None, "") and values.get("selling_price") not in (None, ""):
            try:
                if float(values["selling_price"]) > float(values["mrp"]):
                    issues.append(_issue(
                        "critical", sku, "Selling Price",
                        "Selling price MRP se zyada nahi ho sakti.",
                        "selling_price",
                    ))
            except (TypeError, ValueError):
                pass
        critical = [item for item in issues if item["level"] == "critical"]
        result[market] = {
            "ready": not critical,
            "issues": issues,
            "critical": critical,
            "label": "Ready" if not critical else f"{len(critical)} blocker" + ("s" if len(critical) != 1 else ""),
        }
    return result
