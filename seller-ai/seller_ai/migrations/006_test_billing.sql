CREATE TABLE test_subscriptions (
 org_id TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL,
 plan_id TEXT NOT NULL REFERENCES plans(id), provider_plan TEXT NOT NULL, provider_id TEXT UNIQUE,
 status TEXT NOT NULL, checkout_url TEXT, event_time INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(org_id,id)
);
CREATE UNIQUE INDEX one_pending_test_checkout ON test_subscriptions(org_id,plan_id)
 WHERE status IN ('requesting','created','authenticated','active','pending','halted','paused','unknown');
CREATE TABLE razorpay_test_events (
 event_id TEXT PRIMARY KEY, provider_id TEXT NOT NULL REFERENCES test_subscriptions(provider_id),
 received_at TEXT NOT NULL
);
