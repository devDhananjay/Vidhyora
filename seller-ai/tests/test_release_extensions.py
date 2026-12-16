import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

import test_seller_ai as base
from seller_ai import amazon, flipkart, image_delivery, ocr, templates
from seller_ai.catalogue import attribute, definitions, taxonomy
from seller_ai.db import now
from seller_ai.worker import process_one
from test_seller_ai import BASE, MOCK, WRITE, image_file
from test_workspace_phases import listing_fixture


class ReleaseExtensions(unittest.TestCase):
    setUp = base.SellerFlow.setUp
    login = base.SellerFlow.login
    add = base.SellerFlow.add
    edit = base.SellerFlow.edit
    queue = base.SellerFlow.queue

    def post(self, path, data, client=None):
        return (client or self.client).post(BASE + path, headers=WRITE, json=data)

    def test_queue_pause_resume_running_cancel_and_notifications(self):
        product = self.add()
        job = self.queue([product["id"]])[0]
        self.assertEqual(self.post(f"jobs/{job}/pause", {"paused": True}).status_code, 200)
        self.assertFalse(process_one(self.db, MOCK, taxonomy(), .75))
        self.assertEqual(self.post("jobs/queue", {"paused": True}).status_code, 200)
        self.assertEqual(self.post(f"jobs/{job}/pause", {"paused": False}).status_code, 200)
        self.assertFalse(process_one(self.db, MOCK, taxonomy(), .75))
        self.assertEqual(self.post("jobs/queue", {"paused": False}).status_code, 200)
        self.assertEqual(self.post(f"jobs/{job}/pause", {"paused": True}, self.other).status_code, 404)
        self.assertTrue(process_one(self.db, MOCK, taxonomy(), .75))
        notices = self.client.get(BASE + "notifications").json
        self.assertEqual(notices["unread"], 1)
        self.assertEqual(notices["notifications"][0]["status"], "completed")
        self.assertEqual(self.other.get(BASE + "notifications").json["unread"], 0)
        self.post("notifications/read", {"job_id": job})
        self.assertEqual(self.client.get(BASE + "notifications").json["unread"], 0)

        other_product = self.add("CANCEL-RUNNING", "skincare sample")
        other_job = self.queue([other_product["id"]])[0]

        def cancel_during_call(*args, **kwargs):
            response = self.post(f"jobs/{other_job}/cancel", {})
            self.assertEqual(response.status_code, 202)
            return {"category": "beauty", "attributes": {}}

        with patch("seller_ai.worker.ai.analyze", side_effect=cancel_during_call):
            self.assertTrue(process_one(self.db, MOCK, taxonomy(), .75))
        self.assertEqual(self.db.execute("SELECT status FROM jobs WHERE id=?", (other_job,)).fetchone()[0], "cancelled")
        latest = self.client.get(BASE + "products/" + other_product["id"]).json["product"]
        self.assertEqual(latest["category"], "other")

    def test_mapping_memory_requires_distinct_verified_opt_in_corrections(self):
        spec = definitions("shirt", taxonomy())["colour"]
        observed = attribute("Grey", spec, "image", "ai_detected", evidence="Grey fabric")
        for index in range(2):
            product = self.add(f"COLOUR-{index}")
            self.db.execute("UPDATE products SET category='shirt',attrs=? WHERE org_id=? AND id=?",
                            (json.dumps({"colour": observed}), self.org, product["id"]))
            latest = self.client.get(BASE + "products/" + product["id"]).json["product"]
            outcome = self.edit(latest, remember_corrections=True, fields={"colour": {"value": "Slate", "verify": True}})
            self.assertEqual(outcome.status_code, 200, outcome.json)

        listed = self.client.get(BASE + "mapping-memory").json["rules"][0]
        self.assertEqual(listed["confirmations"], 2)
        self.assertEqual(self.other.get(BASE + "mapping-memory").json["rules"], [])
        candidate = self.add("COLOUR-3", "shirt sample without cache")
        self.queue([candidate["id"]])
        with patch("seller_ai.worker.ai.analyze", return_value={"category": "shirt", "attributes": {"colour": observed}}):
            self.assertTrue(process_one(self.db, MOCK, taxonomy(), .75))
        result = self.client.get(BASE + "products/" + candidate["id"]).json["product"]["attrs"]["colour"]
        self.assertEqual((result["value"], result["status"], result["source"]), ("Slate", "ai_suggested", "mapping_memory"))
        self.assertEqual(self.post("mapping-memory", listed | {"enabled": False}, self.other).status_code, 404)
        self.assertEqual(self.post("mapping-memory", listed | {"enabled": False}).status_code, 200)

    def test_authorized_amazon_preview_and_single_explicit_submission(self):
        product = self.add()
        approved = self.edit(product, category="shirt", status="approved", fields={"name": {"value": "Test shirt", "verify": True}})
        self.assertEqual(approved.status_code, 200, approved.json)
        environment = {
            "SELLER_AI_AMAZON_ENABLED": "1", "SELLER_AI_AMAZON_ORG_ID": self.org,
            "SELLER_AI_AMAZON_SELLER_ID": "SELLER123", "SELLER_AI_AMAZON_LWA_CLIENT_ID": "fixture",
            "SELLER_AI_AMAZON_LWA_CLIENT_SECRET": "fixture", "SELLER_AI_AMAZON_LWA_REFRESH_TOKEN": "fixture",
            "SELLER_AI_AMAZON_ALLOW_LIVE": "1",
        }
        template = {"productType": "SHIRT", "attributes": {"item_name": [{"value": {"$field": "name"},
                     "marketplace_id": amazon.MARKETPLACE}]}}
        issue = {"severity": "ERROR", "code": "FIXTURE", "message": "Review item name.",
                 "attributeNames": ["item_name", "not an attribute"]}
        with patch.dict(os.environ, environment), patch("seller_ai.amazon.listing_request", side_effect=[
            {"status": "INVALID", "issues": [issue]}, {"status": "VALID", "issues": []},
            {"status": "ACCEPTED", "submissionId": "fixture-submission"},
            {"sku": product["sku"], "summaries": [{"marketplaceId": amazon.MARKETPLACE, "status": ["BUYABLE"]},
                                                   {"marketplaceId": "different", "status": ["DISCOVERABLE"]}]},
            amazon.UpstreamError("Not found", status_code=404),
        ]) as api:
            denied = self.post("amazon/validate", {"product_id": product["id"], "template": template}, self.other)
            self.assertEqual(denied.status_code, 400)
            rejected = self.post("amazon/validate", {"product_id": product["id"], "template": template})
            self.assertEqual(rejected.json["status"], "rejected")
            progress = BASE + "products/" + product["id"] + "/listing-progress"
            activity = self.client.get(progress).json["marketplaces"]["amazon_in"]["connection"]["activity"]
            self.assertEqual(activity["preview"]["result"]["issues"][0]["attributes"], ["item_name"])
            self.assertNotIn("publish", activity)
            self.assertEqual(self.other.get(progress).status_code, 404)
            preview = self.post("amazon/validate", {"product_id": product["id"], "template": template})
            self.assertEqual(preview.json["status"], "accepted")
            self.assertEqual(api.call_args.kwargs, {"preview": True})
            self.assertEqual(api.call_args.args[2]["attributes"]["item_name"][0]["value"], "Test shirt")
            wrong = self.post("amazon/publish", {"validation_id": preview.json["id"], "confirm_sku": "OTHER"})
            self.assertEqual(wrong.status_code, 400)
            published = self.post("amazon/publish", {"validation_id": preview.json["id"], "confirm_sku": product["sku"]})
            self.assertEqual(published.json["status"], "accepted")
            self.assertEqual(api.call_args.kwargs, {"preview": False})
            repeat = self.post("amazon/publish", {"validation_id": preview.json["id"], "confirm_sku": product["sku"]})
            self.assertEqual(repeat.status_code, 409)
            self.assertEqual(api.call_count, 3)
            activity = self.client.get(progress).json["marketplaces"]["amazon_in"]["connection"]["activity"]
            self.assertEqual(activity["publish"]["status"], "accepted")
            self.assertEqual(api.call_count, 3)
            observed = self.post("amazon/status", {"product_id": product["id"]})
            self.assertEqual(observed.json["state"], "buyable")
            self.assertEqual(len(observed.json["summaries"]), 1)
            self.assertEqual(self.post("amazon/status", {"product_id": product["id"]}).json["state"], "not_found")

    def test_flipkart_verifies_remote_product_before_stock_update(self):
        item = self.add()
        result = self.edit(item, category="shirt", status="approved", fields={
            "name": {"value": "Shirt", "verify": True}, "stock": {"value": 12, "verify": True},
        })
        self.assertEqual(result.status_code, 200, result.json)
        environment = {
            "SELLER_AI_FLIPKART_ENABLED": "1", "SELLER_AI_FLIPKART_ORG_ID": self.org,
            "SELLER_AI_FLIPKART_CLIENT_ID": "fixture", "SELLER_AI_FLIPKART_CLIENT_SECRET": "fixture",
            "SELLER_AI_FLIPKART_LOCATIONS": "warehouse-one", "SELLER_AI_FLIPKART_ALLOW_LIVE": "1",
        }
        settings = {"product_id": item["id"], "operation": "inventory", "marketplace_product_id": "PRODUCT0000002",
                    "location": "warehouse-one"}
        with patch.dict(os.environ, environment), patch("seller_ai.flipkart.seller_call", side_effect=[
            {"available": {item["sku"]: {"product_id": settings["marketplace_product_id"],
                                          "locations": [{"id": "warehouse-one"}]}}},
            {item["sku"]: {"status": "SUCCESS"}},
        ]) as api:
            preview = self.post("flipkart/reconcile", settings)
            self.assertEqual(preview.status_code, 200, preview.json)
            self.assertEqual(preview.json["payload"][item["sku"]]["locations"][0]["inventory"], 12)
            api.assert_not_called()
            outcome = self.post("flipkart/reconcile", settings | {"submit": True, "confirm_sku": item["sku"],
                                "product_version": preview.json["product_version"]})
            self.assertEqual(outcome.json["status"], "accepted", outcome.json)
            self.assertEqual(api.call_count, 2)

    def test_public_preview_requires_explicit_shared_token_and_supports_revocation(self):
        product = self.add()
        upload = self.client.post(BASE + f"products/{product['id']}/images", headers=WRITE,
                                  data={"files": (image_file(), "fixture.png")})
        fingerprint = upload.json["product"]["images"][0]["digest"]
        endpoint = f"products/{product['id']}/image-delivery"
        with patch.dict(os.environ, {"SELLER_AI_PUBLIC_URL": "https://seller.example.test/vidyora-ai"}):
            shared = self.post(endpoint, {"image_digest": fingerprint, "days": 30})
            self.assertEqual(shared.status_code, 201, shared.json)
            token = shared.json["url"].rsplit("/", 1)[-1]
            response = self.other.get("/vidyora-ai/shared-images/" + token)
            self.assertEqual(response.content_type, "image/jpeg")
            self.assertEqual(self.other.get(BASE + endpoint).status_code, 404)
            self.assertEqual(self.post(endpoint + "/" + shared.json["id"] + "/revoke", {}).status_code, 200)
            self.assertEqual(self.other.get("/vidyora-ai/shared-images/" + token).status_code, 404)
        with patch("seller_ai.image_delivery.socket.getaddrinfo", return_value=[(2, 1, 6, "", ("127.0.0.1", 443))]):
            with self.assertRaisesRegex(Exception, "public addresses"):
                image_delivery.fetch_url("https://cdn.example.test/catalogue.jpg", 1000, {"cdn.example.test"})

    def test_macro_free_xlsm_preserves_package_and_ocr_json_is_bounded(self):
        original = io.BytesIO(listing_fixture())
        macro_free = io.BytesIO()
        with ZipFile(original) as before, ZipFile(macro_free, "w") as after:
            for info in before.infolist():
                data = before.read(info)
                if info.filename == "[Content_Types].xml":
                    data = data.replace(b"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
                                        b"application/vnd.ms-excel.sheet.macroEnabled.main+xml")
                after.writestr(info, data)
        new_data = templates.render_xlsx(macro_free.getvalue(), "Listing", 2, [{1: "FIXTURE"}], filename="fixture.xlsm")
        with ZipFile(io.BytesIO(new_data)) as workbook:
            self.assertIn(b"macroEnabled.main", workbook.read("[Content_Types].xml"))
            self.assertIn(b"FIXTURE", workbook.read("xl/worksheets/sheet1.xml"))
        with tempfile.TemporaryDirectory() as directory:
            helper = Path(directory) / "fixture-ocr"
            helper.write_text("#!/bin/sh\nprintf '%s' '{\"1\":\"Scan fixture text\"}'\n")
            helper.chmod(0o700)
            with patch.dict(os.environ, {"SELLER_AI_PDF_OCR": str(helper)}):
                output = ocr.scan_missing(b"fixture", [""])
            self.assertIn("Scan fixture text", output[0])
            self.assertIn("Verify against the original", output[0])
