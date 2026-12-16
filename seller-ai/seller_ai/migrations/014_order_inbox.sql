CREATE TABLE amazon_order_sync (
 org_id TEXT NOT NULL REFERENCES organizations(id), connection_digest TEXT NOT NULL,
 cursor_from TEXT NOT NULL, window_end TEXT, page_token TEXT, next_poll INTEGER NOT NULL,
 lease_id TEXT, last_success TEXT, problem TEXT,
 PRIMARY KEY(org_id,connection_digest)
);
CREATE TABLE amazon_order_inbox (
 org_id TEXT NOT NULL REFERENCES organizations(id), connection_digest TEXT NOT NULL,
 order_id TEXT NOT NULL, line_id TEXT NOT NULL, sku TEXT NOT NULL,
 source_version INTEGER NOT NULL, reserved_units INTEGER, finding TEXT,
 PRIMARY KEY(org_id,connection_digest,order_id,line_id)
);
CREATE INDEX amazon_order_inbox_recent ON amazon_order_inbox(org_id,connection_digest,source_version);
