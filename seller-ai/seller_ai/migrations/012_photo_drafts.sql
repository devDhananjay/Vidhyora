CREATE TABLE photo_draft_requests (
 org_id TEXT NOT NULL, request_id TEXT NOT NULL, job_id TEXT NOT NULL, fingerprint TEXT NOT NULL,
 PRIMARY KEY(org_id,request_id), FOREIGN KEY(org_id,job_id) REFERENCES jobs(org_id,id) ON DELETE CASCADE
);
