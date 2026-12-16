import io
import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch

import xlrd
from openpyxl import Workbook, load_workbook

from seller_ai import native_xls, release, seller_portals, templates
from seller_ai.catalogue import Invalid, definitions, taxonomy
import test_seller_ai as phase_one
from test_seller_ai import BASE, WRITE

FIXTURE = Path(__file__).with_name("fixtures") / "synthetic-legacy-listing.xls"


class MarketplaceRelease(unittest.TestCase):
    setUp = phase_one.SellerFlow.setUp
    add = phase_one.SellerFlow.add
    edit = phase_one.SellerFlow.edit
    login = phase_one.SellerFlow.login

    def put_product(self, sku, category, title):
        product = self.add(sku)
        status = self.edit(product, status="approved", category=category,
                           fields={"name": {"value": title, "verify": True}})
        self.assertEqual(status.status_code, 200, status.json)
        return status.json["product"]

    def listing_export(self, product, filename, content, marketplace="myntra", xls_mode=None):
        result = self.client.post(BASE + "templates", headers=WRITE, data={
            "file": (io.BytesIO(content), filename), "marketplace": marketplace, "category": product["category"],
            "header": "1", "first": "2", "label": "QA fixture",
        })
        self.assertEqual(result.status_code, 201, result.json)
        template = result.json["template"]
        saved = self.client.patch(BASE + "templates/" + template["id"], headers=WRITE,
                                  json={"revision": template["revision"], "fields": template["settings"]["fields"]})
        self.assertEqual(saved.status_code, 200, saved.json)
        batch = {"template_id": template["id"], "skus": [product["sku"]]}
        if xls_mode:
            batch["xls_mode"] = xls_mode
        return self.client.post(BASE + "listing/export", headers=WRITE,
                                json={"batches": [batch], "accept_warnings": True})

    def test_amazon_wide_template_retains_example_and_detects_seller_values(self):
        workbook = Workbook()
        workbook.active.title = "Instructions"
        worksheet = workbook.create_sheet("Template")
        for _ in range(3):
            worksheet.append(["Metadata"])
        worksheet.append(["SKU", "Product Type", "Listing Action", None, None, None, "Item Name"]
                         + [None] * 265 + ["Trailing field"])
        worksheet.append(["contribution_sku#1.value", "product_type#1.value", "::record_action"])
        worksheet.append(["ABC123", "ACCESSORY", "(Default) Create or Replace", None, None, None, "Adidas Blue Sneakers"])
        raw = io.BytesIO()
        workbook.save(raw)
        data = raw.getvalue()
        name = "amazon-fashion-ring.xlsx"
        layout = templates.peek(data, name)
        self.assertEqual((layout["sheet"], layout["header"], layout["first"]), ("Template", 4, 7))
        settings = templates.inspect_template(data, name, "Template", 4, 7, definitions("jewellery", taxonomy()))
        self.assertEqual(settings["fields"][-1]["column"], 273)
        self.assertIsNone(templates.first_existing_sku(data, name, settings))
        out = templates.render_xlsx(data, "Template", 7, [{1: "QA-SKU", 273: "QA value"}], filename=name)
        with io.BytesIO(out) as output:
            emitted = load_workbook(output, read_only=True)
            self.assertEqual(emitted["Template"]["A6"].value, "ABC123")
            self.assertEqual(emitted["Template"].cell(7, 273).value, "QA value")
            emitted.close()
        self.assertEqual(templates.first_existing_sku(out, name, settings), 7)
        worksheet["A6"] = "REAL-EXISTING-001"
        changed = io.BytesIO()
        workbook.save(changed)
        changed_settings = templates.inspect_template(changed.getvalue(), name, "Template", 4, 7,
                                                       definitions("jewellery", taxonomy()))
        self.assertEqual(templates.first_existing_sku(changed.getvalue(), name, changed_settings), 6)

    def test_native_legacy_xls_preserves_template_and_checks_dropdowns(self):
        if not native_xls.available():
            self.skipTest("Native XLS helper is unavailable. Run tools/xls/prepare.py first.")
        product = self.put_product("RING-EXAMPLE", "jewellery", "Ring")
        data = FIXTURE.read_bytes()
        outcome = self.listing_export(product, "synthetic-legacy-listing.xls", data, "flipkart", "native")
        self.assertEqual(outcome.status_code, 201, outcome.json)
        identifier = outcome.json["exports"][0]["id"]
        self.assertTrue(outcome.json["exports"][0]["filename"].endswith(".xls"))
        workbook = self.client.get(BASE + f"listing/exports/{identifier}/download").data
        original = xlrd.open_workbook(file_contents=data, formatting_info=True)
        output = xlrd.open_workbook(file_contents=workbook, formatting_info=True)
        self.assertEqual(output.sheet_names(), original.sheet_names())
        self.assertEqual(output._sheet_visibility, original._sheet_visibility)
        self.assertEqual(output.sheet_by_name("Listing").row_values(1)[:2], ["RING-EXAMPLE", "Ring"])
        self.assertEqual(output.sheet_by_index(1).cell_value(0, 0), "Synthetic test data only")
        with self.assertRaisesRegex(Invalid, "dropdown"):
            native_xls.render(data, "Listing", 2, [{2: "Disallowed product"}])
        with self.assertRaisesRegex(Invalid, "locked|already contains"):
            native_xls.render(data, "Listing", 2, [{4: "Reject formula overwrite"}])

    def test_seller_portal_receipt_and_report_are_tenant_scoped_and_require_matching_sku(self):
        product = self.put_product("M-001", "jewellery", "Ring")
        listing = self.listing_export(product, "myntra-fixture.csv", b"Seller SKU,Product Name\n")
        self.assertEqual(listing.status_code, 201, listing.json)
        export_id = listing.json["exports"][0]["id"]
        progress = BASE + f"products/{product['id']}/listing-progress"
        self.assertEqual(self.other.get(progress).status_code, 404)
        self.assertEqual(self.client.get(progress).json["marketplaces"]["myntra"]["stage"], "file_ready")
        detail = self.client.get(BASE + f"portal-uploads/{export_id}")
        self.assertEqual(detail.json["portal"]["url"], "https://partners.myntrainfo.com/")
        self.assertEqual(self.other.get(BASE + f"portal-uploads/{export_id}").status_code, 404)
        endpoint = BASE + f"portal-uploads/{export_id}/receipts"
        receipt = self.client.post(endpoint, headers=WRITE, json={"reference": "QA-PORTAL-JOB-01"})
        self.assertEqual(receipt.status_code, 201, receipt.json)
        self.assertEqual(self.client.post(endpoint, headers=WRITE, json={"reference": "QA-PORTAL-JOB-01"}).status_code, 200)
        receipt_id = receipt.json["id"]
        uploaded = self.client.get(progress).json["marketplaces"]["myntra"]
        self.assertEqual(uploaded["stage"], "uploaded")
        self.assertTrue(uploaded["evidence_required"])
        prefix = BASE + f"portal-receipts/{receipt_id}"
        data = b"VENDOR ARTICLE NUMBER,STATUS,SYSTEM ERROR MESSAGE\nM-001,FAILED,Check colour dropdown\nOTHER-SKU,PASSED,\n"
        probe = self.client.post(prefix + "/preview", headers=WRITE, data={"file": (io.BytesIO(data), "qc.csv")})
        self.assertEqual(probe.status_code, 200, probe.json)
        self.assertEqual(probe.json["columns"], {"sku": 1, "status": 2, "message": 3})
        records = self.client.post(prefix + "/reports", headers=WRITE, data={
            "file": (io.BytesIO(data), "qc.csv"), "sheet": "Catalogue", "header": "1", "sku": "1", "status": "2", "message": "3",
        })
        self.assertEqual(records.status_code, 201, records.json)
        self.assertFalse(records.json["outcomes"]["all_reported_passed"])
        self.assertEqual(records.json["outcomes"]["outside_export"], 1)
        self.assertEqual(records.json["outcomes"]["rows"][0]["outcome"], "failed")
        marketplace = self.client.get(progress).json["marketplaces"]["myntra"]
        self.assertEqual(marketplace["stage"], "qc_failed")
        self.assertEqual(marketplace["finding"], "Check colour dropdown")
        self.assertFalse(marketplace["stale"])
        report_id = records.json["id"]
        self.assertEqual(self.client.get(BASE + f"portal-reports/{report_id}/download").data, data)
        self.assertEqual(self.other.get(BASE + f"portal-reports/{report_id}/download").status_code, 404)
        template = self.client.get(BASE + "templates").json["templates"][0]
        batch = {"template_id": template["id"], "skus": [product["sku"]]}
        preview = self.client.post(BASE + "listing/preview", headers=WRITE, json=batch).json
        self.assertEqual(self.edit(product, notes="Updated source notes", status="approved").status_code, 200)
        self.assertTrue(self.client.get(progress).json["marketplaces"]["myntra"]["stale"])
        batch.update(expected_revision=preview["revision"], expected_versions=preview["product_versions"])
        response = self.client.post(BASE + "listing/export", headers=WRITE, json={"batches": [batch]})
        self.assertEqual(response.status_code, 409, response.json)

    def test_meesho_ring_headers_map_to_manual_master_fields(self):
        fields = definitions("jewellery", taxonomy())
        expected = {
            "Manufacturer Address": "manufacturer_address", "Manufacturer Pincode": "manufacturer_pincode",
            "Packer Address": "packer_address", "Packer Pincode": "packer_pincode",
            "Importer Address": "importer_address", "Importer Pincode": "importer_pincode",
            "Generic Name": "generic_name", "Net Quantity (N)": "net_quantity_count",
            "Product Diameter": "product_diameter", "Product Dimension Unit": "product_dimension_unit",
            "Sizing": "sizing", "Trend": "trend",
        }
        for label, field in expected.items():
            with self.subTest(label=label):
                self.assertEqual(templates.infer_target(label, fields), field)
                self.assertTrue(fields[field]["manual"])

    def test_meesho_blank_status_is_not_acceptance(self):
        rows, outside = seller_portals.evidence_rows(
            b"SKU ID,ERROR STATUS,ERROR MESSAGE\nS-1,,\nS-2,PASSED,\n",
            "meesho-fixture.csv", "Catalogue", 1, {"sku": 1, "status": 2, "message": 3}, ["S-1", "S-2"],
        )
        self.assertEqual(outside, 0)
        self.assertEqual([row["outcome"] for row in rows], ["unreported", "passed"])

    def test_readiness_does_not_provision_or_contact_services_by_default(self):
        with patch.dict(os.environ, {
            "SELLER_AI_PROVIDERS": "openai", "SELLER_AI_OPENAI_MODEL": "fixture",
            "SELLER_AI_OPENAI_API_KEY": "secret-fixture", "SELLER_AI_SMTP_HOST": "smtp.example.test",
            "SELLER_AI_SMTP_FROM": "from@example.test", "SELLER_AI_SECURE_COOKIE": "1",
            "SELLER_AI_PUBLIC_URL": "https://staging.example.test/vidyora-ai",
        }, clear=True), patch("seller_ai.release.ai_ping") as vision, patch("seller_ai.release.get_json") as remote:
            report = release.status(org=self.org)
            self.assertEqual(next(row for row in report if row["check"] == "AI vision · openai")["status"], "configured")
            self.assertNotIn("secret-fixture", json.dumps(report))
            vision.assert_not_called()
            remote.assert_not_called()
