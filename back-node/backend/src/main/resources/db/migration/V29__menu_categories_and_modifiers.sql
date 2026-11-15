-- V29: Menu Categories and Modifiers for Public Delivery Menu
-- Adds hierarchical menu structure with categories, modifier groups, and options
-- References business_tenants(tenant_id) VARCHAR(32) as the source of truth

-- Categories table for hierarchical menu organization
-- Uses category_id as PK to allow self-referential FK to parent_category_id
CREATE TABLE IF NOT EXISTS tenant_delivery_menu_categories (
    tenant_id       VARCHAR(32) NOT NULL REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    category_id     UUID        NOT NULL DEFAULT gen_random_uuid(),
    name            VARCHAR(100) NOT NULL,
    description     TEXT,
    display_order   INT         NOT NULL DEFAULT 0,
    is_active       BOOLEAN     NOT NULL DEFAULT TRUE,
    parent_category_id UUID     REFERENCES tenant_delivery_menu_categories(category_id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (category_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_delivery_menu_categories_tenant_category ON tenant_delivery_menu_categories(tenant_id, category_id);
CREATE INDEX IF NOT EXISTS idx_tenant_delivery_menu_categories_tenant ON tenant_delivery_menu_categories(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_delivery_menu_categories_parent ON tenant_delivery_menu_categories(parent_category_id);
CREATE INDEX IF NOT EXISTS idx_tenant_delivery_menu_categories_active ON tenant_delivery_menu_categories(tenant_id, is_active);

-- Modifier groups table
CREATE TABLE IF NOT EXISTS tenant_delivery_modifier_groups (
    tenant_id           VARCHAR(32) NOT NULL REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    modifier_group_id   UUID        NOT NULL DEFAULT gen_random_uuid(),
    name                VARCHAR(100) NOT NULL,
    description         TEXT,
    min_selection       INT         NOT NULL DEFAULT 0,
    max_selection       INT         NOT NULL DEFAULT 1,
    is_required         BOOLEAN     NOT NULL DEFAULT FALSE,
    display_order       INT         NOT NULL DEFAULT 0,
    is_active           BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (modifier_group_id)
);

-- Create indexes on modifier_groups only if columns exist
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenant_delivery_modifier_groups' AND column_name = 'modifier_group_id') THEN
        CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_delivery_modifier_groups_tenant_group ON tenant_delivery_modifier_groups(tenant_id, modifier_group_id);
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenant_delivery_modifier_groups' AND column_name = 'tenant_id') THEN
        CREATE INDEX IF NOT EXISTS idx_tenant_delivery_modifier_groups_tenant ON tenant_delivery_modifier_groups(tenant_id);
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenant_delivery_modifier_groups' AND column_name = 'is_active') THEN
        CREATE INDEX IF NOT EXISTS idx_tenant_delivery_modifier_groups_active ON tenant_delivery_modifier_groups(tenant_id, is_active);
    END IF;
END $$;

-- Modifier options table
CREATE TABLE IF NOT EXISTS tenant_delivery_modifier_options (
    tenant_id            VARCHAR(32) NOT NULL REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    modifier_group_id    UUID        NOT NULL,
    modifier_option_id   UUID        NOT NULL DEFAULT gen_random_uuid(),
    name                 VARCHAR(100) NOT NULL,
    description          TEXT,
    price_adjustment     BIGINT      NOT NULL DEFAULT 0, -- in centavos
    display_order        INT         NOT NULL DEFAULT 0,
    is_active            BOOLEAN     NOT NULL DEFAULT TRUE,
    is_default           BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (modifier_option_id),
    FOREIGN KEY (tenant_id, modifier_group_id) REFERENCES tenant_delivery_modifier_groups(tenant_id, modifier_group_id) ON DELETE CASCADE
);

-- Create indexes on modifier_options only if columns exist
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenant_delivery_modifier_options' AND column_name = 'modifier_group_id') THEN
        CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_delivery_modifier_options_tenant_group_option ON tenant_delivery_modifier_options(tenant_id, modifier_group_id, modifier_option_id);
        CREATE INDEX IF NOT EXISTS idx_tenant_delivery_modifier_options_group ON tenant_delivery_modifier_options(tenant_id, modifier_group_id);
        CREATE INDEX IF NOT EXISTS idx_tenant_delivery_modifier_options_active ON tenant_delivery_modifier_options(tenant_id, modifier_group_id, is_active);
    END IF;
END $$;

-- Item-Modifier Group junction table
CREATE TABLE IF NOT EXISTS tenant_delivery_item_modifier_groups (
    tenant_id           VARCHAR(32) NOT NULL REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    item_id             UUID        NOT NULL,
    modifier_group_id   UUID        NOT NULL,
    is_required         BOOLEAN NOT NULL DEFAULT FALSE,
    display_order       INT     NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, item_id, modifier_group_id),
    FOREIGN KEY (tenant_id, item_id) REFERENCES tenant_delivery_catalog_items(tenant_id, item_id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, modifier_group_id) REFERENCES tenant_delivery_modifier_groups(tenant_id, modifier_group_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tenant_delivery_item_modifier_groups_item ON tenant_delivery_item_modifier_groups(tenant_id, item_id);

-- Add missing columns to tenant_delivery_catalog_items
ALTER TABLE tenant_delivery_catalog_items
    ADD COLUMN IF NOT EXISTS display_order INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS has_modifiers BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS target_platforms TEXT[] NOT NULL DEFAULT ARRAY['IFOOD','UBER_EATS','99FOOD','RAPPI','KEETA'],
    ADD COLUMN IF NOT EXISTS exclusive_to_branch UUID,
    ADD COLUMN IF NOT EXISTS category_id UUID;

-- Ensure unique constraint on tenant_delivery_menu_categories(category_id) for FK reference
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_type IN ('PRIMARY KEY', 'UNIQUE')
        AND table_name = 'tenant_delivery_menu_categories'
        AND constraint_name LIKE '%category_id%'
    ) THEN
        ALTER TABLE tenant_delivery_menu_categories
            ADD CONSTRAINT uq_tenant_delivery_menu_categories_category_id UNIQUE (category_id);
    END IF;
END $$;

-- Add foreign key for category_id
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_name = 'fk_catalog_items_category'
        AND table_name = 'tenant_delivery_catalog_items'
    ) THEN
        ALTER TABLE tenant_delivery_catalog_items
            ADD CONSTRAINT fk_catalog_items_category
            FOREIGN KEY (category_id) REFERENCES tenant_delivery_menu_categories(category_id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tenant_delivery_catalog_items_category ON tenant_delivery_catalog_items(category_id);
CREATE INDEX IF NOT EXISTS idx_tenant_delivery_catalog_items_branch ON tenant_delivery_catalog_items(exclusive_to_branch);

-- Add missing columns to tenant_delivery_branch_merchants
ALTER TABLE tenant_delivery_branch_merchants
    ADD COLUMN IF NOT EXISTS logistics_mode VARCHAR(20) NOT NULL DEFAULT 'propria' CHECK (logistics_mode IN ('propria', 'plataforma')),
    ADD COLUMN IF NOT EXISTS n8n_order_agent_id VARCHAR(255);

CREATE INDEX IF NOT EXISTS idx_tenant_delivery_branch_merchants_n8n_agent ON tenant_delivery_branch_merchants(n8n_order_agent_id);

-- Triggers for updated_at on new tables (using set_updated_at function from V1)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'tenant_delivery_menu_categories') THEN
        DROP TRIGGER IF EXISTS set_updated_at_tenant_delivery_menu_categories ON tenant_delivery_menu_categories;
        CREATE TRIGGER set_updated_at_tenant_delivery_menu_categories
            BEFORE UPDATE ON tenant_delivery_menu_categories
            FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'tenant_delivery_modifier_groups') THEN
        DROP TRIGGER IF EXISTS set_updated_at_tenant_delivery_modifier_groups ON tenant_delivery_modifier_groups;
        CREATE TRIGGER set_updated_at_tenant_delivery_modifier_groups
            BEFORE UPDATE ON tenant_delivery_modifier_groups
            FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'tenant_delivery_modifier_options') THEN
        DROP TRIGGER IF EXISTS set_updated_at_tenant_delivery_modifier_options ON tenant_delivery_modifier_options;
        CREATE TRIGGER set_updated_at_tenant_delivery_modifier_options
            BEFORE UPDATE ON tenant_delivery_modifier_options
            FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    END IF;
END $$;