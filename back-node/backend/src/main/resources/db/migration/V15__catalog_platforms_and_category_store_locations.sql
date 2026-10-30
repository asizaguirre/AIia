-- V15: Suporte a plataformas selecionadas por produto, endereços de retirada e páginas públicas por categoria

-- 1. Coluna de plataformas parceiras autorizadas para cada item de catálogo
-- formato JSONB array de strings, ex: ["IFOOD", "RAPPI", "99FOOD", "UBER_EATS", "KEETA"]
ALTER TABLE tenant_delivery_catalog_items
    ADD COLUMN IF NOT EXISTS target_platforms JSONB NOT NULL DEFAULT '["IFOOD", "RAPPI", "99FOOD", "UBER_EATS", "KEETA"]'::jsonb;

-- 2. Tabela de configuração avançada por categoria (endereço de retirada / dark kitchen / filial e slug público dedicado)
CREATE TABLE IF NOT EXISTS tenant_delivery_category_configs (
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    category VARCHAR(80) NOT NULL,
    pickup_address VARCHAR(255) NOT NULL DEFAULT '',
    pickup_neighborhood VARCHAR(100) NOT NULL DEFAULT '',
    pickup_city VARCHAR(100) NOT NULL DEFAULT '',
    pickup_state VARCHAR(2) NOT NULL DEFAULT '',
    pickup_cep VARCHAR(10) NOT NULL DEFAULT '',
    pickup_notes VARCHAR(500) NOT NULL DEFAULT '',
    custom_public_slug CITEXT,
    page_title VARCHAR(120),
    page_description VARCHAR(500),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, category)
);

CREATE INDEX IF NOT EXISTS idx_tenant_delivery_cat_config_slug
    ON tenant_delivery_category_configs (custom_public_slug);
