CREATE TABLE public_image_links (
 org_id TEXT NOT NULL, id TEXT NOT NULL, product_id TEXT NOT NULL, image_digest TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL, actor TEXT NOT NULL,
 created_at TEXT NOT NULL, revoked_at TEXT,
 PRIMARY KEY(org_id,id), FOREIGN KEY(org_id,product_id,image_digest) REFERENCES images(org_id,product_id,digest)
);
