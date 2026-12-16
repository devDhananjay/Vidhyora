CREATE TABLE catalogue_import_runs (
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    actor TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    filename TEXT NOT NULL,
    workbook BLOB,
    options TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued','parsing','review','applying','completed','failed')),
    lease INTEGER NOT NULL DEFAULT 0,
    claim TEXT,
    message TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (org_id, id),
    UNIQUE (org_id, fingerprint)
);
CREATE INDEX catalogue_import_queue ON catalogue_import_runs(status, lease, created_at);
CREATE TABLE catalogue_import_rows (
    org_id TEXT NOT NULL,
    run_id TEXT NOT NULL,
    line INTEGER NOT NULL,
    sku TEXT,
    category TEXT,
    attrs TEXT,
    product_id TEXT,
    version INTEGER,
    status TEXT NOT NULL,
    message TEXT,
    PRIMARY KEY (org_id, run_id, line),
    FOREIGN KEY (org_id, run_id) REFERENCES catalogue_import_runs(org_id, id) ON DELETE CASCADE
);
CREATE INDEX catalogue_import_pending ON catalogue_import_rows(org_id, run_id, status, line);
