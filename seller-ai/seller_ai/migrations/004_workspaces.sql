CREATE TABLE account_links (
 digest TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('invite','register','reset')),
 email TEXT NOT NULL COLLATE NOCASE, org_id TEXT REFERENCES organizations(id), payload TEXT NOT NULL,
 expires INTEGER NOT NULL, consumed_at TEXT
);
CREATE INDEX account_links_email ON account_links(kind,email);
CREATE TABLE platform_admins (
 user_id TEXT PRIMARY KEY REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE TABLE plans (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, daily_jobs INTEGER NOT NULL CHECK(daily_jobs>0),
 team_seats INTEGER NOT NULL CHECK(team_seats>0), monthly_paise INTEGER CHECK(monthly_paise>=0)
);
INSERT INTO plans VALUES ('local','Workspace',100,5,NULL);
CREATE TABLE organization_plans (
 org_id TEXT PRIMARY KEY REFERENCES organizations(id), plan_id TEXT NOT NULL REFERENCES plans(id),
 status TEXT NOT NULL CHECK(status IN ('active','paused')), updated_at TEXT NOT NULL
);
CREATE TABLE credit_entries (
 org_id TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL,
 delta INTEGER NOT NULL, note TEXT NOT NULL, created_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id)
);
CREATE TABLE workspace_audit (
 id TEXT PRIMARY KEY, org_id TEXT NOT NULL REFERENCES organizations(id), actor TEXT NOT NULL,
 action TEXT NOT NULL, summary TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX workspace_audit_recent ON workspace_audit(org_id,created_at);
CREATE TABLE support_requests (
 org_id TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, actor TEXT NOT NULL,
 subject TEXT NOT NULL, message TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','resolved')), created_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id)
);
