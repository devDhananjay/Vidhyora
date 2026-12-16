CREATE TABLE marketplace_submissions (
 org_id TEXT NOT NULL, id TEXT NOT NULL, product_id TEXT NOT NULL, product_version INTEGER NOT NULL,
 connection_digest TEXT NOT NULL, mode TEXT NOT NULL CHECK(mode IN ('preview','publish')),
 payload TEXT NOT NULL, payload_digest TEXT NOT NULL, status TEXT NOT NULL,
 remote_result TEXT, validation_id TEXT, actor TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id),
 FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id),
 FOREIGN KEY(org_id,validation_id) REFERENCES marketplace_submissions(org_id,id)
);
CREATE UNIQUE INDEX one_amazon_publication ON marketplace_submissions(org_id, validation_id)
 WHERE mode='publish';
CREATE INDEX recent_marketplace_submissions ON marketplace_submissions(org_id,created_at);
CREATE UNIQUE INDEX one_amazon_payload_in_flight ON marketplace_submissions(org_id,connection_digest,product_id,payload_digest)
 WHERE mode='publish' AND status IN ('sending','accepted','unknown');
