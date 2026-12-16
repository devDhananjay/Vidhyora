CREATE TABLE live_subscriptions (
 org_id TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, plan_id TEXT NOT NULL REFERENCES plans(id),
 provider_plan TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), provider_id TEXT UNIQUE,
 status TEXT NOT NULL, checkout_url TEXT, paid_through INTEGER NOT NULL DEFAULT 0,
 event_time INTEGER NOT NULL DEFAULT 0, cancel_scheduled INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(org_id,id)
);
CREATE UNIQUE INDEX one_live_subscription_per_workspace ON live_subscriptions(org_id)
 WHERE status IN ('requesting','created','authenticated','active','pending','halted','paused','unknown');
CREATE TABLE razorpay_live_events (
 event_id TEXT PRIMARY KEY, provider_id TEXT NOT NULL REFERENCES live_subscriptions(provider_id),
 received_at TEXT NOT NULL
);
CREATE TABLE razorpay_live_payments (
 payment_id TEXT PRIMARY KEY, provider_id TEXT NOT NULL REFERENCES live_subscriptions(provider_id),
 amount INTEGER NOT NULL, paid_through INTEGER NOT NULL, received_at TEXT NOT NULL
);
CREATE TABLE live_plan_access (
 org_id TEXT PRIMARY KEY REFERENCES organizations(id), provider_id TEXT NOT NULL REFERENCES live_subscriptions(provider_id),
 plan_id TEXT NOT NULL REFERENCES plans(id), paid_through INTEGER NOT NULL
);
