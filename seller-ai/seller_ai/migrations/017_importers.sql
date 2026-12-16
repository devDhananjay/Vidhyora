CREATE TABLE importers (
 org_id TEXT NOT NULL REFERENCES organizations(id),
 id TEXT NOT NULL,
 name TEXT NOT NULL,
 address TEXT NOT NULL DEFAULT '',
 pincode TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id)
);
CREATE INDEX importers_by_org ON importers(org_id, name COLLATE NOCASE);
