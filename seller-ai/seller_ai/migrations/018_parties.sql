CREATE TABLE parties (
 org_id TEXT NOT NULL REFERENCES organizations(id),
 id TEXT NOT NULL,
 kind TEXT NOT NULL,
 name TEXT NOT NULL,
 address TEXT NOT NULL DEFAULT '',
 pincode TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id),
 CHECK(kind IN ('importer','manufacturer','packer','brand'))
);
CREATE INDEX parties_by_org_kind ON parties(org_id, kind, name COLLATE NOCASE);
INSERT INTO parties (org_id, id, kind, name, address, pincode, created_at, updated_at)
 SELECT org_id, id, 'importer', name, address, pincode, created_at, updated_at FROM importers;
