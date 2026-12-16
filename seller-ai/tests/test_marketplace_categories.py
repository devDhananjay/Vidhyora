"""Portal category / subcategory registry for one-click marketplace mapping."""
import unittest

from seller_ai import marketplace_categories, templates
from seller_ai.catalogue import definitions, taxonomy
from seller_ai.marketplaces import MARKETPLACES


class MarketplaceCategoriesTest(unittest.TestCase):
    def test_ring_resolves_on_all_channels(self):
        attrs = {"jewellery_type": {"value": "Ring", "status": "verified"}}
        for market in MARKETPLACES:
            with self.subTest(market=market):
                entry = marketplace_categories.resolve("jewellery", market, attrs)
                self.assertEqual(entry["category_label"], "Ring" if market != "amazon_in" else "RING")
                self.assertTrue(entry["path"])
                self.assertIn("Ring", " ".join(entry["path"]) + entry["subcategory"] + entry["category_label"])

    def test_brooch_and_latkan_cue(self):
        brooch = marketplace_categories.resolve("jewellery", "flipkart", {
            "jewellery_type": {"value": "Brooch", "status": "verified"},
        })
        self.assertEqual(brooch["subcategory"], "Brooches")
        latkan = marketplace_categories.resolve("home_decor", "flipkart", {
            "name": {"value": "Green decorative leaves latkan for lehenga", "status": "verified"},
        })
        self.assertEqual(latkan["category_label"], "Brooch")
        self.assertEqual(latkan["source"], "cue")

    def test_export_values_fill_category_columns(self):
        attrs = {
            "jewellery_type": {"value": "Earrings", "status": "verified"},
            "name": {"value": "Gold Earrings", "status": "verified"},
        }
        values = marketplace_categories.export_values("jewellery", "meesho", attrs)
        self.assertEqual(values["category"], "Earrings")
        self.assertEqual(values["portal_category"], "Jewellery")
        self.assertEqual(values["portal_subcategory"], "Earrings")
        self.assertIn("Earrings", values["portal_path"])

    def test_listing_rows_inject_portal_category_per_sku(self):
        fields = [
            {"label": "Seller SKU", "target": "sku", "column": 1, "required": True},
            {"label": "Category", "target": "category", "column": 2, "required": True},
            {"label": "Sub Category", "target": "portal_subcategory", "column": 3, "required": False},
        ]
        settings = {"sheet": "Listing", "header": 1, "first": 2, "fields": fields, "reviewed": True}
        product = {
            "sku": "EAR-1",
            "category": "jewellery",
            "status": "approved",
            "attrs": '{"jewellery_type":{"value":"Earrings","status":"verified"},'
                     '"name":{"value":"Jhumka","status":"verified"},'
                     '"description":{"value":"Gold jhumka","status":"verified"}}',
        }
        rows, findings = templates.listing_rows(
            [product], settings, b"Seller SKU,Category,Sub Category\n", "fixture.csv",
            {"category": "jewellery", "category_label": "", "marketplace": "flipkart"},
        )
        self.assertFalse(any(item["level"] == "critical" for item in findings))
        self.assertEqual(rows[0][2], "Earrings")
        self.assertEqual(rows[0][3], "Earrings")

    def test_aliases_map_portal_headers(self):
        fields = definitions("jewellery", taxonomy())
        self.assertEqual(templates.infer_target("Sub Category", fields | {
            "portal_subcategory": {}, "portal_category": {},
        }), "portal_subcategory")
        self.assertEqual(templates.infer_target("Portal Category", {
            "portal_category": {}, "portal_subcategory": {},
        }), "portal_category")

    def test_catalog_summary_covers_core_masters(self):
        summary = marketplace_categories.catalog_summary()
        self.assertIn("jewellery", summary)
        self.assertIn("Ring", summary["jewellery"]["jewellery_types"])
        self.assertIn("Brooch", summary["jewellery"]["jewellery_types"])
        for market in MARKETPLACES:
            self.assertIn(market, summary["jewellery"]["defaults"])


if __name__ == "__main__":
    unittest.main()
