"""Portal category / subcategory paths for one-click marketplace mapping.

Checked against Flipkart, Meesho, Myntra and Amazon India listing trees used for
Vidyora jewellery and décor. Sellers still confirm the leaf in their live template.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

from .catalogue import normalized
from .marketplaces import MARKETPLACES

REGISTRY_PATH = Path(__file__).with_name("marketplace_categories.json")


@lru_cache(maxsize=1)
def registry():
    with open(REGISTRY_PATH, encoding="utf-8") as stream:
        return json.load(stream)


def _attr_value(attrs, key):
    if not attrs:
        return ""
    record = attrs.get(key)
    if isinstance(record, dict):
        value = record.get("value")
    else:
        value = record
    return str(value or "").strip()


def _context(attrs):
    parts = [
        _attr_value(attrs, key)
        for key in (
            "name", "short_description", "description", "jewellery_type", "decor_type",
            "package_contents", "generic_name", "material",
        )
    ]
    return " ".join(part for part in parts if part).casefold()


def _match_cues(entry, attrs):
    cues = entry.get("cues") or {}
    blob = _context(attrs)
    if not blob or not cues:
        return None
    for pattern, mapping in cues.items():
        if re.search(pattern, blob, flags=re.IGNORECASE):
            return mapping
    return None


def resolve(master_category, marketplace, attrs=None):
    """Return portal category path for one master product on one marketplace."""
    if marketplace not in MARKETPLACES:
        return None
    tree = registry().get(master_category) or registry().get("other")
    if not tree:
        return None
    attrs = attrs or {}
    cue_hit = _match_cues(tree, attrs)
    if cue_hit and marketplace in cue_hit:
        row = dict(cue_hit[marketplace])
        row.update(master_category=master_category, marketplace=marketplace, source="cue")
        return row
    jewellery_type = _attr_value(attrs, "jewellery_type")
    by_type = (tree.get("by_jewellery_type") or {}).get(jewellery_type) or {}
    if marketplace in by_type:
        row = dict(by_type[marketplace])
        row.update(master_category=master_category, marketplace=marketplace, source="jewellery_type")
        return row
    default = (tree.get("default") or {}).get(marketplace)
    if not default:
        return None
    row = dict(default)
    row.update(master_category=master_category, marketplace=marketplace, source="default")
    return row


def path_label(entry):
    if not entry:
        return ""
    path = entry.get("path") or []
    if path:
        return " › ".join(str(part) for part in path if part)
    parts = [entry.get("category"), entry.get("subcategory")]
    return " › ".join(part for part in parts if part)


def for_product(master_category, attrs=None):
    """All marketplaces for one product — used by launch hub / studio."""
    result = {}
    for market in MARKETPLACES:
        entry = resolve(master_category, market, attrs)
        if entry:
            result[market] = entry | {"path_label": path_label(entry)}
    return result


def suggest_category_label(master_category, marketplace, attrs=None, current=""):
    """Prefer an explicit seller label; otherwise use the registry leaf."""
    text = (current or "").strip()
    if text:
        return text
    entry = resolve(master_category, marketplace, attrs)
    return (entry or {}).get("category_label") or ""


def export_values(master_category, marketplace, attrs=None, fallback_label=""):
    """Synthetic export fields injected into listing rows."""
    entry = resolve(master_category, marketplace, attrs) or {}
    label = suggest_category_label(master_category, marketplace, attrs, fallback_label)
    return {
        "category": label,
        "portal_category": entry.get("category") or "",
        "portal_subcategory": entry.get("subcategory") or "",
        "portal_path": path_label(entry),
        "amazon_product_type": entry.get("product_type") or "",
    }


def catalog_summary():
    """Compact registry for the workspace API / UI."""
    summary = {}
    for master, tree in registry().items():
        summary[master] = {
            "defaults": {
                market: {
                    "category": row.get("category"),
                    "subcategory": row.get("subcategory"),
                    "category_label": row.get("category_label"),
                    "path": row.get("path") or [],
                    "path_label": path_label(row),
                    "product_type": row.get("product_type"),
                }
                for market, row in (tree.get("default") or {}).items()
                if market in MARKETPLACES
            },
            "jewellery_types": sorted((tree.get("by_jewellery_type") or {}).keys()),
        }
    return summary


def matches_template_label(entry, template_label):
    """Score helper — does a template name look like this portal leaf?"""
    if not entry or not template_label:
        return 0
    token = normalized(template_label)
    score = 0
    for value in (entry.get("category_label"), entry.get("subcategory"), entry.get("category")):
        if value and normalized(value) in token:
            score += 20
    for part in entry.get("path") or []:
        if part and normalized(part) in token:
            score += 8
    return score
