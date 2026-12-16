import json
import math
import os
import re
from datetime import UTC, datetime
from pathlib import Path

SKU = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,79}$")
FIELD_ID = re.compile(r"^[a-z][a-z0-9_]{0,63}$")
MEDIA_SKU = re.compile(
    r"(?i)(?:whatsapp|screenshot|screen[\s_-]?shot|\bimg[_\s-]?\d|\bdsc\d|\bpxl_|\bvid_|"
    r"camera[\s_-]?roll|photo[\s_-]?\d{2,}|\bat\s+\d{1,2}[.:]\d{2})"
)


def is_media_filename_sku(value):
    """True when a SKU looks like a phone/camera dump name instead of a catalogue code."""
    if not isinstance(value, str):
        return False
    text = value.strip()
    if not text:
        return False
    if MEDIA_SKU.search(text):
        return True
    if " " in text and re.search(r"\d{4}[-_/]\d{1,2}[-_/]\d{1,2}", text):
        return True
    if len(text) > 48 and " " in text:
        return True
    return False


def next_catalogue_sku(exists):
    """Allocate SKU-XXXXXXXX style codes; exists(sku) -> bool."""
    from .db import uid
    for _ in range(20):
        candidate = "SKU-" + uid()[:10].upper()
        if not exists(candidate):
            return candidate
    return "SKU-" + uid().upper()
COMMON = {
    "name": {"required": True},
    "short_description": {},
    "description": {},
    "brand": {},
    "colour": {},
    "material": {},
    "metal": {},
    "quality": {},
    "style": {},
    "gender": {},
    "size": {},
    "length": {},
    "care_instructions": {},
    "package_contents": {},
    "search_keywords": {},
    "thickness": {"type": "number", "unit": "mm", "min": 0, "manual": True},
    "pack_quantity": {"type": "integer", "min": 1, "manual": True},
    "hsn": {},
    "country_of_origin": {
        "options": [
            "India", "China", "Bangladesh", "Vietnam", "Turkey", "Italy", "Thailand", "Indonesia", "Other",
        ],
    },
    "occasion": {
        "options": [
            "Casual", "Everyday", "Formal", "Party", "Festive", "Wedding", "Sports", "Travel", "Workwear",
            "Bridal", "Ethnic", "Ethnic Casual", "Ethnic Party", "Western Casual", "Western Party",
        ],
    },
    "product_height": {"manual": True},
    "product_width": {"manual": True},
    "gtin": {"manual": True},
    "gst": {"manual": True, "type": "number", "min": 0, "max": 100},
    "mrp": {"manual": True, "type": "number", "min": 0},
    "selling_price": {"manual": True, "type": "number", "min": 0},
    "cost_price": {"manual": True, "type": "number", "min": 0},
    "stock": {"manual": True, "type": "integer", "min": 0},
    "manufacturer": {"manual": True},
    "manufacturer_address": {"manual": True},
    "manufacturer_pincode": {"manual": True},
    "packer": {"manual": True},
    "packer_address": {"manual": True},
    "packer_pincode": {"manual": True},
    "importer": {"manual": True},
    "importer_address": {"manual": True},
    "importer_pincode": {"manual": True},
    "generic_name": {"manual": True},
    "net_quantity_count": {"manual": True, "type": "integer", "min": 1},
    "warranty": {"manual": True},
    "compliance": {"manual": True},
    "weight": {},
    "dimensions": {"manual": True},
    "model_number": {"manual": True},
    "parent_sku": {"manual": True},
    "image_urls": {"manual": True},
}
AI_SAFE_FIELDS = frozenset({
    "name", "short_description", "description", "brand", "colour", "material", "metal", "quality",
    "style", "gender", "size", "length", "occasion", "care_instructions", "package_contents",
    "search_keywords", "thickness", "hsn", "country_of_origin", "weight", "pattern", "fit", "rise",
    "denim_wash", "sleeve_length", "collar_type", "jewellery_type", "plating", "stone_type", "finish",
    "purity", "shoe_type", "closure", "size_system", "strap_type", "form_factor", "connectivity",
    "accessory_type", "utensil_type", "furniture_type", "shape", "decor_type", "product_form", "shade",
    "toy_type", "sport", "equipment_type", "tool_type", "weave", "fabric", "age_group", "animal_type",
    "paper_size",
})
ACCEPTED = {"verified", "ai_detected", "ai_suggested", "needs_review", "conflict", "missing", "not_applicable"}


class Invalid(ValueError):
    pass


def now():
    return datetime.now(UTC).isoformat(timespec="seconds")


def normalized(value):
    return re.sub(r"[^a-z0-9]", "", value.lower()) if isinstance(value, str) else ""


def taxonomy():
    path = os.getenv("SELLER_AI_TAXONOMY") or Path(__file__).with_name("taxonomy.json")
    with open(path, encoding="utf-8") as stream:
        return json.load(stream)


