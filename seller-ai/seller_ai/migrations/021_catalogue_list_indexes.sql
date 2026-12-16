CREATE INDEX catalogue_active_recent ON products(org_id, updated_at DESC, id) WHERE status != 'archived';
CREATE INDEX catalogue_status_recent ON products(org_id, status, updated_at DESC, id);
