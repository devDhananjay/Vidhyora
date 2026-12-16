"""Category defaults and clarifying questions after AI analysis."""
import re

from .catalogue import attribute, definitions

COUNTRY_OPTIONS = (
    "India", "China", "Bangladesh", "Vietnam", "Turkey", "Italy", "Thailand", "Indonesia", "Other",
)

OCCASION_OPTIONS = (
    "Casual", "Everyday", "Formal", "Party", "Festive", "Wedding", "Sports", "Travel", "Workwear",
)

CARE_BY_CATEGORY = {
    "shirt": "Machine wash cold with like colours. Do not bleach. Tumble dry low. Warm iron if needed.",
    "jeans": "Machine wash inside out in cold water. Do not bleach. Tumble dry low. Warm iron if needed.",
    "saree": "Dry clean preferred. Store folded away from moisture and direct sunlight.",
    "kids_clothing": "Machine wash cold. Do not bleach. Tumble dry low. Warm iron if needed.",
    "jewellery": "Keep dry. Avoid perfume, lotions and chemicals. Wipe with a soft cloth and store separately.",
    "footwear": "Wipe with a clean dry cloth. Air dry away from direct heat. Do not machine wash unless labelled.",
    "bags": "Wipe with a damp cloth. Air dry. Avoid soaking and harsh cleaners.",
    "beauty": "Store in a cool, dry place away from direct sunlight. Use before the expiry date.",
    "home_decor": "Dust gently with a soft dry cloth. Keep away from moisture and direct sunlight. Do not wash or soak.",
    "furniture": "Wipe with a soft dry cloth. Avoid harsh cleaners and standing water.",
    "kitchenware": "Hand wash with mild soap. Dry thoroughly before storage.",
    "other": "Handle with care. Keep dry and away from direct sunlight unless labelled washable.",
}

# India GST / HSN defaults for marketplace listings (seller must still verify against invoice / CA).
# Fashion imitation jewellery → 7117; embroidered latkan/applique motifs → 5810; décor → 9701.
REGULATORY_BY_CATEGORY = {
    "jewellery": {"hsn": "71179090", "gst": 3, "label": "imitation / fashion jewellery (HSN 7117)"},
    "home_decor": {"hsn": "97019000", "gst": 5, "label": "handicraft / artistic decorative article (HSN 9701)"},
    "furniture": {"hsn": "94036000", "gst": 18, "label": "wooden furniture"},
    "kitchenware": {"hsn": "39241090", "gst": 18, "label": "kitchen / tableware of plastics"},
    "shirt": {"hsn": "61091000", "gst": 5, "label": "knitted apparel (confirm chapter by fabric)"},
    "saree": {"hsn": "50072010", "gst": 5, "label": "silk / woven saree (confirm fibre chapter)"},
    "jeans": {"hsn": "62034200", "gst": 12, "label": "men's / boys' denim trousers (confirm)"},
    "kids_clothing": {"hsn": "61112000", "gst": 5, "label": "babies' garments"},
    "footwear": {"hsn": "64041990", "gst": 18, "label": "footwear"},
    "bags": {"hsn": "42022290", "gst": 18, "label": "handbags / similar"},
    "beauty": {"hsn": "33049990", "gst": 18, "label": "beauty / skincare preparation"},
    "headphones": {"hsn": "85183000", "gst": 18, "label": "headphones / earphones"},
    "mobile_accessories": {"hsn": "39269099", "gst": 18, "label": "plastic mobile accessory"},
    "toys": {"hsn": "95030099", "gst": 12, "label": "toys / games"},
    "sports": {"hsn": "95069190", "gst": 12, "label": "sports / fitness article"},
    "other": {"hsn": "97019000", "gst": 5, "label": "handmade decorative / unclassified handicraft"},
}

# Product-cue overrides when category alone is too broad (Flipkart latkan / applique QC).
REGULATORY_EMBROIDERY = {
    "hsn": "58109290", "gst": 5,
    "label": "embroidery in the piece / motifs — latkan, applique, sew-on leaves (HSN 5810)",
}
REGULATORY_ARTIFICIAL_FOLIAGE = {
    "hsn": "67021090", "gst": 18,
    "label": "artificial flowers / foliage / garlands (HSN 6702)",
}
REGULATORY_APPAREL = {
    "hsn": "62044990", "gst": 5,
    "label": "women's apparel (confirm fibre / chapter)",
}

