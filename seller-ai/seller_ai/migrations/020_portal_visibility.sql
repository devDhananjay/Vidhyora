CREATE TABLE portal_visibility (
    org_id TEXT NOT NULL,
    report_id TEXT NOT NULL,
    sku TEXT NOT NULL,
    url TEXT NOT NULL,
    actor TEXT NOT NULL,
    confirmed_at TEXT NOT NULL,
    PRIMARY KEY (org_id, report_id, sku),
    FOREIGN KEY (org_id, report_id) REFERENCES portal_reports(org_id, id) ON DELETE CASCADE
);
