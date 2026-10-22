CREATE TABLE IF NOT EXISTS tenant_delivery_catalog_items (
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    item_id UUID NOT NULL,
    name VARCHAR(160) NOT NULL,
    description VARCHAR(1000) NOT NULL DEFAULT '',
    category VARCHAR(80) NOT NULL DEFAULT 'Geral',
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    available BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_delivery_catalog_scope
    ON tenant_delivery_catalog_items (tenant_id, category, name);
