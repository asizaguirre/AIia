-- V16: Subcategorias exclusivas por filial e credenciais de acesso/autenticação por filial/categoria

-- 1. Campo de subcategoria no item de catálogo
ALTER TABLE tenant_delivery_catalog_items
    ADD COLUMN IF NOT EXISTS subcategory VARCHAR(80) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS exclusive_to_branch BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Credenciais de autenticação da filial e controle de publicação por filial
ALTER TABLE tenant_delivery_category_configs
    ADD COLUMN IF NOT EXISTS access_key VARCHAR(100),
    ADD COLUMN IF NOT EXISTS access_secret VARCHAR(100),
    ADD COLUMN IF NOT EXISTS manager_name VARCHAR(100),
    ADD COLUMN IF NOT EXISTS manager_email VARCHAR(150),
    ADD COLUMN IF NOT EXISTS is_authenticated BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS publish_only_authenticated BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS allowed_subcategories JSONB NOT NULL DEFAULT '[]'::jsonb;
