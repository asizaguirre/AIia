CREATE TABLE IF NOT EXISTS tenant_delivery_public_menus (
    tenant_id VARCHAR(32) PRIMARY KEY
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    slug CITEXT NOT NULL UNIQUE,
    title VARCHAR(120) NOT NULL,
    description VARCHAR(1000) NOT NULL DEFAULT '',
    accent_color VARCHAR(7) NOT NULL DEFAULT '#4f46e5',
    logo_media_id UUID,
    published BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE tenant_delivery_catalog_items
    ADD COLUMN IF NOT EXISTS image_media_id UUID;

CREATE TABLE IF NOT EXISTS tenant_delivery_menu_media (
    media_id UUID PRIMARY KEY,
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    content_type VARCHAR(32) NOT NULL
        CHECK (content_type IN ('image/jpeg', 'image/png')),
    content BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tenant_delivery_menu_media_scope
    ON tenant_delivery_menu_media (tenant_id, media_id);
