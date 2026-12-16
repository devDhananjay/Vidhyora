import hashlib
import hmac
import json
import os
import time
import unittest
from unittest.mock import patch

import test_seller_ai as fixture
from test_seller_ai import BASE, WRITE


class LiveBillingTests(unittest.TestCase):
    setUp = fixture.SellerFlow.setUp
    login = fixture.SellerFlow.login

    def configure(self, mode="live"):
        self.db.execute("INSERT OR IGNORE INTO plans VALUES ('starter','Starter',50,3,99900)")
        return patch.dict(os.environ, {
            "SELLER_AI_RAZORPAY_LIVE_ENABLED": "1",
            "SELLER_AI_RAZORPAY_LIVE_KEY_ID": f"rzp_{mode}_fixture",
            "SELLER_AI_RAZORPAY_LIVE_KEY_SECRET": "fixture",
            "SELLER_AI_RAZORPAY_LIVE_WEBHOOK_SECRET": "fixture-signing",
            "SELLER_AI_RAZORPAY_LIVE_PLANS": '{"starter":"plan_Fixture"}',
            "SELLER_AI_RAZORPAY_LIVE_CYCLES": "12",
        })

    def checkout(self, **changes):
        payload = {"plan": "starter", "monthly_paise": 99900, "cycles": 12, "confirm_recurring": True} | changes
        return self.client.post(BASE+"billing/live", json=payload, headers=WRITE)

    def event(self, identifier, event="subscription.charged", status="active", amount=99900, valid=True):
        current = int(time.time())
        body = json.dumps({"event": event, "created_at": current, "payload": {
            "subscription": {"entity": {"id": "sub_Fixture", "plan_id": "plan_Fixture", "status": status,
                                       "current_start": current-10, "current_end": current+86400}},
            "payment": {"entity": {"id": "pay_Fixture", "status": "captured", "amount": amount, "currency": "INR"}},
        }}).encode()
        signature = hmac.new(b"fixture-signing", body, hashlib.sha256).hexdigest() if valid else "0"*64
        return self.client.post(BASE+"billing/live/webhook", data=body, content_type="application/json", headers={
            "X-Razorpay-Event-Id": identifier, "X-Razorpay-Signature": signature,
        })

    def test_live_pricing_capture_and_duplicate_events(self):
        with self.configure(), patch("seller_ai.live_billing.remote", side_effect=[
            {"id": "plan_Fixture", "period": "monthly", "interval": 1, "item": {"amount": 99900, "currency": "INR"}},
            {"id": "sub_Fixture", "plan_id": "plan_Fixture", "short_url": "https://rzp.io/fixture-checkout"},
        ]) as remote:
            self.assertEqual(self.checkout(confirm_recurring=False).status_code, 400)
            self.assertEqual(self.checkout(monthly_paise=9900).status_code, 400)
            created = self.checkout()
            self.assertEqual(created.status_code, 201, created.json)
            self.assertEqual(remote.call_count, 2)
            self.assertEqual(self.event("bad-signature", valid=False).status_code, 403)
            self.assertEqual(self.event("authorized", event="subscription.activated").status_code, 200)
            self.assertEqual(self.client.get(BASE+"billing").json["plan"]["id"], "local")
            self.assertEqual(self.event("wrong-amount", amount=999).status_code, 200)
            self.assertEqual(self.client.get(BASE+"billing").json["plan"]["id"], "local")
            self.assertEqual(self.event("valid-charge").status_code, 200)
            self.assertTrue(self.event("valid-charge").json["duplicate"])
            self.event("another-event-for-same-payment")
            self.assertEqual(self.db.execute("SELECT count(*) FROM razorpay_live_payments").fetchone()[0], 1)
            self.assertEqual(self.client.get(BASE+"billing").json["plan"]["id"], "starter")
            self.assertEqual(self.other.get(BASE+"billing/live").json["subscriptions"], [])
            self.db.execute("UPDATE live_plan_access SET paid_through=1 WHERE org_id=?", (self.org,))
            self.assertEqual(self.client.get(BASE+"billing").json["plan"]["status"], "paused")

    def test_mismatched_provider_plan_and_test_keys_cannot_create_live_checkout(self):
        with self.configure("test"), patch("seller_ai.live_billing.remote") as remote:
            self.assertEqual(self.checkout().status_code, 503)
            remote.assert_not_called()
        with self.configure(), patch("seller_ai.live_billing.remote", return_value={
            "id": "plan_Fixture", "period": "yearly", "interval": 1, "item": {"amount": 99900, "currency": "INR"},
        }) as remote:
            self.assertEqual(self.checkout().status_code, 400)
            self.assertEqual(remote.call_count, 1)
