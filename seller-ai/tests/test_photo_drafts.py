import unittest
from unittest.mock import patch

import test_seller_ai as base
from seller_ai import worker
from seller_ai.catalogue import taxonomy
from test_seller_ai import BASE, MOCK, WRITE, image_file


class PhotoDraftTests(unittest.TestCase):
    setUp = base.SellerFlow.setUp
    login = base.SellerFlow.login

    def start(self, key="a" * 32, notes="", client=None):
        return (client or self.client).post(BASE + "products/photo-draft", headers=WRITE, data={
            "request_id": key, "notes": notes, "files": (image_file(), "product.png")
        })

    def test_photo_only_upload_is_atomic_idempotent_and_queues_suggestions(self):
        first = self.start()
        self.assertEqual(first.status_code, 202, first.json)
        product = first.json["product"]
        self.assertTrue(product["sku"].startswith("DRAFT-"))
        self.assertEqual(len(product["images"]), 1)
        repeated = self.start()
        self.assertEqual(repeated.status_code, 200, repeated.json)
        self.assertEqual(first.json["job_id"], repeated.json["job_id"])
        self.assertEqual(self.start(notes="Other request").status_code, 409)
        self.assertEqual(self.client.get(BASE + "products").json["total"], 1)
        job = first.json["job_id"]
        self.assertEqual(self.other.get(BASE + "jobs/" + job).status_code, 404)
        photo_result = {"category": "jewellery", "confidence": .83, "attributes": [
            {"key": "name", "value": "VIDYORA Ring", "confidence": .83, "source": "image", "evidence": "Detected jewellery"},
            {"key": "jewellery_type", "value": "Ring", "confidence": .83, "source": "image", "evidence": "Detected jewellery"},
            {"key": "metal", "value": "Stainless Steel", "confidence": .8, "source": "image", "evidence": "Detected jewellery"},
            {"key": "brand", "value": "VIDYORA", "confidence": .8, "source": "image", "evidence": "Detected jewellery"},
            {"key": "hsn", "value": "711319", "confidence": .8, "source": "image", "evidence": "Detected jewellery"},
        ]}
        with patch("seller_ai.ai.photo_vision.classify", return_value=photo_result):
            self.assertTrue(worker.process_one(self.db, MOCK, taxonomy(), .75))
        self.assertEqual(self.client.get(BASE + "jobs/" + job).json["job"]["status"], "completed")
        mapped = self.client.get(BASE + "products/" + product["id"]).json["product"]
        self.assertEqual(mapped["category"], "jewellery")
        self.assertEqual(mapped["attrs"]["name"]["value"], "VIDYORA Ring")
        self.assertEqual(mapped["attrs"]["jewellery_type"]["value"], "Ring")
        for field in ("metal", "brand", "selling_price", "mrp", "stock", "gtin"):
            self.assertNotIn(field, mapped["attrs"])
        for field in ("country_of_origin", "net_quantity_count", "warranty"):
            self.assertNotIn(field, mapped["attrs"])
        self.assertEqual(mapped["attrs"]["generic_name"]["value"], "Ring")
        self.assertEqual(mapped["attrs"]["hsn"]["value"], "71179090")
        self.assertEqual(mapped["attrs"]["gst"]["value"], 3)
        self.assertEqual(mapped["attrs"]["hsn"]["source"], "category_default")
        self.assertEqual(mapped["attrs"]["package_contents"]["value"], "1 ring")
        self.assertIn("care_instructions", mapped["attrs"])
        self.assertIn("compliance", mapped["attrs"])
        self.assertIn("material", mapped["attrs"])
        self.assertTrue(mapped["questions"])

    def test_exhausted_quota_does_not_leave_an_empty_draft(self):
        with patch("seller_ai.credits.job_allowance", return_value=0):
            self.assertEqual(self.start("b" * 32).status_code, 400)
        self.assertEqual(self.client.get(BASE + "products").json["total"], 0)
        self.assertEqual(self.db.execute("SELECT count(*) FROM images WHERE org_id=?", (self.org,)).fetchone()[0], 0)

    def test_pendant_name_with_necklace_type_requests_seller_confirmation(self):
        from seller_ai.enrichment import clarifying_questions

        attrs = {
            "name": {"value": "Gold-tone turtle pendant necklace", "status": "ai_detected"},
            "jewellery_type": {"value": "Necklace", "status": "ai_detected", "confidence": .95},
        }
        question = clarifying_questions("jewellery", attrs, taxonomy())[0]
        self.assertEqual(question["key"], "jewellery_type")
        self.assertEqual(question["options"], ["Pendant", "Necklace"])
        attrs["jewellery_type"]["status"] = "verified"
        self.assertNotIn("jewellery_type", [item["key"] for item in clarifying_questions("jewellery", attrs, taxonomy())])

    def test_local_development_suggestions_stay_within_observed_product_type(self):
        from seller_ai import ai

        categories = taxonomy()
        for hint, category in [
            ("shirt", "shirt"), ("shoes", "footwear"), ("headphones", "headphones"),
            ("phone case", "mobile_accessories"), ("kitchen utensils", "kitchenware"),
            ("dining table", "furniture"), ("skincare", "beauty"), ("toy", "toys"),
        ]:
            with self.subTest(hint=hint):
                result = ai.development_result(hint, categories)
                self.assertEqual(result["category"], category)
                keys = {item["key"] for item in result["attributes"]}
                self.assertIn("name", keys)
                self.assertTrue(keys.isdisjoint({"brand", "hsn", "country_of_origin", "mrp", "selling_price"}))
