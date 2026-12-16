"""Regression coverage for every Flipkart / Meesho / Shopsy mapping challenge pointer."""
import unittest

from seller_ai import channel_rules, seller_portals, templates
from seller_ai.catalogue import category_for, definitions, taxonomy
from seller_ai.enrichment import EVIDENCE_FIELDS, clarifying_questions
from seller_ai.spreadsheets import ALIASES


def _settings(*fields):
    return {"fields": [
        {"label": label, "target": target, "column": index, "required": required}
        for index, (label, target, required) in enumerate(fields, 1)
    ]}


def _product(sku, *, category="jewellery", **attrs):
    return {
        "sku": sku,
        "category": category,
        "attrs": {
            key: {"value": value, "status": "verified", "source": "seller"}
            for key, value in attrs.items()
        },
    }


class ChannelRulesTest(unittest.TestCase):
    def test_aliases_cover_gst_keywords_thickness(self):
        for field in ("gst", "search_keywords", "thickness", "pack_quantity"):
            self.assertIn(field, ALIASES)
        fields = definitions("jewellery", taxonomy())
        self.assertEqual(templates.infer_target("GST %", fields), "gst")
        self.assertEqual(templates.infer_target("Search Keywords", fields), "search_keywords")
        self.assertEqual(templates.infer_target("Band Thickness", fields), "thickness")
        self.assertIn("Brooch", fields["jewellery_type"]["options"])
        self.assertIn("thickness", fields)

    def test_home_decor_aliases_cover_latkan_applique(self):
        categories = taxonomy()
        self.assertEqual(category_for("latkan", categories), "home_decor")
        self.assertEqual(category_for("applique", categories), "home_decor")
        self.assertEqual(category_for("decorative leaves", categories), "home_decor")
        self.assertEqual(category_for("Shopsy Jewellery", categories), "jewellery")

    def test_listing_copy_fallbacks_use_content_studio(self):
        filled = channel_rules.listing_copy_fallbacks(
            {"name": "Gold Ring"},
            {"description": "Studio description", "keywords": ["gold", "ring", "wedding"]},
        )
        self.assertEqual(filled["description"], "Studio description")
        self.assertIn("gold", filled["search_keywords"])

    def test_meesho_min_stock_and_hsn_guards(self):
        settings = _settings(
            ("Inventory", "stock", True),
            ("HSN Code", "hsn", False),
            ("Product Description", "description", False),
        )
        product = _product("JEW-1", stock=1, hsn="71")
        findings = channel_rules.channel_completeness("meesho", product, settings, {}, row=5)
        messages = [item["message"] for item in findings]
        self.assertTrue(any("at least 2 units" in message for message in messages))
        self.assertTrue(any("4, 6, or 8 digits" in message for message in messages))
        self.assertTrue(any(item["level"] == "critical" and "description" in item["message"].casefold()
                            for item in findings))

    def test_flipkart_zero_stock_is_inactive_critical(self):
        settings = _settings(("Inventory", "stock", True))
        product = _product("S-0", stock=0, name="Ring", description="Ring")
        findings = channel_rules.channel_completeness("flipkart", product, settings, {})
        self.assertTrue(any(item["level"] == "critical" and "inactive" in item["message"].casefold()
                            for item in findings))

    def test_flipkart_soft_min_stock_warning(self):
        settings = _settings(("Inventory", "stock", True))
        product = _product("S-2", stock=2, name="Ring", description="Ring", hsn="71179090", gst=3)
        findings = channel_rules.channel_completeness("flipkart", product, settings, {})
        self.assertTrue(any(item["level"] == "warning" and "5 packs" in item["message"] for item in findings))

    def test_flipkart_brooch_requires_thickness(self):
        settings = _settings(("Type", "jewellery_type", True))
        product = _product("BR-1", jewellery_type="Brooch", name="Pearl Brooch", description="Pearl brooch")
        findings = channel_rules.channel_completeness("flipkart", product, settings, {})
        self.assertTrue(any("thickness" in item["message"].casefold() for item in findings))

    def test_wrong_category_latkan_vs_earrings(self):
        settings = _settings(("Type", "jewellery_type", True))
        product = _product(
            "LAT-1",
            jewellery_type="Earrings",
            name="Green Decorative Leaves Latkan for Lehenga",
            description="Embroidered applique leaves",
            package_contents="1 pair latkan",
        )
        findings = channel_rules.channel_completeness("flipkart", product, settings, {})
        self.assertTrue(any(item["level"] == "critical" and "Brooch" in item["message"] for item in findings))

    def test_thickness_cm_rejected_for_qc(self):
        message = channel_rules.unit_consistent({"thickness": "2 cm", "product_dimension_unit": "mm"})
        self.assertIsNotNone(message)
        self.assertTrue("mm" in message.casefold() or "cm" in message.casefold())

    def test_unit_mismatch_warning(self):
        message = channel_rules.unit_consistent({
            "product_dimension_unit": "mm",
            "circumference_inches": 2.1,
        })
        self.assertIn("mm", message)

    def test_pack_combo_confusion(self):
        message = channel_rules.pack_confusion(
            {"pack_quantity": 2, "package_contents": "1 jewellery piece as shown"},
            {},
        )
        self.assertIsNotNone(message)

    def test_image_title_mismatch(self):
        message = channel_rules.image_title_mismatch({
            "name": "Decorative Leaves Latkan",
            "description": "Embroidered leaf applique",
            "package_contents": "1 lehenga set",
            "jewellery_type": "Brooch",
        })
        self.assertIsNotNone(message)

    def test_price_mrp_and_evidence_gaps(self):
        settings = _settings(
            ("Your Selling Price", "selling_price", False),
            ("MRP", "mrp", False),
            ("Manufacturer", "manufacturer", False),
        )
        product = {
            "sku": "P-1",
            "category": "jewellery",
            "attrs": {
                "name": {"value": "Ring", "status": "verified", "source": "seller"},
                "description": {"value": "Gold ring", "status": "verified", "source": "seller"},
                "selling_price": {"value": 250, "status": "verified", "source": "seller"},
                "mrp": {"value": 200, "status": "verified", "source": "seller"},
                "manufacturer": {
                    "value": "Default Co", "status": "verified", "source": "category_default",
                },
            },
        }
        findings = channel_rules.channel_completeness("meesho", product, settings, {})
        self.assertTrue(any("at or below MRP" in item["message"] for item in findings))
        self.assertTrue(any(item["target"] == "manufacturer" and item["level"] == "warning" for item in findings))

    def test_content_studio_keywords_fill_blank_column(self):
        settings = _settings(("Key Features", "search_keywords", False))
        row = {}
        channel_rules.apply_fallbacks_to_row(
            settings, {"name": "Gold Ring"}, row,
            content={"keywords": ["gold ring", "wedding"]},
        )
        self.assertIn("gold ring", row[1])

    def test_evidence_fields_include_thickness_and_pack(self):
        self.assertIn("thickness", EVIDENCE_FIELDS)
        self.assertIn("pack_quantity", EVIDENCE_FIELDS)

    def test_clarifying_questions_ask_brooch_thickness(self):
        categories = taxonomy()
        questions = clarifying_questions("jewellery", {
            "name": {"value": "Green Latkan Leaves", "status": "ai_detected", "confidence": 0.4},
            "jewellery_type": {"value": "Brooch", "status": "ai_suggested", "confidence": 0.4},
        }, categories)
        keys = [item["key"] for item in questions]
        self.assertIn("thickness", keys)
        self.assertIn("pack_quantity", keys)
        self.assertIn("hsn", keys)

    def test_disposition_recognises_active_and_uploaded(self):
        self.assertEqual(seller_portals.disposition("ACTIVE", ""), "passed")
        self.assertEqual(seller_portals.disposition("Uploaded", ""), "pending")
        self.assertEqual(seller_portals.disposition("Buyer Visible", ""), "passed")
        self.assertEqual(seller_portals.disposition("Inactive", "blocked"), "failed")

    def test_shopsy_domains_accepted_for_flipkart_visibility(self):
        self.assertIn("shopsy.in", seller_portals.SHOPPER_DOMAINS["flipkart"])

    def test_order_history_note_is_info_not_blocking(self):
        settings = _settings(("Inventory", "stock", True))
        product = _product("OK-1", stock=5, name="Ring", description="Ring", hsn="71179090", gst=3)
        findings = channel_rules.channel_completeness("flipkart", product, settings, {})
        info = [item for item in findings if item["level"] == "info"]
        self.assertTrue(info)
        self.assertTrue(any("Not Enough Orders Delivered" in item["message"] for item in info))


if __name__ == "__main__":
    unittest.main()
