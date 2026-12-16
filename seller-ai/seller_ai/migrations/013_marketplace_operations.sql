CREATE TABLE amazon_publish_batches (
 org_id TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL,
 actor TEXT NOT NULL, validations TEXT NOT NULL, created_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id)
);
ALTER TABLE marketplace_submissions ADD COLUMN batch_id TEXT;
CREATE INDEX amazon_publish_queue ON marketplace_submissions(status,created_at) WHERE batch_id IS NOT NULL;
CREATE INDEX amazon_batch_entries ON marketplace_submissions(org_id,batch_id) WHERE batch_id IS NOT NULL;
CREATE TABLE amazon_stock_updates (
 org_id TEXT NOT NULL, id TEXT NOT NULL, product_id TEXT NOT NULL, product_version INTEGER NOT NULL,
 connection_digest TEXT NOT NULL, quantity INTEGER NOT NULL, state TEXT NOT NULL, result TEXT, updated_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id), FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id)
);
CREATE INDEX amazon_stock_by_product ON amazon_stock_updates(org_id,connection_digest,product_id);

CREATE TABLE order_stock_lines (
 org_id TEXT NOT NULL REFERENCES organizations(id), marketplace TEXT NOT NULL,
 order_id TEXT NOT NULL, line_id TEXT NOT NULL, product_id TEXT NOT NULL, sku TEXT NOT NULL,
 source_version INTEGER NOT NULL, reserved INTEGER NOT NULL, updated_at TEXT NOT NULL, actor TEXT NOT NULL,
 PRIMARY KEY(org_id,marketplace,order_id,line_id),
 FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id)
);
CREATE INDEX order_stock_recent ON order_stock_lines(org_id,updated_at);

CREATE TABLE order_stock_changes (
 org_id TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, product_id TEXT NOT NULL,
 sku TEXT NOT NULL, previous_stock INTEGER NOT NULL, stock INTEGER NOT NULL,
 created_at TEXT NOT NULL, actor TEXT NOT NULL,
 PRIMARY KEY(org_id,id), FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id)
);
