CREATE TABLE queue_controls (
 org_id TEXT PRIMARY KEY REFERENCES organizations(id), paused INTEGER NOT NULL CHECK(paused IN (0,1)),
 actor TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE job_controls (
 org_id TEXT NOT NULL, job_id TEXT NOT NULL, paused INTEGER NOT NULL DEFAULT 0 CHECK(paused IN (0,1)),
 cancel_requested INTEGER NOT NULL DEFAULT 0 CHECK(cancel_requested IN (0,1)),
 not_before INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(org_id,job_id), FOREIGN KEY(org_id,job_id) REFERENCES jobs(org_id,id) ON DELETE CASCADE
);
CREATE TABLE active_analyses (
 org_id TEXT NOT NULL, fingerprint TEXT NOT NULL, job_id TEXT NOT NULL,
 PRIMARY KEY(org_id,fingerprint), FOREIGN KEY(org_id,job_id) REFERENCES jobs(org_id,id) ON DELETE CASCADE
);
CREATE TABLE job_notifications (
 org_id TEXT NOT NULL, job_id TEXT NOT NULL, status TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL,
 PRIMARY KEY(org_id,job_id), FOREIGN KEY(org_id,job_id) REFERENCES jobs(org_id,id) ON DELETE CASCADE
);
CREATE TABLE notification_receipts (
 org_id TEXT NOT NULL, job_id TEXT NOT NULL, user_id TEXT NOT NULL, read_at TEXT NOT NULL,
 PRIMARY KEY(org_id,job_id,user_id),
 FOREIGN KEY(org_id,job_id) REFERENCES job_notifications(org_id,job_id) ON DELETE CASCADE,
 FOREIGN KEY(org_id,user_id) REFERENCES members(org_id,user_id) ON DELETE CASCADE
);
CREATE TABLE mapping_corrections (
 org_id TEXT NOT NULL, product_id TEXT NOT NULL, category TEXT NOT NULL, field TEXT NOT NULL,
 observed_key TEXT NOT NULL, observed TEXT NOT NULL, corrected TEXT NOT NULL, actor TEXT NOT NULL,
 updated_at TEXT NOT NULL, PRIMARY KEY(org_id,product_id,category,field,observed_key),
 FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id) ON DELETE CASCADE
);
CREATE INDEX correction_lookup ON mapping_corrections(org_id,category,field,observed_key);
CREATE TABLE disabled_mapping_rules (
 org_id TEXT NOT NULL REFERENCES organizations(id), category TEXT NOT NULL, field TEXT NOT NULL,
 observed_key TEXT NOT NULL, PRIMARY KEY(org_id,category,field,observed_key)
);
