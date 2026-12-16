import json
import tempfile
import unittest
from io import BytesIO
from pathlib import Path

from seller_ai import catalogue_imports
from seller_ai.app import create_app
from seller_ai.catalogue import taxonomy
from seller_ai.db import connect, create_owner


BASE = "/vidyora-ai/api/"
ACTION = {"X-Seller-AI": "1"}


class CatalogueImportRuns(unittest.TestCase):
    def setUp(self):
        local = tempfile.TemporaryDirectory()
        self.addCleanup(local.cleanup)
        self.path = Path(local.name) / "catalogue.sqlite3"
        self.app = create_app({"DATABASE": self.path, "PREFIX": "/vidyora-ai"})
        self.connection = connect(self.path)
        self.addCleanup(lambda: self.connection.close())
        self.client = self.app.test_client()
        self.other = self.app.test_client()
        for user, client in (("first", self.client), ("other", self.other)):
            email = f"{user}@example.test"
            password = "test-only-passphrase"
            create_owner(self.connection, email, password, user)
            self.assertEqual(client.post(BASE + "login", json={"email": email, "password": password},
                                         headers=ACTION).status_code, 200)

    def enqueue(self, content, columns=None):
        result = self.client.post(BASE + "import/runs", headers=ACTION, data={
            "file": (BytesIO(content), "catalogue.csv"), "columns": json.dumps(columns or {}),
        })
        self.assertIn(result.status_code, (200, 202), result.json)
        return result.json["run"]["id"]

    def step(self):
        return catalogue_imports.process(self.connection, taxonomy())

    def test_10000_rows_resume_and_request_deduplication(self):
        workbook = ("Ref,Label,Category\n" + "".join(
            f"TEST-{index},Sample product {index},Shirt\n" for index in range(10000))).encode()
        run_id = self.enqueue(workbook, {"sku": 1, "name": 2})
        self.assertEqual(self.enqueue(workbook, {"sku": 1, "name": 2}), run_id)
        route = BASE + "import/runs/" + run_id
        self.assertEqual(self.other.get(route).status_code, 404)
        self.assertTrue(self.step())
        self.assertEqual(self.client.get(route).json["run"]["counts"], {"new": 10000})
        self.assertEqual(self.client.post(route + "/apply", json={"update_existing": False}, headers=ACTION).status_code, 202)
        self.assertTrue(self.step())
        self.connection.close()
        self.connection = connect(self.path)
        self.assertEqual(self.client.get(route).json["run"]["counts"]["added"], 200)
        while self.step():
            pass
        self.assertEqual(self.client.get(route).json["run"]["counts"], {"added": 10000})
        self.assertEqual(self.client.get(BASE + "products").json["total"], 10000)

    def test_preview_diff_and_stale_product_conflict(self):
        existing = self.client.post(BASE + "import", headers=ACTION, data={
            "file": (BytesIO(b"Seller SKU,Product Name,Category\nSKU-1,Old title,Shirt\n"), "catalogue.csv"),
        }).json["created"][0]
        run_id = self.enqueue(b"Seller SKU,Product Name,Category\nSKU-1,New title,Shirt\nSKU-1,Duplicate,Shirt\n")
        route = BASE + "import/runs/" + run_id
        self.assertTrue(self.step())
        rows = self.client.get(route).json["run"]["samples"]
        self.assertEqual(rows[0]["changes"], [{"field": "name", "before": "Old title", "after": "New title"}])
        with self.connection:
            self.connection.execute("UPDATE products SET version=version+1 WHERE id=?", (existing,))
        self.client.post(route + "/apply", json={"update_existing": True}, headers=ACTION)
        while self.step():
            pass
        self.assertEqual(self.client.get(route).json["run"]["counts"], {"rejected": 2})
        self.assertEqual(self.client.get(BASE + "products/" + existing).json["product"]["attrs"]["name"]["value"], "Old title")
        with self.client.get(route + "/errors") as result:
            self.assertEqual(result.data[:2], b"PK")
