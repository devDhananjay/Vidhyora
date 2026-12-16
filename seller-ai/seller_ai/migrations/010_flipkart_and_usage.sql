CREATE TABLE flipkart_updates (
 org_id TEXT NOT NULL, id TEXT NOT NULL, product_id TEXT NOT NULL, product_version INTEGER NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('price','inventory')), payload TEXT NOT NULL, fingerprint TEXT NOT NULL,
 status TEXT NOT NULL, response TEXT, actor TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id), FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id)
);
CREATE UNIQUE INDEX flipkart_inflight ON flipkart_updates(org_id,product_id,fingerprint)
 WHERE status IN ('sending','accepted','unknown');
CREATE TABLE content_ai_usage (
 id INTEGER PRIMARY KEY, org_id TEXT NOT NULL REFERENCES organizations(id), product_id TEXT NOT NULL,
 provider TEXT NOT NULL, model TEXT NOT NULL, outcome TEXT NOT NULL, input_tokens INTEGER, output_tokens INTEGER,
 estimated_cost_usd REAL, duration_ms INTEGER NOT NULL, created_at TEXT NOT NULL,
 FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id)
);
CREATE VIEW all_ai_usage AS
 SELECT org_id,provider,model,outcome,input_tokens,output_tokens,estimated_cost_usd,duration_ms,created_at,'analysis' AS operation,id FROM ai_usage
 UNION ALL
 SELECT org_id,provider,model,outcome,input_tokens,output_tokens,estimated_cost_usd,duration_ms,created_at,'listing_content' AS operation,id FROM content_ai_usage;
