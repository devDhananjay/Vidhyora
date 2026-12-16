CREATE TABLE product_documents (
 org_id TEXT NOT NULL, product_id TEXT NOT NULL, digest TEXT NOT NULL, filename TEXT NOT NULL,
 original BLOB NOT NULL, text_content TEXT NOT NULL, actor TEXT NOT NULL, created_at TEXT NOT NULL,
 PRIMARY KEY(org_id,product_id,digest),
 FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id)
);
CREATE TABLE product_variants (
 org_id TEXT NOT NULL, product_id TEXT NOT NULL, sku TEXT NOT NULL COLLATE NOCASE,
 combination TEXT NOT NULL, price REAL, stock INTEGER, image_digest TEXT, created_at TEXT NOT NULL,
 PRIMARY KEY(org_id,sku), UNIQUE(org_id,product_id,combination),
 FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id),
 FOREIGN KEY(org_id,product_id,image_digest) REFERENCES images(org_id,product_id,digest)
);
CREATE TRIGGER validate_new_product_sku BEFORE INSERT ON products
 WHEN EXISTS (SELECT 1 FROM product_variants WHERE org_id=NEW.org_id AND sku=NEW.sku)
 BEGIN SELECT RAISE(ABORT, 'SKU conflicts with an existing variant'); END;
CREATE TRIGGER validate_updated_product_sku BEFORE UPDATE OF sku ON products
 WHEN EXISTS (SELECT 1 FROM product_variants WHERE org_id=NEW.org_id AND sku=NEW.sku)
 BEGIN SELECT RAISE(ABORT, 'SKU conflicts with an existing variant'); END;
CREATE TRIGGER validate_variant_sku BEFORE INSERT ON product_variants
 WHEN EXISTS (SELECT 1 FROM products WHERE org_id=NEW.org_id AND sku=NEW.sku)
 BEGIN SELECT RAISE(ABORT, 'SKU conflicts with an existing master product'); END;
CREATE TABLE listing_content (
 org_id TEXT NOT NULL, product_id TEXT NOT NULL, id TEXT NOT NULL, product_version INTEGER NOT NULL,
 marketplace TEXT NOT NULL, language TEXT NOT NULL, tone TEXT NOT NULL,
 provider TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id), FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,id)
);
CREATE TABLE trend_imports (
 org_id TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, filename TEXT NOT NULL,
 marketplace TEXT NOT NULL, digest TEXT NOT NULL, source TEXT NOT NULL, actor TEXT NOT NULL, created_at TEXT NOT NULL,
 PRIMARY KEY(org_id,id), UNIQUE(org_id,marketplace,digest)
);
CREATE TABLE trend_observations (
 org_id TEXT NOT NULL, report_id TEXT NOT NULL, keyword TEXT NOT NULL COLLATE NOCASE,
 category TEXT NOT NULL, metric TEXT NOT NULL, period TEXT NOT NULL, value REAL NOT NULL,
 PRIMARY KEY(org_id,report_id,keyword,category,metric,period),
 FOREIGN KEY(org_id,report_id) REFERENCES trend_imports(org_id,id)
);