HSN_CHIPS = {
    "jewellery": ("71179090", "71171900", "71179010", "58109290"),
    "home_decor": ("97019000", "58109290", "67021090", "44219990"),
    "other": ("97019000", "58109290", "71179090", "62044990"),
    "shirt": ("61091000", "61099090", "62052000"),
    "saree": ("50072010", "54075200", "52085190"),
    "jeans": ("62034200", "62046200"),
    "kids_clothing": ("61112000", "62092000"),
    "footwear": ("64041990", "64039990"),
    "bags": ("42022290", "42029200"),
    "furniture": ("94036000", "94033090"),
    "kitchenware": ("39241090", "73239390"),
    "beauty": ("33049990", "33059090"),
    "headphones": ("85183000", "85182100"),
    "mobile_accessories": ("39269099", "85044030"),
    "toys": ("95030099", "95049090"),
    "sports": ("95069190", "95069990"),
}

PACKAGE_BY_JEWELLERY = {
    "Jewellery Set": "1 pair earrings, 1 maang tikka",
    "Earrings": "1 pair earrings",
    "Ring": "1 ring",
    "Necklace": "1 necklace",
    "Pendant": "1 pendant with chain (if included)",
    "Bracelet": "1 bracelet",
    "Bangle": "1 bangle",
    "Chain": "1 chain",
    "Anklet": "1 anklet",
    "Nose Pin": "1 nose pin",
    "Mangalsutra": "1 mangalsutra",
    "Brooch": "1 brooch / decorative pin as shown",
    "Hair Accessory": "1 hair accessory as shown",
    "Toe Ring": "1 toe ring",
}

COMPLIANCE_BY_CATEGORY = {
    "jewellery": (
        "Fashion / imitation jewellery. No precious-metal hallmark claimed unless separately declared. "
        "Confirm manufacturer, packer and country of origin before marketplace upload."
    ),
    "home_decor": (
        "Handmade decorative article for indoor décor / ceremony use. Not a food-contact or electrical product. "
        "Confirm manufacturer details before marketplace upload."
    ),
    "other": (
        "Handmade product. Confirm applicable compliance marks, manufacturer and packer before marketplace upload."
    ),
    "shirt": "Apparel. Confirm fibre composition and care label before marketplace upload.",
    "saree": "Apparel / saree. Confirm fibre composition before marketplace upload.",
}

OCCASION_BY_CATEGORY = {
    "shirt": "Casual",
    "jeans": "Casual",
    "saree": "Festive",
    "kids_clothing": "Everyday",
    "jewellery": "Everyday",
    "footwear": "Casual",
    "bags": "Everyday",
    "beauty": "Everyday",
    "sports": "Sports",
}

STYLE_BY_CATEGORY = {
    "shirt": "Casual",
    "jeans": "Casual",
    "saree": "Traditional",
    "kids_clothing": "Casual",
    "jewellery": "Everyday",
    "footwear": "Casual",
    "bags": "Everyday",
}

SIZE_CHART = {
    "shirt": ["XS", "S", "M", "L", "XL", "XXL", "XXXL"],
    "jeans": ["28", "30", "32", "34", "36", "38", "40"],
    "kids_clothing": ["0-6 M", "6-12 M", "1-2 Y", "2-3 Y", "3-4 Y", "4-5 Y", "5-6 Y"],
    "footwear": ["UK 5", "UK 6", "UK 7", "UK 8", "UK 9", "UK 10", "UK 11"],
    "jewellery": ["Free size", "Adjustable", "16", "17", "18", "19", "20"],
}

WEIGHT_CHIPS = {
    "jewellery": ["5 g", "10 g", "15 g", "20 g", "30 g", "50 g", "100 g"],
    "shirt": ["150 g", "200 g", "250 g", "300 g"],
    "jeans": ["400 g", "500 g", "600 g", "700 g"],
    "footwear": ["300 g", "400 g", "500 g", "700 g", "1 kg"],
    "bags": ["200 g", "400 g", "600 g", "1 kg"],
}

