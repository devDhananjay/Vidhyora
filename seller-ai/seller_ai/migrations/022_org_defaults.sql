CREATE TABLE IF NOT EXISTS org_defaults (
 org_id TEXT PRIMARY KEY REFERENCES organizations(id),
 payload TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 updated_by TEXT
);