def category_for(value, categories):
    token = normalized(value).removesuffix("fillthis")
    if token.startswith("shopsy"):
        token = token.removeprefix("shopsy")
    if not token:
        return "other"
    for key, category in categories.items():
        if token in {normalized(item) for item in [key, category["label"], *category["aliases"]]}:
            return key
    return "other"


def definitions(category, categories):
    return COMMON | categories[category]["fields"]


def clean(value, spec):
    if value is None or value == "":
        return None
    kind = spec.get("type", "text")
    if kind in {"integer", "number"}:
        try:
            if isinstance(value, bool):
                raise ValueError
            number = float(value)
            if not math.isfinite(number) or (kind == "integer" and not number.is_integer()):
                raise ValueError
        except (ValueError, TypeError, OverflowError):
            raise Invalid(f"Enter a valid {kind}.") from None
        if not spec.get("min", -math.inf) <= number <= spec.get("max", math.inf):
            raise Invalid("Value is outside the permitted range.")
        return int(number) if kind == "integer" else number
    if not isinstance(value, str) or len(value) > 4000 or "\0" in value:
        raise Invalid("Enter text up to 4,000 characters.")
    value = value.strip()
    if value and spec.get("options") and value not in spec["options"]:
        raise Invalid("Select an available option.")
    return value or None


def attribute(value, spec, source, status, confidence=None, evidence=None):
    return {
        "value": value, "type": spec.get("type", "text"), "source": source,
        "status": status, "confidence": confidence, "evidence": evidence, "updated_at": now(),
    }


def missing(attrs, specs):
    def is_required(spec):
        condition = spec.get("required_if")
        if condition:
            controller = attrs.get(condition["field"], {})
            return spec.get("required") or (
                controller.get("status") == "verified" and controller.get("value") == condition["equals"]
            )
        return spec.get("required")

    return [key for key, spec in specs.items() if is_required(spec) and (
        key not in attrs or attrs[key]["value"] is None or attrs[key]["status"] != "verified"
    )]


# Kept through Approve so 1-click exports don't lose workspace / regulatory fills.
APPROVE_KEEP_DEFAULTS = frozenset({
    "brand", "manufacturer", "manufacturer_address", "manufacturer_pincode",
    "packer", "packer_address", "packer_pincode", "country_of_origin",
    "hsn", "gst", "generic_name", "care_instructions", "package_contents",
    "quality", "material", "occasion", "style", "gender", "stock",
    "selling_price", "mrp", "cost_price", "image_urls", "short_description",
    "description", "search_keywords", "jewellery_type", "colour", "name",
})


def attrs_for_approval(attrs, specs):
    """Keep verified fields plus safe workspace/category defaults needed for marketplace files."""
    kept = {}
    for key, record in (attrs or {}).items():
        if key not in specs or not isinstance(record, dict):
            continue
        if record.get("value") in (None, ""):
            continue
        status = record.get("status")
        source = record.get("source")
        if status == "verified":
            kept[key] = record
        elif key in APPROVE_KEEP_DEFAULTS and source in {
            "category_default", "workspace_default", "upload", "mapping_memory",
        } and status in {"ai_suggested", "verified", "needs_review"}:
            kept[key] = {**record, "status": "verified", "source": source or "category_default"}
        elif key in APPROVE_KEEP_DEFAULTS and status in {"ai_suggested", "needs_review", "ai_detected"} and source in {
            "seller", "ai", "photo", "enrichment",
        }:
            # Commercial / regulatory fills the seller already accepted in studio — don't strip on Approve.
            kept[key] = {**record, "status": "verified", "source": source or "seller"}
    return kept


def approval_issues(category, attrs, specs):
    prepared = attrs_for_approval(attrs, specs)
    fields = {"category": "Choose the product category."} if category == "other" else {}
    fields.update({key: "Verify this required field." for key in missing(prepared, specs)})
    fields.update({key: "Resolve or clear this conflicting value." for key, record in attrs.items()
                   if key in specs and record["status"] == "conflict"})
    return fields


def validate_approval(category, attrs, specs):
    issues = approval_issues(category, attrs, specs)
    if issues:
        raise Invalid("Review these fields before approval: " + ", ".join(issues) + ".")
    values = {key: clean(record["value"], specs[key]) for key, record in attrs.items()
              if key in specs and record["status"] == "verified"}
    if values.get("gtin"):
        gtin = values["gtin"]
        if not gtin.isascii() or not gtin.isdigit() or len(gtin) not in {8, 12, 13, 14} or (
            sum(int(n) * (1 if i % 2 == 0 else 3) for i, n in enumerate(reversed(gtin))) % 10
        ):
            raise Invalid("Enter a valid GTIN or clear the field.")
    if values.get("mrp") is not None and values.get("selling_price") is not None and values["selling_price"] > values["mrp"]:
        raise Invalid("Selling price must be at or below MRP.")
    if values.get("hsn"):
        digits = re.sub(r"\D", "", str(values["hsn"]))
        if len(digits) not in {4, 6, 8}:
            raise Invalid("Enter an HSN code with 4, 6, or 8 digits.")
