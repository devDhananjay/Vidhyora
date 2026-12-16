import io
import os
import unittest
from unittest.mock import patch

from openpyxl import Workbook

from seller_ai import amazon, amazon_orders, stock_outbox
import test_seller_ai as fixture
from test_seller_ai import BASE, WRITE


class MarketplaceOperations(unittest.TestCase):
    setUp = fixture.SellerFlow.setUp
    login = fixture.SellerFlow.login
    add = fixture.SellerFlow.add
    edit = fixture.SellerFlow.edit

    def post(self, path, data, client=None):
        return (client or self.client).post(BASE + path, headers=WRITE, json=data)

    def approved(self, sku):
        product = self.add(sku)
        result = self.edit(product, status="approved", category="jewellery", fields={
            "name": {"value": "Fixture Ring", "verify": True}, "stock": {"value": 10, "verify": True},
        })
        self.assertEqual(result.status_code, 200, result.json)
        return result.json["product"]

    def config(self):
        return patch.dict(os.environ, {
            "SELLER_AI_AMAZON_ENABLED": "1", "SELLER_AI_AMAZON_ORG_ID": self.org,
            "SELLER_AI_AMAZON_SELLER_ID": "SELLER123", "SELLER_AI_AMAZON_LWA_CLIENT_ID": "fixture",
            "SELLER_AI_AMAZON_LWA_CLIENT_SECRET": "fixture", "SELLER_AI_AMAZON_LWA_REFRESH_TOKEN": "fixture",
            "SELLER_AI_AMAZON_ALLOW_LIVE": "1",
        })

    def validate(self, product):
        entry = self.post("amazon/validate", {"product_id": product["id"], "template": {
            "productType": "RING", "attributes": {"item_name": [{"value": {"$field": "name"}}]},
        }})
        self.assertEqual(entry.json["status"], "accepted", entry.json)
        return entry.json["id"]

    def test_batch_is_idempotent_verifies_version_and_holds_uncertain_outcome(self):
        first, second = self.approved("RING-ONE"), self.approved("RING-TWO")
        with self.config(), patch("seller_ai.amazon.listing_request", side_effect=[
            {"status": "VALID"}, {"status": "VALID"}, amazon.UpstreamError("Connection lost.", uncertain=True)
        ]) as upstream:
            selection = [self.validate(first), self.validate(second)]
            payload = {"request_id": "b" * 32, "validation_ids": selection, "confirm_live": True}
            self.assertEqual(self.post("amazon/batches", payload, self.other).status_code, 400)
            self.assertEqual(len(self.client.get(BASE + "amazon/batches").json["eligible"]), 2)
            self.assertEqual(self.post("amazon/batches", payload).status_code, 202)
            self.assertTrue(self.post("amazon/batches", payload).json["duplicate"])
            self.assertEqual(upstream.call_count, 2)
            self.assertEqual(self.edit(second, status="approved", notes="New evidence").status_code, 200)
            self.assertTrue(amazon.process_queued(self.db))
            self.assertTrue(amazon.process_queued(self.db))
            self.assertFalse(amazon.process_queued(self.db))
            self.assertEqual(upstream.call_count, 3)
            records = self.client.get(BASE + "amazon/batches").json["batches"][0]["entries"]
            self.assertEqual([row["status"] for row in records], ["unknown", "blocked"])
            self.assertEqual(self.post("amazon/publish", {"validation_id": selection[0], "confirm_sku": first["sku"]}).status_code, 409)

    def test_batch_cancel_stops_unsent_rows_and_disabled_flag_blocks_live_writes(self):
        first = self.approved("RING-CANCEL")
        with self.config(), patch("seller_ai.amazon.listing_request", return_value={"status": "VALID"}) as upstream:
            payload = {"request_id": "c" * 32, "validation_ids": [self.validate(first)], "confirm_live": True}
            with patch.dict(os.environ, {"SELLER_AI_AMAZON_ALLOW_LIVE": "0"}):
                self.assertEqual(self.post("amazon/batches", payload).status_code, 403)
            self.assertEqual(self.post("amazon/batches", payload).status_code, 202)
            self.assertEqual(self.post("amazon/batches/" + payload["request_id"] + "/cancel", {}).json["cancelled"], 1)
            self.assertFalse(amazon.process_queued(self.db))
            self.assertEqual(upstream.call_count, 1)

    def test_inventory_updates_only_existing_default_location_and_verified_current_stock(self):
        product = self.approved("RING-MFN")
        remote = {"sku": product["sku"], "fulfillmentAvailability": [{"fulfillmentChannelCode": "DEFAULT", "quantity": 12}]}
        with self.config(), patch("seller_ai.amazon.listing_request", side_effect=[
            remote, remote, {"status": "ACCEPTED"}, {"sku": product["sku"], "fulfillmentAvailability": [
                {"fulfillmentChannelCode": "AMAZON_IN", "quantity": 12},
            ]},
        ]) as upstream:
            request = {"product_id": product["id"]}
            preview = self.post("amazon/inventory", request)
            self.assertEqual((preview.json["before"], preview.json["after"]), (12, 10))
            update = request | {"submit": True, "confirm_sku": product["sku"], "version": preview.json["version"]}
            self.assertEqual(self.post("amazon/inventory", update | {"version": 0}).status_code, 409)
            self.assertEqual(self.post("amazon/inventory", update).json["status"], "accepted")
            self.assertEqual(upstream.call_args.kwargs, {"preview": False, "patch": True})
            self.assertEqual(upstream.call_args.args[2]["patches"][0]["value"][0]["quantity"], 10)
            self.assertEqual(self.post("amazon/inventory", update).status_code, 400)

    def preview_stock(self, channel, lines):
        csv = "order_id,line_id,sku,source_version,reserved_units\n" + "\n".join(lines) + "\n"
        return self.client.post(BASE + "order-stock/preview", headers=WRITE, data={
            "marketplace": channel, "file": (io.BytesIO(csv.encode()), "orders.csv"),
        })

    def test_stock_snapshots_are_idempotent_versioned_and_restore_partial_cancellation(self):
        product = self.approved("RING-COUNT")
        content = self.preview_stock("amazon_in", ["A1,L1,RING-COUNT,1,3"])
        self.assertEqual(content.status_code, 200, content.json)
        rows = content.json["rows"]
        self.assertEqual(content.json["changes"][0]["stock"], 7)
        payload = {"marketplace": "amazon_in", "rows": rows, "confirm": True}
        self.assertEqual(self.post("order-stock/apply", payload, self.other).status_code, 400)
        self.assertEqual(self.post("order-stock/apply", payload).json["recorded"], 1)
        self.assertEqual(self.post("order-stock/apply", payload).json["recorded"], 0)
        self.assertEqual(self.preview_stock("amazon_in", ["A1,L1,RING-COUNT,1,2"]).status_code, 400)
        self.assertEqual(self.preview_stock("flipkart", ["A1,L1,RING-COUNT,1,99"]).status_code, 400)

        cancellation = self.preview_stock("amazon_in", ["A1,L1,RING-COUNT,2,1"])
        self.assertEqual(cancellation.json["changes"][0]["stock"], 9)
        current = self.client.get(BASE + "products/" + product["id"]).json["product"]
        self.assertEqual(self.edit(current, status="approved", notes="Changed during review").status_code, 200)
        self.assertEqual(self.post("order-stock/apply", payload | {"rows": cancellation.json["rows"]}).status_code, 409)
        refreshed = self.preview_stock("amazon_in", ["A1,L1,RING-COUNT,2,1"])
        self.assertEqual(self.post("order-stock/apply", payload | {"rows": refreshed.json["rows"]}).status_code, 200)
        self.assertEqual(self.client.get(BASE + "order-stock").json["changes"][0]["current_stock"], 9)
        self.assertEqual(self.preview_stock("amazon_in", ["A1,L1,RING-COUNT,1,3"]).json["changes"], [])

    def test_variant_stock_updates_without_touching_parent_stock(self):
        product = self.approved("RING-VARIANTS")
        path = f"products/{product['id']}/variants"
        created = self.post(path, {"dimensions": {"ring_size": ["16", "17"]}})
        self.assertEqual(created.status_code, 201, created.json)
        sku = self.client.get(BASE + path).json["variants"][0]["sku"]
        self.assertEqual(self.client.patch(BASE + path + "/" + sku, headers=WRITE, json={"stock": 6}).status_code, 200)
        preview = self.preview_stock("meesho", [f"M1,L1,{sku},1,2"])
        self.assertEqual(preview.status_code, 200, preview.json)
        self.assertEqual(self.post("order-stock/apply", {"marketplace": "meesho", "rows": preview.json["rows"],
                                                        "confirm": True}).status_code, 200)
        self.assertEqual(self.client.get(BASE + path).json["variants"][0]["stock"], 4)
        self.assertEqual(self.client.get(BASE + "products/" + product["id"]).json["product"]["attrs"]["stock"]["value"], 10)

    def test_amazon_order_inbox_resumes_pages_and_requires_review_before_stock_changes(self):
        product = self.approved("RING-INBOX")
        order = {
            "orderId": "FIXTURE-ORDER",
            "lastUpdatedTime": "2026-01-01T02:00:00Z",
            "salesChannel": {"marketplaceId": amazon.MARKETPLACE},
            "fulfillment": {"fulfilledBy": "MERCHANT", "fulfillmentStatus": "UNSHIPPED"},
            "orderItems": [{"orderItemId": "LINE-ONE", "product": {"sellerSku": product["sku"]}, "quantityOrdered": 2}],
        }
        updated = order | {
            "lastUpdatedTime": "2026-01-01T03:00:00Z",
            "fulfillment": order["fulfillment"] | {"fulfillmentStatus": "CANCELLED"},
            "orderItems": [order["orderItems"][0] | {"fulfillment": {"quantityFulfilled": 1}}],
        }
        amazon_fulfilled = order | {"fulfillment": order["fulfillment"] | {"fulfilledBy": "AMAZON"}}
        self.assertEqual(amazon_orders.normalize(amazon_fulfilled), [])
        with self.config(), patch.dict(os.environ, {"SELLER_AI_AMAZON_ORDERS_START_UTC": "2026-01-01T00:00:00Z"}), patch(
            "seller_ai.amazon_orders.fetch_page", side_effect=[
                (amazon_orders.normalize(order), "next-page"),
                (amazon_orders.normalize(updated), None),
            ],
        ) as upstream:
            self.assertTrue(amazon_orders.poll(self.db))
            self.assertFalse(amazon_orders.poll(self.db))
            inbox = self.client.get(BASE + "order-stock/amazon-inbox").json
            self.assertEqual(inbox["orders"][0]["reserved_units"], 2)
            self.assertEqual(self.client.get(BASE + "products/" + product["id"]).json["product"]["attrs"]["stock"]["value"], 10)
            prior = self.post("order-stock/amazon-inbox/preview", {"rows": inbox["orders"]}).json
            self.db.execute("UPDATE amazon_order_sync SET next_poll=0 WHERE org_id=?", (self.org,))
            self.assertTrue(amazon_orders.poll(self.db))
            self.assertEqual(upstream.call_args.args[-1], "next-page")
            payload = {"marketplace": "amazon_in", "confirm": True, "source": "amazon_inbox"}
            self.assertEqual(self.post("order-stock/apply", payload | {"rows": prior["rows"]}).status_code, 400)
            latest = self.client.get(BASE + "order-stock/amazon-inbox").json
            self.assertEqual(latest["orders"][0]["reserved_units"], 1)
            preview = self.post("order-stock/amazon-inbox/preview", {"rows": latest["orders"]}).json
            applied = self.post("order-stock/apply", payload | {"rows": preview["rows"]})
            self.assertEqual(applied.json["changes"][0]["stock"], 9)
            self.assertEqual(self.client.get(BASE + "order-stock/amazon-inbox").json["orders"], [])

    def test_myntra_ring_requires_explicit_label_and_inch_measurement(self):
        product = self.approved("RING-LABEL-CHECK")
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = "Ring"
        sheet.append(["vendorSkuCode", "vendorArticleName", "is Standard Size present on Label", "Circumference ( Inches )"])
        upload = io.BytesIO()
        workbook.save(upload)
        upload.seek(0)
        created = self.client.post(BASE + "templates", headers=WRITE, data={
            "file": (upload, "myntra-ring-fixture.xlsx"), "category": "jewellery", "marketplace": "myntra",
            "sheet": "Ring", "header": "1", "first": "2",
        })
        self.assertEqual(created.status_code, 201, created.json)
        template = created.json["template"]
        fields = template["settings"]["fields"]
        self.assertEqual([field["target"] for field in fields[2:]], ["standard_size_on_label", "circumference_inches"])
        self.assertTrue(all(field["required"] for field in fields[2:]))
        reviewed = self.client.patch(BASE + "templates/" + template["id"], headers=WRITE,
                                     json={"revision": template["revision"], "fields": fields})
        self.assertEqual(reviewed.status_code, 200, reviewed.json)
        preview = self.post("listing/preview", {"template_id": template["id"], "skus": [product["sku"]]})
        self.assertEqual({issue["target"] for issue in preview.json["issues"] if issue["level"] == "critical"},
                         {"standard_size_on_label", "circumference_inches"})

    def test_order_stock_fanout_skips_source_and_respects_lower_marketplace_stock(self):
        product = self.approved("RING-SYNC")
        channel_env = {
            "SELLER_AI_STOCK_SYNC_ORG_ID": self.org,
            "SELLER_AI_STOCK_SYNC_TARGETS": '{"RING-SYNC":{"amazon_in":true,"flipkart":{"product_id":"ABCDEF1234567","location":"LOC"}}}',
            "SELLER_AI_FLIPKART_ENABLED": "1", "SELLER_AI_FLIPKART_ALLOW_LIVE": "1",
            "SELLER_AI_FLIPKART_ORG_ID": self.org, "SELLER_AI_FLIPKART_CLIENT_ID": "fixture",
            "SELLER_AI_FLIPKART_CLIENT_SECRET": "fixture", "SELLER_AI_FLIPKART_LOCATIONS": "LOC",
        }
        smaller_stock = {"sku": product["sku"], "fulfillmentAvailability": [
            {"fulfillmentChannelCode": "DEFAULT", "quantity": 4}
        ]}
        with self.config(), patch.dict(os.environ, channel_env), patch(
            "seller_ai.amazon.listing_request", return_value=smaller_stock
        ) as amazon_call, patch("seller_ai.flipkart.seller_call") as flipkart_call:
            preview = self.preview_stock("flipkart", ["F1,L1,RING-SYNC,1,2"])
            applied = self.post("order-stock/apply", {
                "marketplace": "flipkart", "rows": preview.json["rows"], "confirm": True,
            })
            self.assertEqual(applied.json["changes"][0]["stock"], 8)
            self.assertTrue(stock_outbox.process(self.db))
            self.assertFalse(stock_outbox.process(self.db))
            self.assertEqual(amazon_call.call_count, 1)
            self.assertEqual(flipkart_call.call_count, 0)
            outcomes = self.client.get(BASE + "order-stock").json["deliveries"]
            self.assertEqual([(row["marketplace"], row["status"]) for row in outcomes], [("amazon_in", "matched")])

    def test_automatic_amazon_stock_delivers_only_a_verified_reduction(self):
        product = self.approved("RING-DOWN")
        with self.config(), patch.dict(os.environ,{
            "SELLER_AI_STOCK_SYNC_ORG_ID": self.org, "SELLER_AI_STOCK_SYNC_TARGETS": '{"RING-DOWN":{"amazon_in":true}}',
        }), patch("seller_ai.amazon.listing_request", side_effect=[
            {"sku": product["sku"], "fulfillmentAvailability": [{"fulfillmentChannelCode": "DEFAULT", "quantity": 10}]},
            {"status": "ACCEPTED"},
        ]) as upstream:
            data = {"marketplace": "myntra", "confirm": True}
            sale = self.preview_stock("myntra", ["M1,L1,RING-DOWN,1,2"])
            self.assertEqual(self.post("order-stock/apply", data | {"rows": sale.json["rows"]}).status_code, 200)
            self.assertTrue(stock_outbox.process(self.db))
            self.assertEqual(upstream.call_args.args[2]["patches"][0]["value"][0]["quantity"], 8)
            self.assertEqual(upstream.call_args.kwargs, {"preview": False, "patch": True})
            cancelled = self.preview_stock("myntra", ["M1,L1,RING-DOWN,2,0"])
            self.assertEqual(self.post("order-stock/apply", data | {"rows": cancelled.json["rows"]}).status_code, 200)
            self.assertFalse(stock_outbox.process(self.db))