MATERIAL_CHIPS = {
    "jewellery": ["Alloy", "Brass", "Copper", "Fabric flowers", "Beads", "Plastic", "Mixed media"],
    "shirt": ["Cotton", "Cotton blend", "Polyester", "Linen", "Rayon"],
    "jeans": ["Denim", "Cotton denim", "Stretch denim"],
    "saree": ["Silk", "Silk blend", "Cotton", "Georgette", "Chiffon", "Crepe"],
    "footwear": ["Synthetic", "Leather", "PU", "Mesh", "Canvas"],
    "bags": ["Synthetic", "PU", "Canvas", "Fabric", "Leather"],
    "home_decor": ["Yarn pom-poms", "Fabric", "Wood", "Mixed media", "Paper craft"],
    "other": ["Handmade mixed media", "Fabric", "Wood", "Yarn", "Alloy"],
}

QUALITY_CHIPS = {
    "jewellery": ["Fashion", "Premium fashion", "Handmade", "Oxidised", "Lightweight"],
    "shirt": ["Regular", "Premium", "Soft handfeel"],
    "jeans": ["Regular", "Premium", "Stretch"],
    "saree": ["Regular", "Premium", "Handloom"],
    "home_decor": ["Handmade", "Artisan", "Festive décor"],
    "other": ["Handmade", "Artisan", "Regular"],
}

STYLE_CHIPS = {
    "jewellery": ["Floral", "Traditional", "Contemporary", "Statement", "Minimal", "Temple"],
    "shirt": ["Casual", "Formal", "Party", "Sports"],
    "jeans": ["Casual", "Streetwear", "Classic"],
    "saree": ["Traditional", "Festive", "Contemporary"],
}

GST_CHIPS = (0, 3, 5, 12, 18)

GENERIC_NAME_BY_CATEGORY = {
    "jewellery": "Fashion jewellery",
    "shirt": "Apparel",
    "jeans": "Denim apparel",
    "saree": "Saree",
    "kids_clothing": "Kids apparel",
    "footwear": "Footwear",
    "bags": "Bag",
    "headphones": "Audio accessory",
    "mobile_phone": "Mobile phone",
    "mobile_accessories": "Mobile accessory",
    "kitchenware": "Kitchenware",
    "furniture": "Furniture",
    "home_decor": "Home decor",
    "beauty": "Beauty product",
    "wellness": "Health and wellness product",
    "toys": "Toy",
    "sports": "Sports equipment",
    "automotive": "Automotive accessory",
    "office": "Stationery",
    "grocery": "Packaged grocery",
    "pets": "Pet supply",
    "tools": "Hand tool",
}

OCCASION_HINTS = (
    (("haldi", "mehendi", "mehndi", "wedding", "bridal", "shaadi", "bride"), "Wedding"),
    (("sangeet", "festive", "diwali", "navratri", "wedding guest"), "Festive"),
    (("party", "cocktail", "evening"), "Party"),
    (("office", "work", "formal"), "Workwear"),
    (("sport", "gym", "running", "athletic"), "Sports"),
    (("travel", "vacation"), "Travel"),
    (("casual", "everyday", "daily"), "Casual"),
)

STYLE_HINTS = (
    (("floral", "flower", "haldi", "mehendi", "mehndi"), "Floral"),
    (("temple", "kundan", "polki", "jadau"), "Traditional"),
    (("minimal", "sleek", "simple"), "Minimal"),
    (("statement", "oversized", "chunky"), "Statement"),
    (("contemporary", "modern"), "Contemporary"),
)


def _empty(attrs, key):
    record = attrs.get(key)
    return not record or record.get("value") in (None, "")


def strip_image_suggestions(attrs):
    """Keep seller-verified values; drop AI / category defaults so a new photo set can refill fields."""
    kept = {}
    for key, record in (attrs or {}).items():
        if not isinstance(record, dict):
            continue
        status = record.get("status")
        source = record.get("source")
        if status == "verified" or source == "seller":
            kept[key] = record
    return kept


