CREATE TABLE IF NOT EXISTS organizations (
 id TEXT PRIMARY KEY, name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS members (
 org_id TEXT NOT NULL REFERENCES organizations(id), user_id TEXT NOT NULL REFERENCES users(id),
 role TEXT NOT NULL CHECK (role IN ('owner','editor')), PRIMARY KEY(org_id,user_id)
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, org_id TEXT NOT NULL, expires INTEGER NOT NULL,
 FOREIGN KEY (org_id,user_id) REFERENCES members(org_id,user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS rate_limits (
 action TEXT NOT NULL, actor TEXT NOT NULL, bucket INTEGER NOT NULL,
 attempts INTEGER NOT NULL, PRIMARY KEY(action,actor,bucket)
);
CREATE TABLE IF NOT EXISTS products (
 org_id TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL,
 sku TEXT NOT NULL COLLATE NOCASE, category TEXT NOT NULL, attrs TEXT NOT NULL,
 notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','review','approved','archived')),
 version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id), UNIQUE(org_id,sku)
);
CREATE INDEX IF NOT EXISTS product_list ON products(org_id,status,updated_at);
CREATE TABLE IF NOT EXISTS revisions (
 org_id TEXT NOT NULL, product_id TEXT NOT NULL, version INTEGER NOT NULL, snapshot TEXT NOT NULL,
 actor TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(org_id,product_id,version),
 FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id)
);
CREATE TABLE IF NOT EXISTS blobs (
 org_id TEXT NOT NULL REFERENCES organizations(id), digest TEXT NOT NULL, original BLOB NOT NULL,
 preview BLOB NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, PRIMARY KEY(org_id,digest)
);
CREATE TABLE IF NOT EXISTS images (
 org_id TEXT NOT NULL, product_id TEXT NOT NULL, digest TEXT NOT NULL, position INTEGER NOT NULL, filename TEXT NOT NULL,
 PRIMARY KEY(org_id,product_id,digest),
 FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id),
 FOREIGN KEY(org_id,digest) REFERENCES blobs(org_id,digest)
);
CREATE TABLE IF NOT EXISTS jobs (
 org_id TEXT NOT NULL, id TEXT NOT NULL, product_id TEXT NOT NULL, product_version INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('queued','running','completed','failed','cancelled')),
 message TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, started INTEGER,
 PRIMARY KEY(org_id,id), FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS job_active ON jobs(org_id,product_id) WHERE status IN ('queued','running');
CREATE INDEX IF NOT EXISTS job_queue ON jobs(status,created_at);
CREATE TABLE IF NOT EXISTS ai_cache (
 org_id TEXT NOT NULL REFERENCES organizations(id), fingerprint TEXT NOT NULL, result TEXT NOT NULL,
 PRIMARY KEY(org_id,fingerprint)
);
CREATE TABLE IF NOT EXISTS ai_usage (
 id INTEGER PRIMARY KEY, org_id TEXT NOT NULL, job_id TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL,
 outcome TEXT NOT NULL, input_tokens INTEGER, output_tokens INTEGER, estimated_cost_usd REAL,
 duration_ms INTEGER NOT NULL, created_at TEXT NOT NULL,
 FOREIGN KEY(org_id,job_id) REFERENCES jobs(org_id,id)
);
CREATE INDEX IF NOT EXISTS usage_org ON ai_usage(org_id,created_at);
