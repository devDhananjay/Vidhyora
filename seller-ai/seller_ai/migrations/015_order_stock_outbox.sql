CREATE TABLE order_stock_outbox (
 org_id TEXT NOT NULL, id TEXT NOT NULL, product_id TEXT NOT NULL,
 sku TEXT NOT NULL, product_version INTEGER NOT NULL, quantity INTEGER NOT NULL,
 marketplace TEXT NOT NULL CHECK(marketplace IN ('amazon_in','flipkart')),
 binding TEXT NOT NULL, status TEXT NOT NULL, detail TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id), FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id),
 UNIQUE(org_id,product_id,product_version,marketplace)
);
CREATE INDEX order_stock_outbox_pending ON order_stock_outbox(status,created_at);
