"""Optional local photo classification for the development adapter."""
import functools
import hashlib
import json
import os
import subprocess
from pathlib import Path

LABELS = {
    "jewelry": ("jewellery", "Jewellery", "Jewellery"),
    "jewellery": ("jewellery", "Jewellery", "Jewellery"),
    "ring": ("jewellery", "Ring", "Ring"),
    "earring": ("jewellery", "Earrings", "Earrings"),
    "earrings": ("jewellery", "Earrings", "Earrings"),
    "necklace": ("jewellery", "Necklace", "Necklace"),
    "bracelet": ("jewellery", "Bracelet", "Bracelet"),
    "pendant": ("jewellery", "Pendant", "Pendant"),
    "bangle": ("jewellery", "Bangle", "Bangle"),
    "shirt": ("shirt", "Shirt", None),
    "t_shirt": ("shirt", "T-shirt", None),
    "jersey": ("shirt", "Jersey", None),
    "blouse": ("shirt", "Blouse", None),
    "saree": ("saree", "Saree", None),
    "sari": ("saree", "Saree", None),
    "jeans": ("jeans", "Jeans", None),
    "denim": ("jeans", "Jeans", None),
    "sneaker": ("footwear", "Sneakers", "Sneakers"),
    "boot": ("footwear", "Boots", "Boots"),
    "running_shoe": ("footwear", "Running shoes", "Sports shoes"),
    "shoe": ("footwear", "Shoes", None),
    "sandal": ("footwear", "Sandals", "Sandals"),
    "handbag": ("bags", "Handbag", "Handbag"),
    "backpack": ("bags", "Backpack", "Backpack"),
    "suitcase": ("bags", "Travel bag", "Travel bag"),
    "headphones": ("headphones", "Headphones", "Over-ear"),
    "earphone": ("headphones", "Earphones", "In-ear"),
    "cellular_telephone": ("mobile_phone", "Smartphone", None),
    "mobile_phone": ("mobile_phone", "Smartphone", None),
    "dining_table": ("furniture", "Dining table", "Dining table"),
    "chair": ("furniture", "Chair", "Chair"),
    "couch": ("furniture", "Sofa", "Sofa"),
    "frying_pan": ("kitchenware", "Frying pan", "Frying pan"),
    "wok": ("kitchenware", "Cookware", "Cookware"),
    "lipstick": ("beauty", "Lipstick", "Lipstick"),
    "lotion": ("beauty", "Skincare lotion", "Lotion"),
    "toy": ("toys", "Toy", "Toy"),
    "teddy": ("toys", "Soft toy", "Soft toy"),
    "soccer_ball": ("sports", "Sports ball", "Ball"),
    "dumbbell": ("sports", "Dumbbell", "Dumbbell"),
}

@functools.lru_cache(maxsize=1)
def binary_info():
    setting = os.getenv("SELLER_AI_PHOTO_VISION", "")
    root = Path(__file__).resolve().parent.parent
    path = Path(setting).resolve() if setting else root / ".build" / "photo-vision-macos"
    if not path.is_file() or not os.access(path, os.X_OK):
        return None, ""
    with path.open("rb") as stream:
        checksum = hashlib.file_digest(stream, "sha256").hexdigest()[:12]
    return path, checksum


def available():
    return binary_info()[0] is not None


def model():
    _, digest = binary_info()
    return "local-vision-" + digest if digest else "local-notes-v1"


def _attr(key, value, score, evidence):
    return {
        "key": key,
        "value": value,
        "confidence": score,
        "source": "image",
        "evidence": evidence,
    }


SUBTYPE_FIELDS = {
    "jewellery": "jewellery_type",
    "footwear": "shoe_type",
    "mobile_accessories": "accessory_type",
    "kitchenware": "utensil_type",
    "furniture": "furniture_type",
    "home_decor": "decor_type",
    "beauty": "product_form",
    "toys": "toy_type",
    "sports": "equipment_type",
    "tools": "tool_type",
}


def category_attributes(category, title, score, label, subtype=None):
    evidence = "Local image classification: " + str(label).replace("_", " ")
    attributes = [_attr("name", title, min(score, .80), evidence)]
    if subtype and category in SUBTYPE_FIELDS and subtype.casefold() != category.casefold():
        attributes.append(_attr(SUBTYPE_FIELDS[category], subtype, min(score, .80), evidence))
    attributes.append(_attr(
        "short_description", f"{title} ready for marketplace listing.", min(score, .70), evidence,
    ))
    attributes.append(_attr(
        "description",
        f"This {title.lower()} is photographed for retail listing. Confirm fit, size and material before publish.",
        min(score, .65), evidence,
    ))
    if category in {"shirt", "jeans", "saree", "kids_clothing"}:
        attributes.append(_attr("style", "Casual", min(score, .60), evidence))
        attributes.append(_attr("length", "Standard", min(score, .55), evidence))
    if category == "jewellery":
        attributes.append(_attr("style", "Everyday", min(score, .60), evidence))
    return attributes


def classify(images, categories, threshold):
    binary, _ = binary_info()
    if binary is None:
        return None
    scores = {}
    for _, image in images[:3]:
        try:
            result = subprocess.run([str(binary)], input=image, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                    timeout=7, check=True)
            observations = json.loads(result.stdout)
        except (subprocess.SubprocessError, OSError, ValueError):
            continue
        if not isinstance(observations, list):
            continue
        for item in observations[:12]:
            if not isinstance(item, dict) or not isinstance(item.get("label"), str):
                continue
            label = item["label"].strip().lower().replace(" ", "_").replace("-", "_")
            score = item.get("score")
            if label in LABELS and type(score) in {int, float} and 0 <= score <= 1:
                scores[label] = max(scores.get(label, 0), score)
    if not scores:
        return None
    label, score = max(scores.items(), key=lambda item: item[1])
    category, title, subtype = LABELS[label]
    if category not in categories or score < max(.30, min(.45, threshold * .60)):
        return None
    return {
        "category": category,
        "confidence": score,
        "attributes": category_attributes(category, title, score, label, subtype=subtype),
    }
