CREATE TABLE marketplace_templates (
 org_id TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL,
 marketplace TEXT NOT NULL, category TEXT NOT NULL, label TEXT NOT NULL, filename TEXT NOT NULL,
 digest TEXT NOT NULL, version INTEGER NOT NULL, original BLOB NOT NULL,
 settings TEXT NOT NULL, created_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id), UNIQUE(org_id,marketplace,category,label,version)
);
CREATE TABLE template_mapping_revisions (
 org_id TEXT NOT NULL, template_id TEXT NOT NULL, revision INTEGER NOT NULL,
 settings TEXT NOT NULL, actor TEXT NOT NULL, created_at TEXT NOT NULL,
 PRIMARY KEY(org_id,template_id,revision),
 FOREIGN KEY(org_id,template_id) REFERENCES marketplace_templates(org_id,id)
);
CREATE TABLE listing_exports (
 org_id TEXT NOT NULL, id TEXT NOT NULL, template_id TEXT NOT NULL, mapping_revision INTEGER NOT NULL,
 product_versions TEXT NOT NULL, filename TEXT NOT NULL, content_type TEXT NOT NULL, data BLOB NOT NULL,
 findings TEXT NOT NULL, actor TEXT NOT NULL, created_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id),
 FOREIGN KEY(org_id,template_id,mapping_revision) REFERENCES template_mapping_revisions(org_id,template_id,revision)
);
CREATE INDEX listing_exports_org ON listing_exports(org_id,created_at);
