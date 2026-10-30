ALTER TABLE tenant_delivery_orders
    ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS tenant_delivery_branches (
    branch_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    slug CITEXT NOT NULL,
    title VARCHAR(120) NOT NULL,
    description VARCHAR(500) NOT NULL DEFAULT '',
    pickup_address VARCHAR(255) NOT NULL DEFAULT '',
    pickup_neighborhood VARCHAR(100) NOT NULL DEFAULT '',
    pickup_city VARCHAR(100) NOT NULL DEFAULT '',
    pickup_state VARCHAR(2) NOT NULL DEFAULT '',
    pickup_cep VARCHAR(10) NOT NULL DEFAULT '',
    pickup_notes VARCHAR(500) NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_delivery_branch_slug UNIQUE (slug),
    CONSTRAINT uq_delivery_branch_name UNIQUE (tenant_id, name)
);

ALTER TABLE tenant_delivery_catalog_items
    ADD COLUMN IF NOT EXISTS branch_id UUID
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_delivery_branches_tenant
    ON tenant_delivery_branches (tenant_id, name);

CREATE INDEX IF NOT EXISTS idx_delivery_catalog_branch
    ON tenant_delivery_catalog_items (tenant_id, branch_id, category, name);