def _blob(attrs, *keys):
    parts = []
    for key in keys:
        value = (attrs.get(key) or {}).get("value")
        if value not in (None, ""):
            parts.append(str(value))
    return " ".join(parts).casefold()


def _hint(text, rules):
    for needles, value in rules:
        if any(needle in text for needle in needles):
            return value
    return None


EVIDENCE_FIELDS = frozenset({
    "brand", "material", "metal", "purity", "plating", "stone_type", "size", "length", "weight",
    "hsn", "gst", "country_of_origin", "manufacturer", "packer", "importer", "net_quantity_count",
    "package_contents", "warranty", "compliance", "ring_size", "circumference_mm",
    "circumference_inches", "standard_size_on_label", "product_diameter", "dimensions",
    "thickness", "pack_quantity", "product_height", "product_width",
})


def _embellishment_cues(context):
    return any(token in context for token in (
        "decorative leaf", "decorative leaves", "applique", "appliqué", "latkan", "latkans",
        "embellishment", "to attach", "for attaching", "lagane", "sew on", "iron on", "felt sheet",
        "embroidered leaf", "embroidered leaves",
    )) or (("leaf" in context or "leaves" in context) and any(
        token in context for token in ("lehenga", "blouse", "saree", "dupatta", "garment", "attach")
    ))


def resolve_regulatory(category, attrs=None):
    """Pick HSN/GST from category + product cues (latkan/applique vs metal jewellery, etc.)."""
    attrs = attrs or {}
    context = _blob(
        attrs, "name", "short_description", "description", "colour", "style",
        "jewellery_type", "occasion", "pattern", "quality", "material",
        "package_contents", "generic_name", "decor_type",
    )
    jewellery_type = str((attrs.get("jewellery_type") or {}).get("value") or "").casefold()
    material = str((attrs.get("material") or {}).get("value") or "").casefold()
    handmade = any(token in context for token in ("handmade", "hand crafted", "handcraft", "artisan", "pom-pom", "pompom"))
    embellishment = _embellishment_cues(context)
    artificial_foliage = any(token in context for token in (
        "artificial flower", "artificial leaf", "artificial leaves", "plastic flower", "silk flower",
        "marigold", "genda", "garland", "toran", "bandhanwar", "floral string",
    ))
    apparel_like = (not embellishment) and any(token in context for token in (
        "lehenga", "saree", "kurta", "kurti", "dress", "gown", "shirt", "blouse", "dupatta",
    ))

    # Textile latkan / applique / sew-on leaves — even if seller parked them under jewellery/Brooch.
    if embellishment or (
        jewellery_type in {"brooch", "hair accessory", "other"}
        and any(token in material for token in ("fabric", "embroider", "thread", "felt", "cloth"))
    ):
        return REGULATORY_EMBROIDERY
    if artificial_foliage:
        return REGULATORY_ARTIFICIAL_FOLIAGE
    if category == "other":
        if apparel_like:
            return REGULATORY_APPAREL
        if handmade or any(token in context for token in (
            "pom-pom", "pompom", "yarn", "wall", "thali", "platter", "decor", "décor", "hanging",
            "mehndi", "mehendi", "haldi",
        )):
            return REGULATORY_BY_CATEGORY["other"]
        return None
    regulatory = REGULATORY_BY_CATEGORY.get(category)
    if not regulatory and handmade:
        return REGULATORY_BY_CATEGORY["other"]
    return regulatory


def hsn_choices(category, attrs=None):
    """Chips for the mapping studio — product-specific code first."""
    regulatory = resolve_regulatory(category, attrs)
    primary = (regulatory or {}).get("hsn")
    chips = list(HSN_CHIPS.get(category) or HSN_CHIPS["other"])
    if primary:
        chips = [primary, *[code for code in chips if code != primary]]
    return chips[:6]


