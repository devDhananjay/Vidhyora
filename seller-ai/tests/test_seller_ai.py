import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZIP_DEFLATED, ZipFile

from openpyxl import Workbook, load_workbook
from PIL import Image

from seller_ai import ai, spreadsheets
from seller_ai.app import create_app
from seller_ai.catalogue import Invalid, taxonomy
from seller_ai.db import connect, create_owner
from seller_ai.worker import process_one

WRITE = {"X-Seller-AI": "1"}
BASE = "/vidyora-ai/api/"
PASSWORD = "A long fixture passphrase"
MOCK = [ai.Provider("development", "local-notes-v1")]


def image_file(colour="blue"):
    stream = io.BytesIO()
    Image.new("RGB", (20, 16), colour).save(stream, "PNG")
    stream.seek(0)
    return stream


def workbook_fixture():
    workbook = Workbook()
    instructions = workbook.active
    instructions.title = "__INSTRUCTIONS"
    instructions.append(["Development fixture — not a marketplace template"])
    sheet = workbook.create_sheet("All 39 SKUs")
    sheet.append(["Development fixture"])
    sheet.append([""])
    sheet.append([""])
    sheet.append(["Seller SKU", "Flipkart product title", "Flipkart category", "Flipkart MRP ₹", "VIDYORA photo 1 URL"])
    sheet.append(["SKU-1", "Silver ring", "Ring", 499, "https://example.test/image.jpg"])
    sheet.append(["sku-1", "Repeat", "Ring", 550])
    sheet.append(["SKU-2", "=1+1", "Shirt", "unknown"])
    workbook.create_sheet("masterdata").sheet_state = "hidden"
    output = io.BytesIO()
    workbook.save(output)
    output.seek(0)
    return output


