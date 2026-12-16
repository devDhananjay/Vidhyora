CREATE TABLE portal_receipts (
 org_id TEXT NOT NULL, id TEXT NOT NULL, export_id TEXT NOT NULL, provider_reference TEXT NOT NULL,
 artifact_sha256 TEXT NOT NULL, uploaded_filename TEXT NOT NULL, actor TEXT NOT NULL, recorded_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id), UNIQUE(org_id,export_id,provider_reference),
 FOREIGN KEY(org_id,export_id) REFERENCES listing_exports(org_id,id) ON DELETE CASCADE
);
CREATE TABLE portal_reports (
 org_id TEXT NOT NULL, id TEXT NOT NULL, receipt_id TEXT NOT NULL, filename TEXT NOT NULL, original BLOB NOT NULL,
 report_sha256 TEXT NOT NULL, sheet TEXT NOT NULL, header INTEGER NOT NULL, first_row INTEGER NOT NULL, columns_json TEXT NOT NULL,
 outcomes_json TEXT NOT NULL, actor TEXT NOT NULL, recorded_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id), UNIQUE(org_id,receipt_id,report_sha256,sheet,header,first_row,columns_json),
 FOREIGN KEY(org_id,receipt_id) REFERENCES portal_receipts(org_id,id) ON DELETE CASCADE
);
CREATE INDEX portal_receipts_by_export ON portal_receipts(org_id,export_id,recorded_at);
