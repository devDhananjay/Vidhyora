CREATE TABLE taxonomy_overrides (
 id TEXT PRIMARY KEY, schema TEXT NOT NULL, actor TEXT NOT NULL, updated_at TEXT NOT NULL
);
ALTER TABLE listing_exports ADD COLUMN selection TEXT NOT NULL DEFAULT '[]';