def apply_defaults(category, attrs, categories, *, seller_name="", workspace_defaults=None):
    """Fill safe marketplace defaults without overwriting seller-verified or photo AI values.

    Soft catalogue defaults (care, occasion, style, quality, package contents, material hints)
    are suggested for review. HSN / GST follow the product cues (not only the broad category)
    and still require seller verification before approve. Manufacturer / packer default from the
    verified brand, workspace defaults pack, or workspace seller name when available.
    """
    specs = definitions(category, categories) if category in categories else {}
    filled = dict(attrs or {})
    if workspace_defaults:
        from .org_defaults import apply_to_attrs
        filled = apply_to_attrs(filled, specs, workspace_defaults)
    label = categories.get(category, {}).get("label", category)
    brand_name = str((filled.get("brand") or {}).get("value") or "").strip()
    defaults_brand = ""
    if isinstance(workspace_defaults, dict):
        defaults_brand = str(workspace_defaults.get("brand") or workspace_defaults.get("manufacturer") or "").strip()
    party_name = brand_name or defaults_brand or str(seller_name or "").strip() or "Vidyora by Vidushi"
    context = _blob(
        filled, "name", "short_description", "description", "colour", "style",
        "jewellery_type", "occasion", "pattern", "quality", "material",
        "package_contents", "generic_name",
    )
    handmade = any(token in context for token in ("handmade", "hand crafted", "handcraft", "artisan", "pom-pom", "pompom"))

    def suggest(key, value, evidence, confidence=.72, *, allow_evidence=False, replace_default=False):
        if key not in specs or value is None or value == "":
            return
        # Block inventing evidence-gated fields unless this is an explicit soft / regulatory default.
        if key in EVIDENCE_FIELDS and not allow_evidence:
            return
        prior = filled.get(key)
        if prior and prior.get("status") == "verified" and prior.get("value") not in (None, ""):
            return
        # Refresh stale category HSN/GST when the product subtype resolves to a different code.
        if (
            replace_default and prior and prior.get("source") == "category_default"
            and prior.get("status") == "ai_suggested" and prior.get("value") != value
        ):
            filled[key] = attribute(value, specs[key], "category_default", "ai_suggested", confidence, evidence)
            return
        if prior and prior.get("value") not in (None, "") and prior.get("status") in {
            "ai_detected", "ai_suggested", "needs_review", "conflict",
        }:
            return
        if not _empty(filled, key):
            return
        filled[key] = attribute(value, specs[key], "category_default", "ai_suggested", confidence, evidence)

    if category in CARE_BY_CATEGORY:
        suggest("care_instructions", CARE_BY_CATEGORY[category], f"Standard care guidance for {label}.")

    # Brand + compliance parties — marketplaces reject blank manufacturer / packer.
    # Mark workspace defaults verified so Approve / 1-click exports keep them (ai_suggested is stripped).
    def party_default(key, value, evidence, confidence=.9):
        if key not in specs or value in (None, ""):
            return
        prior = filled.get(key)
        if prior and prior.get("status") == "verified" and prior.get("value") not in (None, ""):
            return
        if prior and prior.get("source") == "seller" and prior.get("value") not in (None, ""):
            return
        if not _empty(filled, key) and prior and prior.get("source") not in {None, "category_default", "ai"}:
            return
        filled[key] = attribute(value, specs[key], "category_default", "verified", confidence, evidence)

    if party_name:
        party_default("brand", party_name,
                      "Workspace brand / seller name for marketplace listings.")
        party_default("manufacturer", party_name,
                      "Manufacturer auto-filled from brand / workspace seller — change if legal entity differs.")
        party_default("packer", party_name,
                      "Packer auto-filled from brand / workspace seller — change if a different packer applies.")
    party_default("country_of_origin", "India",
                  "Default country of origin for Vidyora India catalogue.", confidence=.88)

    occasion = _hint(context, OCCASION_HINTS) or OCCASION_BY_CATEGORY.get(category)
    if occasion:
        suggest("occasion", occasion, "Inferred from listing text and category defaults.")
    style = _hint(context, STYLE_HINTS) or STYLE_BY_CATEGORY.get(category)
    if style:
        suggest("style", style, "Inferred from product look and category defaults.")
    generic = GENERIC_NAME_BY_CATEGORY.get(category) or label
    if category == "jewellery" and (filled.get("jewellery_type") or {}).get("value"):
        generic = str(filled["jewellery_type"]["value"])
    suggest("generic_name", generic, "Generic name for marketplace compliance from the product category.")

    # Material / quality / package / compliance from category + photo text cues.
    if category == "jewellery":
        material = "Fabric flowers, alloy" if any(token in context for token in ("floral", "flower", "haldi", "mehndi", "mehendi")) else "Alloy"
        suggest("material", material, "Suggested from jewellery look and listing text.", allow_evidence=True)
        suggest("quality", "Handmade" if handmade or "floral" in context else "Fashion",
                "Quality grade from product look / handmade cues.", allow_evidence=True)
        jewellery_type = (filled.get("jewellery_type") or {}).get("value")
        package = PACKAGE_BY_JEWELLERY.get(jewellery_type) or "1 jewellery piece as shown in photos"
        suggest("package_contents", package, "Package contents from jewellery type.", allow_evidence=True)
        suggest("gender", "Women", "Fashion jewellery listings default to women unless notes say otherwise.")
        if _empty(filled, "name"):
            jewellery_type = jewellery_type or "Jewellery"
            colour = (filled.get("colour") or {}).get("value")
            title = f"{colour} {jewellery_type}".strip() if colour else jewellery_type
            if occasion in {"Wedding", "Festive"}:
                title = f"{title} for {occasion.lower()} occasions"
            suggest("name", title[:120], "Draft title from visible jewellery type and colour.")
        if _empty(filled, "short_description") and not _empty(filled, "description"):
            description = str(filled["description"]["value"])
            short = description.split(".")[0].strip()
            if short:
                suggest("short_description", short[:180], "Short listing line taken from the drafted description.")
    elif category in {"home_decor", "other"}:
        # Leaves / latkans / applique meant FOR garments — not the garment itself.
        embellishment = any(token in context for token in (
            "decorative leaf", "decorative leaves", "applique", "appliqué", "latkan", "latkans",
            "embellishment", "to attach", "for attaching", "lagane", "leaves for",
        )) or (("leaf" in context or "leaves" in context) and any(
            token in context for token in ("lehenga", "blouse", "saree", "dupatta", "garment")
        ))
        apparel_like = (not embellishment) and any(token in context for token in (
            "lehenga", "saree", "kurta", "kurti", "dress", "gown", "shirt", "blouse", "dupatta",
        ))
        if any(token in context for token in ("thali", "platter", "tray", "bowl")):
            suggest("material", "Fabric-covered base with decorative accents", "Suggested from platter / thali photos.",
                    allow_evidence=True)
            suggest("package_contents", "1 decorative platter / thali set as shown", "Ceremony platter package hint.",
                    allow_evidence=True)
            suggest("quality", "Handmade", "Handmade / artisan décor quality.", allow_evidence=True)
        elif embellishment:
            suggest("material", "Fabric / embroidered decorative leaves",
                    "Embellishment / applique for garments — not a full apparel set.", allow_evidence=True)
            suggest("package_contents",
                    "Decorative leaves / embellishment set as shown (for attaching on lehenga or blouse)",
                    "Package contents for garment applique décor.", allow_evidence=True)
            suggest("quality", "Handmade", "Handmade embellishment quality.", allow_evidence=True)
            suggest("generic_name", "Decorative leaves / applique",
                    "Generic name for garment embellishment décor.")
        elif any(token in context for token in (
            "pom-pom", "pompom", "yarn", "wall hanging", "wall sign", "wall decor", "wall décor",
            "mehndi", "mehendi", "मेंहदी",
        )) or ("wall" in context and any(token in context for token in ("haldi", "हल्दी", "sign", "hanging"))):
            suggest("material", "Yarn pom-poms on board backing", "Suggested from décor / wall-sign photos.",
                    allow_evidence=True)
            suggest("package_contents", "1 wall hanging / décor piece", "Single décor piece as shown.",
                    allow_evidence=True)
            suggest("quality", "Handmade", "Handmade / artisan décor quality.", allow_evidence=True)
        elif apparel_like:
            suggest("material", "Fabric (confirm fibre)", "Apparel-like product — confirm material before approve.",
                    allow_evidence=True)
            suggest("package_contents", "1 garment as shown in photos", "Apparel pack contents from photos.",
                    allow_evidence=True)
            suggest("quality", "Regular", "Default quality label for apparel-like listings.", allow_evidence=True)
        else:
            suggest("material", "Handmade mixed media", f"Default material hint for {label}.", allow_evidence=True)
            suggest("package_contents", "1 product as shown in photos", "Default package contents from photos.",
                    allow_evidence=True)
            suggest("quality", "Handmade" if handmade else "Regular", "Quality from product / handmade cues.",
                    allow_evidence=True)
    elif category in {"shirt", "jeans", "saree", "kids_clothing", "footwear", "bags"}:
        suggest("quality", "Regular", f"Default quality label for {label}.", allow_evidence=True)
        if category == "saree":
            suggest("package_contents", "1 saree", "Apparel pack contents.", allow_evidence=True)
        elif category in {"shirt", "jeans", "kids_clothing"}:
            suggest("package_contents", "1 garment", "Apparel pack contents.", allow_evidence=True)

    compliance = COMPLIANCE_BY_CATEGORY.get(category)
    if handmade and category not in COMPLIANCE_BY_CATEGORY:
        compliance = COMPLIANCE_BY_CATEGORY["other"]
    if compliance:
        suggest("compliance", compliance, "Compliance checklist draft for this category — verify before approve.",
                allow_evidence=True)

    regulatory = resolve_regulatory(category, filled)
    if regulatory:
        suggest(
            "hsn", regulatory["hsn"],
            f"India HSN for {regulatory['label']}. Confirm against your invoice / CA advice.",
            confidence=.7, allow_evidence=True, replace_default=True,
        )
        suggest(
            "gst", regulatory["gst"],
            f"India GST for {regulatory['label']}. Confirm current rate before listing.",
            confidence=.7, allow_evidence=True, replace_default=True,
        )

    if _empty(filled, "short_description") and not _empty(filled, "name"):
        suggest("short_description", str(filled["name"]["value"])[:180],
                "Short description drafted from the product name.")
    if _empty(filled, "description"):
        long_copy = None
        if not _empty(filled, "short_description"):
            long_copy = str(filled["short_description"]["value"]).strip()
        elif not _empty(filled, "name"):
            long_copy = str(filled["name"]["value"]).strip()
        if long_copy:
            extras = []
            for key in ("material", "colour", "style", "package_contents", "jewellery_type"):
                if not _empty(filled, key):
                    extras.append(f"{key.replace('_', ' ').title()}: {filled[key]['value']}")
            body = long_copy if not extras else f"{long_copy}\n" + "\n".join(extras)
            suggest("description", body[:4000],
                    "Product description drafted from name and verified listing facts.")

    return filled


