"""Coverage for Workspace Defaults Pack, channel readiness, presets, QC field jump."""
import unittest

from seller_ai import channel_rules, org_defaults, seller_portals, template_presets
from seller_ai.catalogue import attrs_for_approval, definitions, taxonomy


class OrgDefaultsTest(unittest.TestCase):
    def test_normalize_stock_floors_and_markups(self):
        defaults = org_defaults.normalize({
            "brand": "VIDYORA",
            "manufacturer": "VIDYORA Crafts",
            "default_stock": 5,
            "meesho_stock_floor": 2,
            "flipkart_stock_floor": 5,
            "cost_to_sell_markup": 1.6,
            "sell_to_mrp_markup": 2.5,
        })
        self.assertEqual(defaults["brand"], "VIDYORA")
        self.assertEqual(defaults["meesho_stock_floor"], 2)
        self.assertEqual(defaults["flipkart_stock_floor"], 5)

    def test_apply_to_attrs_fills_manufacturer_and_stock(self):
        specs = definitions("jewellery", taxonomy())
        filled = org_defaults.apply_to_attrs({}, specs, {
            "manufacturer": "VIDYORA Crafts",
            "manufacturer_address": "Jaipur",
            "manufacturer_pincode": "302001",
            "default_stock": 5,
            "brand": "VIDYORA",
        })
        self.assertEqual(filled["manufacturer"]["value"], "VIDYORA Crafts")
        self.assertEqual(filled["manufacturer"]["source"], "workspace_default")
        self.assertEqual(filled["stock"]["value"], 5)
        self.assertEqual(filled["brand"]["value"], "VIDYORA")

    def test_price_suggestions_from_cost(self):
        chips = org_defaults.price_suggestions(
            {"cost_to_sell_markup": 2, "sell_to_mrp_markup": 2},
            cost=100,
        )
        keys = {chip["key"] for chip in chips}
        self.assertIn("selling_price", keys)
        self.assertIn("mrp", keys)
        sell = next(chip for chip in chips if chip["key"] == "selling_price")
        self.assertEqual(sell["value"], 200)


class ChannelReadinessTest(unittest.TestCase):
    def test_blocks_without_price_stock(self):
        product = {
            "sku": "J-1",
            "attrs": {
                "name": {"value": "Set", "status": "verified"},
                "description": {"value": "Floral set", "status": "verified"},
                "hsn": {"value": "71179090", "status": "verified"},
                "gst": {"value": 3, "status": "verified"},
                "manufacturer": {"value": "VIDYORA", "status": "verified"},
            },
        }
        readiness = channel_rules.product_channel_readiness(product)
        self.assertFalse(readiness["meesho"]["ready"])
        self.assertFalse(readiness["flipkart"]["ready"])
        targets = {issue["target"] for issue in readiness["meesho"]["critical"]}
        self.assertIn("selling_price", targets)
        self.assertIn("stock", targets)

    def test_meesho_stock_floor(self):
        product = {
            "sku": "J-2",
            "attrs": {
                "selling_price": {"value": 299, "status": "verified"},
                "mrp": {"value": 599, "status": "verified"},
                "stock": {"value": 1, "status": "verified"},
                "hsn": {"value": "71179090", "status": "verified"},
                "gst": {"value": 3, "status": "verified"},
                "description": {"value": "Set", "status": "verified"},
                "manufacturer": {"value": "VIDYORA", "status": "verified"},
            },
        }
        readiness = channel_rules.product_channel_readiness(
            product, stock_floors={"meesho": 2, "flipkart": 5},
        )
        self.assertFalse(readiness["meesho"]["ready"])
        self.assertTrue(any("2" in issue["message"] for issue in readiness["meesho"]["critical"]))

    def test_ready_when_commercial_complete(self):
        product = {
            "sku": "J-3",
            "attrs": {
                "selling_price": {"value": 299, "status": "verified"},
                "mrp": {"value": 599, "status": "verified"},
                "stock": {"value": 5, "status": "verified"},
                "hsn": {"value": "71179090", "status": "verified"},
                "gst": {"value": 3, "status": "verified"},
                "description": {"value": "Floral jewellery set", "status": "verified"},
                "manufacturer": {"value": "VIDYORA", "status": "verified"},
            },
        }
        readiness = channel_rules.product_channel_readiness(product)
        self.assertTrue(readiness["meesho"]["ready"])
        self.assertTrue(readiness["flipkart"]["ready"])


class ApproveKeepDefaultsTest(unittest.TestCase):
    def test_keeps_workspace_defaults_and_seller_suggestions(self):
        specs = definitions("jewellery", taxonomy())
        attrs = {
            "name": {"value": "Set", "status": "verified", "source": "seller"},
            "manufacturer": {
                "value": "VIDYORA", "status": "ai_suggested", "source": "workspace_default",
            },
            "selling_price": {
                "value": 399, "status": "ai_suggested", "source": "seller",
            },
            "stock": {"value": 5, "status": "needs_review", "source": "workspace_default"},
        }
        kept = attrs_for_approval(attrs, specs)
        self.assertEqual(kept["manufacturer"]["status"], "verified")
        self.assertEqual(kept["selling_price"]["status"], "verified")
        self.assertEqual(kept["stock"]["status"], "verified")


class TemplatePresetsTest(unittest.TestCase):
    def test_flipkart_meesho_jewellery_presets_ship(self):
        catalog = {item["id"]: item for item in template_presets.catalog()}
        self.assertIn("flipkart-jewellery-set", catalog)
        self.assertIn("meesho-jewellery", catalog)
        self.assertIn("flipkart-wall-decor", catalog)
        self.assertIn("meesho-home-decor", catalog)
        jewellery = template_presets.get("flipkart-jewellery-set")
        self.assertIn("Seller SKU ID", jewellery["fields"])
        self.assertEqual(jewellery["fields"]["Seller SKU ID"], "sku")


class QcFixTargetTest(unittest.TestCase):
    def test_guess_fix_target_maps_common_messages(self):
        self.assertEqual(seller_portals.guess_fix_target("Invalid HSN code"), "hsn")
        self.assertEqual(seller_portals.guess_fix_target("Stock quantity too low"), "stock")
        self.assertEqual(seller_portals.guess_fix_target("MRP should be greater"), "mrp")
        self.assertEqual(seller_portals.guess_fix_target("Manufacturer name missing"), "manufacturer")
        self.assertEqual(seller_portals.guess_fix_target("Selling price required"), "selling_price")
        self.assertIsNone(seller_portals.guess_fix_target(""))


if __name__ == "__main__":
    unittest.main()