class SellerFlow(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "test.sqlite3"
        self.app = create_app({"TESTING": True, "DATABASE": self.path,
                               "PROVIDERS": MOCK, "FILE_LIMIT": 1024 * 1024})
        self.db = connect(self.path)
        self.addCleanup(self.db.close)
        self.org = create_owner(self.db, "seller@example.test", PASSWORD, "Seller test")
        self.other_org = create_owner(self.db, "other@example.test", PASSWORD, "Other seller")
        self.client = self.app.test_client()
        self.other = self.app.test_client()
        self.login(self.client, "seller@example.test")
        self.login(self.other, "other@example.test")

    def login(self, client, email):
        response = client.post(BASE + "login", json={"email": email, "password": PASSWORD}, headers=WRITE)
        self.assertEqual(response.status_code, 200, response.json)
        self.assertIn("HttpOnly", response.headers["Set-Cookie"])
        self.assertIn("SameSite=Lax", response.headers["Set-Cookie"])

    def add(self, sku="SHIRT-1", notes="shirt with unknown brand"):
        response = self.client.post(BASE + "products", json={"sku": sku, "notes": notes}, headers=WRITE)
        self.assertEqual(response.status_code, 201, response.json)
        return response.json["product"]

    def queue(self, products):
        response = self.client.post(BASE + "jobs", json={"product_ids": products}, headers=WRITE)
        self.assertEqual(response.status_code, 202, response.json)
        return response.json["jobs"]

    def edit(self, row, **fields):
        payload = {key: row[key] for key in ("version", "sku", "category", "notes")}
        payload.update(fields)
        return self.client.patch(BASE + "products/" + row["id"], json=payload, headers=WRITE)

    def test_image_ai_review_and_private_export(self):
        row = self.add()
        pid = row["id"]
        path = BASE + "products/" + pid
        response = self.client.post(path + "/images", headers=WRITE, data={
            "files": [(image_file(), "front.png"), (image_file("white"), "back.png"), (image_file(), "duplicate.png")],
        })
        self.assertEqual(response.status_code, 200, response.json)
        images = response.json["product"]["images"]
        self.assertEqual(len(images), 2)
        image_path = path + "/images/" + images[0]["digest"]
        self.assertEqual(self.client.get(image_path).content_type, "image/jpeg")
        self.assertEqual(self.other.get(image_path).status_code, 404)
        self.assertEqual(self.client.get(image_path + "?original=1").data, image_file().read())
        jobs = self.queue([pid, pid])
        self.assertEqual(self.queue([pid]), jobs)
        self.assertTrue(process_one(self.db, MOCK, taxonomy(), .75))
        row = self.client.get(path).json["product"]
        self.assertEqual(row["category"], "shirt")
        self.assertNotIn("brand", row["attrs"])
        self.assertNotIn("fit", row["attrs"])
        self.assertEqual(row["attrs"]["name"]["source"], "development")
        self.assertEqual(self.edit(row, status="approved").status_code, 400)
        fields = {key: {"value": value["value"], "verify": True} for key, value in row["attrs"].items()}
        fields.update({
            "name": {"value": "Shirt", "verify": True}, "fit": {"value": "Slim", "verify": True},
            "description": {"value": "=1+1", "verify": True},
        })
        approved = self.edit(row, status="approved", fields=fields)
        self.assertEqual(approved.status_code, 200, approved.json)
        self.assertEqual(self.edit(row, status="draft").status_code, 409)
        self.assertEqual(self.other.get(path).status_code, 404)
        self.assertEqual(self.other.get(BASE + "products").json["total"], 0)
        self.assertEqual(self.client.get(BASE + "products?q=shirt").json["total"], 1)
        self.assertEqual(len(self.client.get(path + "/history").json["versions"]), 5)
        exported = self.client.get(BASE + "export")
        workbook = load_workbook(io.BytesIO(exported.data))
        evidence = list(workbook["Attribute Evidence"].iter_rows())
        description = next(line[2] for line in evidence if line[1].value == "description")
        self.assertEqual((description.value, description.data_type), ("=1+1", "s"))
        self.assertEqual(self.client.get(BASE + "dashboard").json["usage"]["attempts"], 1)

    def test_catalogue_import_header_provenance_and_repeat(self):
        preview = self.client.post(BASE + "import/preview", headers=WRITE, data={"file": (workbook_fixture(), "fixture.xlsx")})
        self.assertEqual(preview.json["header"], 4)
        self.assertEqual(preview.json["first"], 5)
        self.assertTrue(any(sheet["state"] == "hidden" for sheet in preview.json["sheets"]))

        def imported():
            return self.client.post(BASE + "import", headers=WRITE, data={
                "file": (workbook_fixture(), "fixture.xlsx"), "sheet": "All 39 SKUs", "header": "4", "first": "5",
            })
        result = imported()
        self.assertEqual(result.status_code, 200, result.json)
        self.assertEqual(len(result.json["created"]), 2)
        self.assertEqual(len(result.json["skipped"]), 1)
        self.assertEqual(len(imported().json["created"]), 0)
        first, second = [self.client.get(BASE + "products/" + p).json["product"] for p in result.json["created"]]
        self.assertEqual(first["attrs"]["image_urls"]["value"], "https://example.test/image.jpg")
        self.assertEqual(first["attrs"]["name"]["evidence"]["row"], 5)
        self.assertEqual(first["attrs"]["mrp"]["status"], "needs_review")
        self.assertNotIn("name", second["attrs"])
        self.assertEqual(second["attrs"]["mrp"]["status"], "conflict")
        self.assertEqual(self.edit(second, status="approved", fields={"name": {"value": "Shirt", "verify": True}}).status_code, 400)
        resolved = self.edit(second, status="approved", fields={
            "name": {"value": "Shirt", "verify": True}, "mrp": {"value": "", "verify": True}
        })
        self.assertEqual(resolved.status_code, 200, resolved.json)

    def test_bulk_partial_success_and_cancel(self):
        response = self.client.post(BASE + "bulk-images", headers=WRITE, data={
            "files": [(image_file(), "A-1.png"), (image_file("red"), "A-2.png"), (io.BytesIO(b"bad"), "A-3.png")]
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json["created"]), 2)
        self.assertEqual(len(response.json["skipped"]), 1)
        jobs = self.queue(response.json["created"])
        self.assertEqual(len(jobs), 2)
        self.assertEqual(self.other.post(BASE + f"jobs/{jobs[0]}/cancel", headers=WRITE).status_code, 409)
        self.assertEqual(self.client.post(BASE + f"jobs/{jobs[0]}/cancel", headers=WRITE).status_code, 200)
        self.assertTrue(process_one(self.db, MOCK, taxonomy(), .75))
        self.assertEqual({job["status"] for job in self.client.get(BASE + "jobs").json["jobs"]}, {"cancelled", "completed"})

    def test_worker_requeues_interruption_before_provider_contact(self):
        row = self.add()
        queued = self.queue([row["id"]])[0]
        self.db.execute("UPDATE jobs SET status='running',started=0 WHERE org_id=? AND id=?", (self.org, queued))
        self.assertTrue(process_one(self.db, MOCK, taxonomy(), .75))
        self.assertEqual(self.db.execute("SELECT status FROM jobs WHERE id=?", (queued,)).fetchone()[0], "completed")

    def test_job_failure_retry_recovery_cache_and_stale_product(self):
        row = self.add()
        self.queue([row["id"]])
        upstream = [ai.Provider("openai", "mock-model")]
        with patch("seller_ai.ai.provider_request", side_effect=ai.ProviderFailure("Network interrupted")):
            process_one(self.db, upstream, taxonomy(), .75)
        self.assertEqual(self.client.get(BASE + "jobs").json["jobs"][0]["status"], "failed")
        retry = self.queue([row["id"]])[0]
        self.db.execute("UPDATE jobs SET status='running',started=0 WHERE org_id=? AND id=?", (self.org, retry))
        self.db.execute("INSERT INTO active_analyses VALUES (?,?,?)", (self.org, "provider-interrupted", retry))
        self.assertFalse(process_one(self.db, MOCK, taxonomy(), .75))
        self.assertEqual(self.db.execute("SELECT status FROM jobs WHERE id=?", (retry,)).fetchone()[0], "failed")
        self.queue([row["id"]])
        self.assertEqual(self.edit(row, notes="shirt updated").status_code, 200)
        self.assertTrue(process_one(self.db, MOCK, taxonomy(), .75))
        self.assertTrue(self.db.execute("SELECT 1 FROM jobs WHERE org_id=? AND status='cancelled'", (self.org,)).fetchone())
        self.queue([row["id"]])
        process_one(self.db, MOCK, taxonomy(), .75)
        copy = self.add("SHIRT-2", notes="shirt updated")
        self.queue([copy["id"]])
        process_one(self.db, MOCK, taxonomy(), .75)
        self.assertEqual(self.client.get(BASE + "dashboard").json["usage"]["attempts"], 2)
        self.assertTrue(self.db.execute("SELECT 1 FROM jobs WHERE message='Used cached observations.'").fetchone())

    def test_rejects_invalid_auth_duplicate_upload_and_archive(self):
        outsider = self.app.test_client()
        self.assertEqual(outsider.get(BASE + "products").status_code, 401)
        self.assertEqual(outsider.post(BASE + "login", json={}).status_code, 403)
        self.assertEqual(self.client.post(BASE + "products", json={}).status_code, 403)
        row = self.add()
        self.assertEqual(self.client.post(BASE + "products", json={"sku": "shirt-1"}, headers=WRITE).status_code, 409)
        with patch.dict(self.app.config, {"FILE_LIMIT": 8}):
            response = self.client.post(BASE + "products/" + row["id"] + "/images", headers=WRITE,
                                        data={"files": (image_file(), "front.png")})
            self.assertEqual(response.status_code, 400)
        self.assertEqual(self.edit(row, status="archived").status_code, 200)
        self.assertEqual(self.client.get(BASE + "products").json["total"], 0)
        self.assertEqual(self.client.get(BASE + "products?status=archived").json["total"], 1)
        self.assertEqual(self.client.post(BASE + "logout", headers=WRITE).status_code, 200)
        self.assertEqual(self.client.get(BASE + "dashboard").status_code, 401)

    def test_delete_parties_image_urls_and_approve_strips_suggestions(self):
        import os
        os.environ["SELLER_AI_PUBLIC_URL"] = "https://vidyora.co.in/vidyora-ai"
        row = self.add("CATALOGUE-UX-1")
        uploaded = self.client.post(BASE + f"products/{row['id']}/images", headers=WRITE, data={
            "files": (image_file("teal"), "shot.png"),
        })
        self.assertEqual(uploaded.status_code, 200, uploaded.json)
        urls = uploaded.json["product"]["attrs"]["image_urls"]
        self.assertEqual(urls["status"], "verified")
        self.assertIn("https://vidyora.co.in/vidyora-ai/shared-product-images/", urls["value"])

        created = self.client.post(BASE + "parties", headers=WRITE, json={
            "kind": "importer", "name": "Jaipur Imports", "address": "Sitapura", "pincode": "302022",
        })
        self.assertIn(created.status_code, (200, 201), created.json)
        listed = self.client.get(BASE + "parties?kind=importer")
        self.assertEqual(listed.json["parties"][0]["name"], "Jaipur Imports")

        product = uploaded.json["product"]
        approved = self.client.patch(BASE + f"products/{row['id']}", headers=WRITE, json={
            "version": product["version"], "sku": product["sku"], "notes": product.get("notes") or "",
            "category": "shirt", "status": "approved",
            "fields": {"name": {"value": "Teal shirt", "verify": True}},
        })
        self.assertEqual(approved.status_code, 200, approved.json)
        attrs = approved.json["product"]["attrs"]
        self.assertEqual(approved.json["product"]["status"], "approved")
        self.assertEqual(attrs["name"]["status"], "verified")
        self.assertTrue(all(item["status"] == "verified" for item in attrs.values()))

        other = self.add("CATALOGUE-UX-2")
        third = self.add("CATALOGUE-UX-3")
        bulk = self.client.post(BASE + "products/bulk-delete", headers=WRITE, json={
            "product_ids": [other["id"], third["id"]],
        })
        self.assertEqual(bulk.status_code, 200, bulk.json)
        self.assertEqual(len(bulk.json["deleted"]), 2)
        self.assertEqual(self.client.delete(BASE + f"products/{row['id']}", headers=WRITE).status_code, 400)
        archived = self.client.patch(BASE + f"products/{row['id']}", headers=WRITE, json={
            "version": approved.json["product"]["version"], "sku": "CATALOGUE-UX-1",
            "notes": "", "category": "shirt", "status": "archived", "fields": {},
        })
        self.assertEqual(archived.status_code, 200, archived.json)
        self.assertEqual(self.client.delete(BASE + f"products/{row['id']}", headers=WRITE).status_code, 200)


class EngineTests(unittest.TestCase):
    def test_model_routing_retries_and_drops_unsupported_fields(self):
        plausible = {"key": "colour", "value": "Blue", "confidence": .9, "source": "image", "evidence": "Blue fabric"}
        unsafe = plausible | {"key": "mrp", "value": "399"}
        assumed_hsn = plausible | {"key": "hsn", "value": "62052000"}
        brand = plausible | {"key": "brand", "value": "Vidyora", "source": "seller_notes", "evidence": "Brand: Vidyora"}
        assumed_material = plausible | {"key": "material", "value": "Cotton"}
        unsupported_text = plausible | {"key": "name", "value": "Blue shirt", "source": "seller_notes"}
        result = {"category": "shirt", "confidence": .8, "attributes": [
            plausible, unsafe, assumed_hsn, unsupported_text, brand, assumed_material,
        ]}
        events = []
        with patch("seller_ai.ai.time.sleep"), patch("seller_ai.ai.provider_request", side_effect=[
            ai.ProviderFailure("Rate limited", retry=True, fallback=True),
            ai.ProviderFailure("Rate limited", retry=True, fallback=True),
            (json.dumps(result), 45, 34),
        ]):
            output = ai.analyze([ai.Provider("openai", "mock"), ai.Provider("gemini", "mock")],
                                "Brand: Vidyora", [("digest", b"image")], "other", taxonomy(), .75,
                                lambda provider, outcome, *_: events.append((provider.name, outcome)))
        self.assertEqual(output["category"], "shirt")
        self.assertEqual(output["attributes"]["colour"]["value"], "Blue")
        self.assertEqual(output["attributes"]["brand"]["value"], "Vidyora")
        self.assertNotIn("fit", output["attributes"])
        self.assertNotIn("material", output["attributes"])
        self.assertNotIn("mrp", output["attributes"])
        self.assertNotIn("country_of_origin", output["attributes"])
        hsn = output["attributes"]["hsn"]
        self.assertNotEqual(hsn["value"], assumed_hsn["value"])
        self.assertEqual(hsn["source"], "category_default")
        self.assertEqual(hsn["status"], "ai_suggested")
        self.assertIn("questions", output)
        self.assertEqual(events, [("openai", "failed"), ("openai", "failed"), ("gemini", "completed")])

    def test_refusal_conflicts_and_unverifiable_category(self):
        base = {"key": "colour", "value": "Blue", "confidence": .9, "source": "image", "evidence": "Colour swatch"}
        response = {"category": "shirt", "confidence": .47, "attributes": [base, base | {"value": "Red"}]}
        result = ai.normalize_result(response, "other", taxonomy(), "", True, .75)
        self.assertEqual(result["category"], "other")
        self.assertEqual(result["attributes"]["colour"]["status"], "conflict")
        with self.assertRaises(ai.ProviderFailure):
            ai.normalize_result({"category": [], "confidence": 1}, "other", taxonomy(), "", False, .75)

    def test_representative_seed_categories(self):
        categories = taxonomy()
        for text, wanted in [("shirt", "shirt"), ("saree", "saree"), ("shoes", "footwear"), ("ring", "jewellery"),
                             ("headphones", "headphones"), ("phone case", "mobile_accessories"),
                             ("kitchen utensils", "kitchenware"), ("dining table", "furniture"),
                             ("skincare", "beauty"), ("toy", "toys")]:
            with self.subTest(text=text):
                self.assertEqual(ai.development_result(text, categories)["category"], wanted)

    def test_csv_and_large_expansion_block(self):
        file = b'Seller SKU,Product Name,Category\nA-01,"Blue, cotton shirt",Shirt\n'
        rows, skipped = spreadsheets.records(file, "fixture.csv", None, 1, 2, taxonomy())
        self.assertEqual(rows[0][3]["name"]["value"], "Blue, cotton shirt")
        self.assertEqual(skipped, [])
        data = io.BytesIO()
        with ZipFile(data, "w", ZIP_DEFLATED) as archive:
            archive.writestr("xl/workbook.xml", bytes(49 * 1024 * 1024))
        with self.assertRaisesRegex(Invalid, "too large"):
            spreadsheets.sample(data.getvalue(), "large.xlsx")

    def test_meesho_multiline_headers_and_example_row(self):
        workbook = Workbook()
        workbook.active.title = "Instructions"
        workbook.active.append(["Development fixture — not a marketplace template"])
        sheet = workbook.create_sheet("Rings-Fill this")
        sheet.append(["Ring listing guide"])
        sheet.append(["Compulsory", "Optional", "Optional", "Compulsory"])
        sheet.append(["\nProduct Name\n\nEnter the title", "\nSKU ID\n\nSeller identifier",
                      "\nImage 1 (Front)\n\nImage URL", "\nMeesho Price\n\nPrice"])
        sheet.append(["Example title", "EXAMPLE-SKU", "", "Example amount"])
        sheet.append(["Seller ring", "RING-15", "https://example.test/ring.jpg", "499"])
        output = io.BytesIO()
        workbook.save(output)
        data = output.getvalue()
        preview = spreadsheets.sample(data, "meesho-development-fixture.xlsx")
        self.assertEqual((preview["sheet"], preview["header"], preview["first"]), ("Rings-Fill this", 3, 5))
        rows, skipped = spreadsheets.records(data, "fixture.xlsx", preview["sheet"], preview["header"], preview["first"], taxonomy())
        self.assertFalse(skipped)
        self.assertEqual(len(rows), 1)
        _, sku, category, attrs = rows[0]
        self.assertEqual((sku, category), ("RING-15", "jewellery"))
        self.assertEqual(attrs["selling_price"]["value"], 499)
        self.assertEqual(attrs["image_urls"]["value"], "https://example.test/ring.jpg")
