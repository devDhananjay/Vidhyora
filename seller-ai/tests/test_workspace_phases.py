import hashlib
import hmac
import io
import os
import json
import time
import unittest
from unittest.mock import patch
from zipfile import ZIP_DEFLATED, ZipFile

from openpyxl import Workbook, load_workbook
from openpyxl.worksheet.datavalidation import DataValidation
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from seller_ai.catalogue import taxonomy
from seller_ai.db import digest, now
from seller_ai.templates import worksheet_path
from seller_ai.worker import process_one
import test_seller_ai as phase_one
from test_seller_ai import BASE, MOCK, PASSWORD, WRITE, image_file


def listing_fixture():
    book = Workbook()
    sheet = book.active
    sheet.title = "Listing"
    sheet.append(["Seller SKU", "Product Name", "Colour", "MRP", "Parent SKU"])
    sheet["F2"] = "=1+1"
    lookup = book.create_sheet("Values")
    lookup.append(["Blue", "Red"])
    lookup.sheet_state = "hidden"
    choices = DataValidation(type="list", formula1="'Values'!$A$1:$B$1")
    choices.add("C2:C20")
    sheet.add_data_validation(choices)
    output = io.BytesIO()
    book.save(output)
    return output.getvalue()


def fixture_pdf():
    writer = PdfWriter()
    page = writer.add_blank_page(width=300, height=300)
    font = DictionaryObject({NameObject("/Type"): NameObject("/Font"),
                             NameObject("/Subtype"): NameObject("/Type1"),
                             NameObject("/BaseFont"): NameObject("/Helvetica")})
    page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({
        NameObject("/F1"): writer._add_object(font),
    })})
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 14 Tf 20 200 Td (Blue shirt catalogue evidence) Tj ET")
    page[NameObject("/Contents")] = writer._add_object(stream)
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


