"""Built-in Flipkart / Meesho jewellery & décor mapping presets for first-time 1-click."""
from __future__ import annotations

# Column label (normalized via spreadsheets) → catalogue field. Used when a seller
# uploads a blank workbook and clicks “Apply Vidyora recommended mapping”.
PRESETS = {
    "flipkart:jewellery": {
        "id": "flipkart-jewellery-set",
        "marketplace": "flipkart",
        "category": "jewellery",
        "label": "Flipkart Jewellery Set (Vidyora)",
        "portal_hint": "Artificial Jewellery → Jewellery Set",
        "fields": {
            "Seller SKU ID": "sku",
            "Product Title": "name",
            "Description": "description",
            "Brand": "brand",
            "MRP": "mrp",
            "Your Selling Price": "selling_price",
            "Stock": "stock",
            "HSN": "hsn",
            "GST": "gst",
            "Manufacturer Name": "manufacturer",
            "Manufacturer Address": "manufacturer_address",
            "Manufacturer Pincode": "manufacturer_pincode",
            "Packer Name": "packer",
            "Packer Address": "packer_address",
            "Packer Pincode": "packer_pincode",
            "Country of Origin": "country_of_origin",
            "Colour": "colour",
            "Material": "material",
            "Jewellery Type": "jewellery_type",
            "Occasion": "occasion",
            "Ideal For": "gender",
            "Pack of": "pack_quantity",
            "Image URL 1": "image_urls",
            "Search Keywords": "search_keywords",
        },
    },
    "flipkart:home_decor": {
        "id": "flipkart-wall-decor",
        "marketplace": "flipkart",
        "category": "home_decor",
        "label": "Flipkart Wall / Festive Décor (Vidyora)",
        "portal_hint": "Home Decor → Wall Decorations / Festival Supplies",
        "fields": {
            "Seller SKU ID": "sku",
            "Product Title": "name",
            "Description": "description",
            "Brand": "brand",
            "MRP": "mrp",
            "Your Selling Price": "selling_price",
            "Stock": "stock",
            "HSN": "hsn",
            "GST": "gst",
            "Manufacturer Name": "manufacturer",
            "Manufacturer Address": "manufacturer_address",
            "Manufacturer Pincode": "manufacturer_pincode",
            "Packer Name": "packer",
            "Packer Address": "packer_address",
            "Packer Pincode": "packer_pincode",
            "Country of Origin": "country_of_origin",
            "Colour": "colour",
            "Material": "material",
            "Occasion": "occasion",
            "Pack of": "pack_quantity",
            "Image URL 1": "image_urls",
            "Search Keywords": "search_keywords",
        },
    },
    "meesho:jewellery": {
        "id": "meesho-jewellery",
        "marketplace": "meesho",
        "category": "jewellery",
        "label": "Meesho Jewellery (Vidyora)",
        "portal_hint": "Jewellery → Fashion Jewellery",
        "fields": {
            "Supplier Product Id": "sku",
            "Product Name": "name",
            "Product Description": "description",
            "Brand Name": "brand",
            "MRP": "mrp",
            "Meesho Price": "selling_price",
            "Inventory": "stock",
            "HSN": "hsn",
            "GST %": "gst",
            "Manufacturer Details": "manufacturer",
            "Packer Details": "packer",
            "Country of Origin": "country_of_origin",
            "Color": "colour",
            "Material": "material",
            "Occasion": "occasion",
            "Net Quantity": "pack_quantity",
            "Image 1": "image_urls",
            "Search Keywords": "search_keywords",
        },
    },
    "meesho:home_decor": {
        "id": "meesho-home-decor",
        "marketplace": "meesho",
        "category": "home_decor",
        "label": "Meesho Festive / Home Décor (Vidyora)",
        "portal_hint": "Home & Kitchen → Home Decor",
        "fields": {
            "Supplier Product Id": "sku",
            "Product Name": "name",
            "Product Description": "description",
            "Brand Name": "brand",
            "MRP": "mrp",
            "Meesho Price": "selling_price",
            "Inventory": "stock",
            "HSN": "hsn",
            "GST %": "gst",
            "Manufacturer Details": "manufacturer",
            "Packer Details": "packer",
            "Country of Origin": "country_of_origin",
            "Color": "colour",
            "Material": "material",
            "Occasion": "occasion",
            "Net Quantity": "pack_quantity",
            "Image 1": "image_urls",
            "Search Keywords": "search_keywords",
        },
    },
}


def catalog():
    return [
        {
            "id": item["id"],
            "key": key,
            "marketplace": item["marketplace"],
            "category": item["category"],
            "label": item["label"],
            "portal_hint": item.get("portal_hint", ""),
            "field_count": len(item["fields"]),
        }
        for key, item in PRESETS.items()
    ]


def get(preset_id):
    for key, item in PRESETS.items():
        if item["id"] == preset_id or key == preset_id:
            return {**item, "key": key}
    return None


def mapping_for_headers(preset, headers):
    """Match preset labels to actual workbook headers (case/space insensitive)."""
    from .catalogue import normalized

    preset = get(preset) if isinstance(preset, str) else preset
    if not preset:
        return {}
    by_norm = {normalized(label): target for label, target in preset["fields"].items()}
    mapping = {}
    for header in headers or []:
        key = normalized(header)
        if key in by_norm:
            mapping[header] = by_norm[key]
    return mapping
