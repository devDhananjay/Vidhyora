"""Product-aware HSN / GST defaults for marketplace mapping."""
import unittest

from seller_ai.catalogue import taxonomy
from seller_ai.enrichment import apply_defaults, hsn_choices, resolve_regulatory


class ProductHsnTest(unittest.TestCase):
    def test_ring_gets_imitation_jewellery_hsn(self):
        attrs = {
            "name": {"value": "Gold Plated Ring", "status": "ai_detected"},
            "jewellery_type": {"value": "Ring", "status": "ai_detected"},
        }
        regulatory = resolve_regulatory("jewellery", attrs)
        self.assertEqual(regulatory["hsn"], "71179090")
        self.assertEqual(regulatory["gst"], 3)
        filled = apply_defaults("jewellery", attrs, taxonomy())
        self.assertEqual(filled["hsn"]["value"], "71179090")
        self.assertEqual(filled["gst"]["value"], 3)

    def test_latkan_applique_gets_embroidery_hsn(self):
        attrs = {
            "name": {"value": "Green Decorative Leaves Latkan for Lehenga", "status": "ai_detected"},
            "jewellery_type": {"value": "Brooch", "status": "ai_suggested"},
            "material": {"value": "Fabric / embroidered decorative leaves", "status": "ai_suggested"},
            "package_contents": {
                "value": "Decorative leaves for attaching on blouse",
                "status": "ai_suggested",
            },
        }
        regulatory = resolve_regulatory("jewellery", attrs)
        self.assertEqual(regulatory["hsn"], "58109290")
        self.assertEqual(regulatory["gst"], 5)
        filled = apply_defaults("jewellery", attrs, taxonomy())
        self.assertEqual(filled["hsn"]["value"], "58109290")
        self.assertEqual(filled["gst"]["value"], 5)

    def test_home_decor_default_and_latkan_override(self):
        plain = resolve_regulatory("home_decor", {
            "name": {"value": "Wall Hang Sign", "status": "ai_detected"},
        })
        self.assertEqual(plain["hsn"], "97019000")
        latkan = resolve_regulatory("home_decor", {
            "name": {"value": "Embroidered applique leaves latkan", "status": "ai_detected"},
        })
        self.assertEqual(latkan["hsn"], "58109290")

    def test_stale_jewellery_hsn_refreshes_for_latkan(self):
        attrs = {
            "name": {"value": "Latkan applique set", "status": "ai_detected"},
            "jewellery_type": {"value": "Brooch", "status": "ai_suggested"},
            "hsn": {
                "value": "71179090", "status": "ai_suggested", "source": "category_default",
                "evidence": "old jewellery default",
            },
            "gst": {
                "value": 3, "status": "ai_suggested", "source": "category_default",
                "evidence": "old jewellery default",
            },
        }
        filled = apply_defaults("jewellery", attrs, taxonomy())
        self.assertEqual(filled["hsn"]["value"], "58109290")
        self.assertEqual(filled["gst"]["value"], 5)

    def test_seller_verified_hsn_not_overwritten(self):
        attrs = {
            "name": {"value": "Latkan applique set", "status": "verified", "source": "seller"},
            "hsn": {"value": "71179090", "status": "verified", "source": "seller"},
        }
        filled = apply_defaults("jewellery", attrs, taxonomy())
        self.assertEqual(filled["hsn"]["value"], "71179090")

    def test_hsn_chips_lead_with_product_code(self):
        chips = hsn_choices("jewellery", {
            "name": {"value": "Felt applique latkan", "status": "ai_detected"},
        })
        self.assertEqual(chips[0], "58109290")
        ring_chips = hsn_choices("jewellery", {
            "name": {"value": "Silver Ring", "status": "ai_detected"},
            "jewellery_type": {"value": "Ring", "status": "ai_detected"},
        })
        self.assertEqual(ring_chips[0], "71179090")

    def test_manufacturer_autofills_from_workspace_seller(self):
        filled = apply_defaults("home_decor", {}, taxonomy(), seller_name="Vidyora by Vidushi")
        self.assertEqual(filled["manufacturer"]["value"], "Vidyora by Vidushi")
        self.assertEqual(filled["manufacturer"]["status"], "verified")
        self.assertEqual(filled["packer"]["value"], "Vidyora by Vidushi")
        self.assertEqual(filled["brand"]["value"], "Vidyora by Vidushi")
        self.assertEqual(filled["country_of_origin"]["value"], "India")

    def test_manufacturer_prefers_existing_brand(self):
        attrs = {
            "brand": {"value": "VIDYORA", "status": "verified", "source": "seller"},
        }
        filled = apply_defaults("jewellery", attrs, taxonomy(), seller_name="Other Org")
        self.assertEqual(filled["manufacturer"]["value"], "VIDYORA")
        self.assertEqual(filled["brand"]["value"], "VIDYORA")


if __name__ == "__main__":
    unittest.main()