class WorkspacePhases(unittest.TestCase):
    setUp = phase_one.SellerFlow.setUp
    login = phase_one.SellerFlow.login
    add = phase_one.SellerFlow.add
    edit = phase_one.SellerFlow.edit
    queue = phase_one.SellerFlow.queue

    def post(self, path, **data):
        return self.client.post(BASE + path, json=data, headers=WRITE)

    def get(self, path):
        return self.client.get(BASE + path)

    def approve(self, row, colour="Blue"):
        result = self.edit(row, category="shirt", status="approved", fields={
            "name": {"value": "Seller Shirt", "verify": True},
            "colour": {"value": colour, "verify": True},
            "mrp": {"value": "600", "verify": True},
        })
        self.assertEqual(result.status_code, 200, result.json)
        return result.json["product"]

    def new_template(self, file, label="Shirt listing", marketplace="myntra"):
        response = self.client.post(BASE + "templates", headers=WRITE, data={
            "file": (io.BytesIO(file), "development-fixture.xlsx"), "marketplace": marketplace, "category": "shirt",
            "label": label, "sheet": "Listing", "header": "1", "first": "2",
        })
        self.assertIn(response.status_code, {200, 201}, response.json)
        return response.json["template"]

    def review_template(self, template):
        fields = template["settings"]["fields"]
        for field in fields:
            field["required"] = field["label"] in {"Seller SKU", "Product Name"}
        response = self.client.patch(BASE + "templates/" + template["id"], headers=WRITE,
                                     json={"revision": template["revision"], "fields": fields})
        self.assertEqual(response.status_code, 200, response.json)
        return response.json["template"]

    def test_template_export_validation_and_workbook_package_preservation(self):
        original = listing_fixture()
        template = self.new_template(original)
        self.assertEqual(template["settings"]["fields"][2]["rules"][0]["options"], ["Blue", "Red"])
        approved = self.approve(self.add())
        selection = {"template_id": template["id"], "skus": [approved["sku"]]}
        blocked = self.post("listing/export", batches=[selection])
        self.assertEqual(blocked.status_code, 422, blocked.json)
        template = self.review_template(template)
        preview = self.post("listing/preview", **selection)
        self.assertEqual(preview.status_code, 200, preview.json)
        self.assertEqual(preview.json["issues"], [])
        generated = self.post("listing/export", batches=[selection])
        self.assertEqual(generated.status_code, 201, generated.json)
        export_id = generated.json["exports"][0]["id"]
        endpoint = f"listing/exports/{export_id}/download"
        result = self.get(endpoint)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(self.other.get(BASE + endpoint).status_code, 404)
        zipped = self.get("listing/zip?id=" + export_id)
        self.assertTrue(zipped.data.startswith(b"PK"))
        generated_book = load_workbook(io.BytesIO(result.data))
        self.assertEqual(generated_book["Listing"]["A2"].value, approved["sku"])
        self.assertEqual(generated_book["Listing"]["F2"].value, "=1+1")
        self.assertEqual(generated_book["Values"].sheet_state, "hidden")
        self.assertEqual(str(generated_book["Listing"].data_validations.dataValidation[0].sqref), "C2:C20")
        with ZipFile(io.BytesIO(original)) as before, ZipFile(io.BytesIO(result.data)) as after:
            selected = worksheet_path(before, "Listing")
            self.assertEqual(before.namelist(), after.namelist())
            for path in before.namelist():
                if path != selected:
                    self.assertEqual(before.read(path), after.read(path))
        invalid = self.approve(self.add("WRONG-COLOUR"), colour="Green")
        result = self.post("listing/export", batches=[{"template_id": template["id"], "skus": [invalid["sku"]]}])
        self.assertEqual(result.status_code, 422)
        self.assertIn("dropdown", result.json["issues"][0]["message"])

    def test_variant_generation_values_and_template_export(self):
        row = self.approve(self.add())
        path = "products/" + row["id"] + "/variants"
        response = self.post(path, dimensions={"colour": ["Blue", "Red"], "size": ["S", "M"]})
        self.assertEqual(response.json["created"], 4)
        self.assertEqual(self.post(path, dimensions={"colour": ["Blue", "Red"], "size": ["S", "M"]}).json["created"], 0)
        self.assertEqual(self.other.get(BASE + path).status_code, 404)
        child = self.get(path).json["variants"][0]
        updated = self.client.patch(BASE + path + "/" + child["sku"], headers=WRITE, json={"price": 399, "stock": 5})
        self.assertEqual(updated.status_code, 200, updated.json)
        marketplace = self.review_template(self.new_template(listing_fixture()))
        listing = self.post("listing/preview", template_id=marketplace["id"], skus=[child["sku"]])
        self.assertEqual(listing.status_code, 200, listing.json)
        self.assertEqual(listing.json["rows"][0]["values"]["Parent SKU"], row["sku"])

    def test_pdf_evidence_grouped_upload_content_and_primary_image(self):
        pdf = fixture_pdf()
        preview = self.client.post(BASE + "pdf/preview", headers=WRITE, data={"file": (io.BytesIO(pdf), "catalogue.pdf")})
        self.assertIn("shirt", preview.json["pages"][0]["text"])
        imported = self.client.post(BASE + "pdf/import", headers=WRITE, data={
            "file": (io.BytesIO(pdf), "catalogue.pdf"), "assignments": json.dumps([{"page": 1, "sku": "PDF-1"}]),
        })
        self.assertEqual(imported.status_code, 200, imported.json)
        pid = imported.json["created"][0]
        self.queue([pid])
        self.assertTrue(process_one(self.db, MOCK, taxonomy(), .75))
        self.assertEqual(self.get("products/" + pid).json["product"]["category"], "shirt")
        sources = self.get("products/" + pid + "/documents").json["documents"]
        self.assertEqual(self.get("products/" + pid + "/documents/" + sources[0]["digest"]).data, pdf)

        archive = io.BytesIO()
        with ZipFile(archive, "w", ZIP_DEFLATED) as output:
            output.writestr("GROUP-001/front.png", image_file("red").read())
            output.writestr("GROUP-001/back.png", image_file("blue").read())
        archive.seek(0)
        grouped = self.client.post(BASE + "bulk-image-groups", headers=WRITE, data={"archive": (archive, "group.zip")})
        self.assertEqual(grouped.status_code, 200, grouped.json)
        sku = grouped.json["created"][0]
        images = self.get("products/" + sku).json["product"]["images"]
        self.assertEqual(len(images), 2)
        self.assertEqual(self.post("products/" + sku + "/primary-image", digest=images[1]["digest"]).status_code, 200)
        self.assertEqual(self.get("products/" + sku).json["product"]["images"][0]["digest"], images[1]["digest"])

        row = self.approve(self.add("CONTENT-1"))
        generated = self.post("products/" + row["id"] + "/content", marketplace="myntra", language="hi", tone="informative")
        self.assertEqual(generated.status_code, 201, generated.json)
        self.assertIn("रंग", generated.json["content"]["description"])
        self.assertEqual(generated.json["provider"], "development")

    def test_onboarding_invite_isolation_reset_and_admin_credit_reservations(self):
        self.assertEqual(self.other.get(BASE + "admin").status_code, 403)
        owner_id = self.db.execute("SELECT id FROM users WHERE email='seller@example.test'").fetchone()[0]
        self.db.execute("INSERT INTO platform_admins VALUES (?,?)", (owner_id, now()))
        self.assertEqual(self.get("admin").status_code, 200)
        change = self.post("admin/workspaces/" + self.org, plan="local", status="active", credit_delta=1)
        self.assertEqual(change.status_code, 200)
        row = self.add()
        job = self.queue([row["id"]])[0]
        self.assertEqual(self.get("billing").json["remaining"], 0)
        self.assertEqual(self.post("jobs/" + job + "/cancel").status_code, 200)
        self.assertEqual(self.get("billing").json["remaining"], 1)

        invited = self.post("team/invite", email="other@example.test")
        self.assertEqual(invited.status_code, 201, invited.json)
        token = invited.json["path"].rsplit("/", 1)[-1]
        joined = self.other.post(BASE + "account/complete", headers=WRITE, json={"token": token, "password": PASSWORD})
        self.assertEqual(joined.status_code, 200, joined.json)
        self.assertEqual(self.other.post(BASE + "workspaces/switch", headers=WRITE, json={"id": self.org}).status_code, 200)
        self.assertEqual(self.other.get(BASE + "products").json["total"], 1)
        self.assertEqual(self.other.post(BASE + "team/invite", headers=WRITE, json={"email": "extra@example.test"}).status_code, 403)
        self.assertEqual(self.other.get(BASE + "data-export").status_code, 403)

        reset_token = "x" * 43
        self.db.execute("INSERT INTO account_links VALUES (?,?,?,?,?,?,NULL)",
                        (digest(reset_token), "reset", "other@example.test", None, "{}", int(time.time()) + 60))
        reset = self.other.post(BASE + "account/complete", headers=WRITE,
                                json={"token": reset_token, "password": "new passphrase for tests"})
        self.assertEqual(reset.status_code, 200, reset.json)
        self.assertEqual(self.other.get(BASE + "products").status_code, 401)

    def test_authorized_trend_ingestion_and_versioned_reconciliation(self):
        report = b"keyword,category,metric,period,value\nshirt,apparel,orders,2026-10-01,10\nshirt,apparel,orders,2026-11-01,15\n"
        result = self.client.post(BASE + "trends/import", headers=WRITE, data={
            "file": (io.BytesIO(report), "orders.csv"), "marketplace": "amazon_in", "source": "Seller supplied fixture",
        })
        self.assertEqual(result.status_code, 201, result.json)
        observed = self.get("trends").json["observations"][0]
        self.assertEqual(observed["change_pct"], 50.0)
        self.assertEqual(self.other.get(BASE + "trends").json["observations"], [])

        row = self.approve(self.add())
        records = f"sku,stock,selling_price\n{row['sku']},13,525\n".encode()
        preview = self.client.post(BASE + "reconcile/preview", headers=WRITE, data={"file": (io.BytesIO(records), "reconcile.csv")})
        self.assertEqual(preview.status_code, 200, preview.json)
        applied = self.post("reconcile/apply", rows=preview.json["rows"])
        self.assertEqual(applied.status_code, 200, applied.json)
        self.assertEqual(self.post("reconcile/apply", rows=preview.json["rows"]).status_code, 409)
        latest = self.get("products/" + row["id"]).json["product"]
        self.assertEqual(latest["attrs"]["stock"]["value"], 13)
        self.assertEqual(latest["attrs"]["selling_price"]["value"], 525)


    def test_taxonomy_admin_and_conditional_required_fields(self):
        owner = self.db.execute("SELECT id FROM users WHERE email='seller@example.test'").fetchone()[0]
        self.db.execute("INSERT INTO platform_admins VALUES (?,?)", (owner, now()))
        response = self.client.put(BASE + "admin/taxonomy/case", headers=WRITE, json={
            "label": "Electronics / Cases", "aliases": ["Hard shell"],
            "fields": {"shell": {"options": ["Hard", "Soft"]},
                       "dimensions_note": {"required_if": {"field": "shell", "equals": "Hard"}}},
        })
        self.assertEqual(response.status_code, 200, response.json)
        self.assertIn("case", self.get("workspace").json["categories"])
        row = self.add()
        fields = {"name": {"value": "Case", "verify": True}, "shell": {"value": "Hard", "verify": True}}
        blocked = self.edit(row, category="case", status="approved", fields=fields)
        self.assertEqual(blocked.status_code, 400, blocked.json)
        fields["dimensions_note"] = {"value": "Seller confirmed fitting", "verify": True}
        self.assertEqual(self.edit(row, category="case", status="approved", fields=fields).status_code, 200)

    def test_sandbox_create_and_signed_event_without_real_payments(self):
        environment = {
            "SELLER_AI_RAZORPAY_TEST_ENABLED": "1",
            "SELLER_AI_RAZORPAY_TEST_KEY_ID": "rzp_test_fixture",
            "SELLER_AI_RAZORPAY_TEST_KEY_SECRET": "fixture-secret",
            "SELLER_AI_RAZORPAY_TEST_WEBHOOK_SECRET": "fixture-webhook",
            "SELLER_AI_RAZORPAY_TEST_PLANS": '{"local":"plan_fixture"}',
        }
        with patch.dict(os.environ, environment), patch("seller_ai.test_billing.create_remote", return_value={
            "id": "sub_fixture", "plan_id": "plan_fixture", "short_url": "https://rzp.io/i/fixture",
        }) as create:
            self.assertTrue(self.get("billing/test").json["enabled"])
            response = self.post("billing/test", plan="local")
            self.assertEqual(response.status_code, 201, response.json)
            self.assertEqual(self.post("billing/test", plan="local").status_code, 200)
            create.assert_called_once()
            payload = json.dumps({
                "event": "subscription.activated", "created_at": int(time.time()),
                "payload": {"subscription": {"entity": {"id": "sub_fixture", "plan_id": "plan_fixture", "status": "active"}}},
            }).encode()
            signature = hmac.new(b"fixture-webhook", payload, hashlib.sha256).hexdigest()
            path = BASE + "billing/test/webhook"
            self.assertEqual(self.client.post(path, data=payload).status_code, 403)
            headers = {"X-Razorpay-Signature": signature, "X-Razorpay-Event-Id": "evt_fixture"}
            self.assertEqual(self.client.post(path, data=payload, headers=headers).status_code, 200)
            self.assertTrue(self.client.post(path, data=payload, headers=headers).json["duplicate"])
            self.assertEqual(self.get("billing/test").json["subscriptions"][0]["status"], "active")
            self.assertIsNone(self.get("billing").json["remaining"])
        with patch.dict(os.environ, environment | {"SELLER_AI_RAZORPAY_TEST_KEY_ID": "rzp_live_fixture"}):
            self.assertFalse(self.get("billing/test").json["enabled"])

    def test_workspace_close_requires_explicit_confirmation_and_preserves_other_tenant(self):
        self.add()
        self.assertEqual(self.post("workspaces/close", password=PASSWORD, confirmation="wrong").status_code, 400)
        self.assertEqual(self.post("workspaces/close", password=PASSWORD, confirmation="Seller test").status_code, 400)
        closed = self.post("workspaces/close", password=PASSWORD, confirmation="Seller test", close_account=True)
        self.assertEqual(closed.status_code, 200, closed.json)
        self.assertEqual(self.get("products").status_code, 401)
        self.assertEqual(self.other.get(BASE + "products").status_code, 200)