def clarifying_questions(category, attrs, categories, *, limit=8):
    """Ask the seller when AI left important listing fields unclear."""
    if category not in categories:
        return []
    specs = definitions(category, categories)
    questions = []

    def add(key, prompt, options=None, *, force=False):
        if key not in specs or len(questions) >= limit:
            return
        if not force and not _empty(attrs, key):
            record = attrs.get(key) or {}
            confidence = record.get("confidence")
            if confidence is None:
                confidence = 1
            if record.get("status") not in {"conflict", "needs_review"} and confidence >= .55:
                return
        choices = list(options or specs[key].get("options") or ())
        if key == "size" and not choices:
            choices = list(SIZE_CHART.get(category, ()))
        if key == "weight" and not choices:
            choices = list(WEIGHT_CHIPS.get(category, ()))
        if key == "material" and not choices:
            choices = list(MATERIAL_CHIPS.get(category, ()))
        if key == "quality" and not choices:
            choices = list(QUALITY_CHIPS.get(category, ()))
        if key == "style" and not choices:
            choices = list(STYLE_CHIPS.get(category, ()))
        if key == "gst" and not choices:
            choices = [str(rate) for rate in GST_CHIPS]
        if key == "hsn" and not choices:
            choices = list(hsn_choices(category, attrs))
        if key == "country_of_origin" and not choices:
            choices = list(COUNTRY_OPTIONS)
        if key == "occasion" and not choices:
            choices = list(OCCASION_OPTIONS)
        questions.append({"key": key, "prompt": prompt, "options": choices[:12]})

    if category == "jewellery":
        subtype = attrs.get("jewellery_type", {})
        title = str(attrs.get("name", {}).get("value") or "")
        pendant_review = (subtype.get("value") == "Necklace" and subtype.get("status") != "verified"
                          and bool(re.search(r"\bpendant\b", title, flags=re.IGNORECASE)))
        embellishment = bool(re.search(
            r"latkan|applique|appliqu|felt|leaf|leaves|embellishment", title, flags=re.IGNORECASE,
        ))
        add("jewellery_type",
            "Flipkart QC often wants Brooch for decorative leaves/latkans — confirm the marketplace type."
            if embellishment else
            ("Is the main item a pendant or a complete necklace?" if pendant_review else
             "Which jewellery type matches these photos?"),
            (["Brooch", "Hair Accessory", "Other"] if embellishment else
             (["Pendant", "Necklace"] if pendant_review else specs.get("jewellery_type", {}).get("options"))),
            force=pendant_review or embellishment)
        add("name", "Confirm or refine the product name for marketplaces.")
        if (subtype.get("value") or "").casefold() == "brooch" or embellishment:
            add("thickness", "Enter thickness in mm (Flipkart/Shopsy QC rejects wrong units).", force=True)
        add("size", "Which size should we list? Pick from the size chart or type a custom size.",
            SIZE_CHART.get("jewellery"))
        add("weight", "What is the approximate product weight?", WEIGHT_CHIPS.get("jewellery"))
        add("material", "What is the base material?", MATERIAL_CHIPS.get("jewellery"))
        add("pack_quantity", "Is this a single piece or a combo pack? Enter pack quantity.")
        add("hsn", "Confirm HSN for this product (latkan/applique → 5810, metal jewellery → 7117).",
            hsn_choices(category, attrs), force=True)
        add("gst", "Confirm GST % for this listing.", [str(rate) for rate in GST_CHIPS])
        add("manufacturer", "Confirm manufacturer / brand owner name for compliance.")
        add("plating", "Any plating / finish to show on the listing?",
            specs.get("plating", {}).get("options"))
        add("brand", "Is there a brand name we should print on the listing?")
        return questions

    if category in {"home_decor", "other"}:
        add("name", "Confirm the product name — keep embellishment vs full garment clear.")
        add("package_contents", "What exactly ships (single leaf, combo pack, wall piece)?")
        add("pack_quantity", "Enter pack quantity so combo vs single is unambiguous.")
        add("hsn", "Confirm HSN for this product (embroidery/latkan → 5810, décor → 9701).",
            hsn_choices(category, attrs), force=True)
        add("gst", "Confirm GST % for this listing.", [str(rate) for rate in GST_CHIPS])
        add("weight", "What is the approximate product weight (with unit)?", WEIGHT_CHIPS.get(category))
        add("material", "What material is this made of?", MATERIAL_CHIPS.get(category))
        add("manufacturer", "Confirm manufacturer name for compliance.")
        add("country_of_origin", "Confirm country of origin.", COUNTRY_OPTIONS)
        return questions

    add("size", "Which size should we list? Pick from the size chart or type a custom size.",
        specs.get("size", {}).get("options") or SIZE_CHART.get(category))
    add("weight", "What is the approximate product weight (with unit, e.g. 450 g)?",
        WEIGHT_CHIPS.get(category))
    add("material", "What material or fabric is this made of?", MATERIAL_CHIPS.get(category))
    add("quality", "Any quality / grade label we should show?", QUALITY_CHIPS.get(category))
    add("gst", "Confirm GST % for this listing.", [str(rate) for rate in GST_CHIPS])
    add("length", "What length fits this product (e.g. 32 inch, Full length, 18 inch)?")
    add("manufacturer", "Confirm manufacturer name for compliance.")
    add("country_of_origin", "Confirm country of origin.", COUNTRY_OPTIONS)
    add("hsn", "Confirm HSN for this product from the chips or your invoice.",
        hsn_choices(category, attrs))
    add("occasion", "When would a buyer usually wear or use this?", OCCASION_OPTIONS)
    add("style", "Which style best matches the photos?", STYLE_CHIPS.get(category))
    add("brand", "Is there a brand name we should print on the listing?")
    return questions
