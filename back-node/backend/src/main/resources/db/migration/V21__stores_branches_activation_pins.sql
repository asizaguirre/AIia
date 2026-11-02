-- V21: Matriz, Lojas, Filiais - Domínio completo de usuários, matriz, lojas e filiais
-- Cria tabelas para: tenant_stores, branch_activation_pins, store_delivery_associations, branch_inventories

-- 1. Tabela de Lojas (Stores) - Negócios aprovados pela Matriz
CREATE TABLE IF NOT EXISTS tenant_stores (
    store_id VARCHAR(36) PRIMARY KEY,
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    slug CITEXT NOT NULL UNIQUE,
    trade_name VARCHAR(150),
    cnpj VARCHAR(18) UNIQUE,
    owner_email CITEXT NOT NULL,
    owner_name VARCHAR(150),
    segment VARCHAR(50) DEFAULT 'comercio_geral',
    tier VARCHAR(30) DEFAULT 'standard',
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING_APPROVAL',
    max_branches INTEGER NOT NULL DEFAULT 5,
    approved_by CITEXT,
    approved_at TIMESTAMPTZ,
    rejected_by CITEXT,
    rejected_at TIMESTAMPTZ,
    reject_reason VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ,
    CONSTRAINT chk_store_status CHECK (status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED', 'EXPIRED'))
);

CREATE INDEX IF NOT EXISTS idx_tenant_stores_tenant ON tenant_stores (tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_stores_owner ON tenant_stores (owner_email);
CREATE INDEX IF NOT EXISTS idx_tenant_stores_status ON tenant_stores (status);
CREATE INDEX IF NOT EXISTS idx_tenant_stores_slug ON tenant_stores (slug);

-- Trigger para updated_at
CREATE OR REPLACE FUNCTION set_tenant_store_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tenant_store_updated ON tenant_stores;
CREATE TRIGGER trg_tenant_store_updated
    BEFORE UPDATE ON tenant_stores
    FOR EACH ROW EXECUTE FUNCTION set_tenant_store_updated_at();

-- 2. Tabela de PINs de Ativação de Filiais
CREATE TABLE IF NOT EXISTS branch_activation_pins (
    activation_id VARCHAR(36) PRIMARY KEY,
    store_id VARCHAR(36) NOT NULL
        REFERENCES tenant_stores(store_id) ON DELETE CASCADE,
    pin VARCHAR(8) NOT NULL,
    pin_hash BYTEA NOT NULL,
    salt BYTEA NOT NULL,
    iterations INTEGER NOT NULL DEFAULT 600000,
    branch_email CITEXT NOT NULL,
    branch_name VARCHAR(120),
    branch_slug CITEXT,
    status VARCHAR(30) NOT NULL DEFAULT 'GENERATED',
    generated_by CITEXT NOT NULL,
    used_by CITEXT,
    used_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_activation_status CHECK (status IN ('GENERATED', 'USED', 'EXPIRED', 'REVOKED')),
    CONSTRAINT uq_branch_activation_pin UNIQUE (store_id, pin)
);

CREATE INDEX IF NOT EXISTS idx_branch_activation_store ON branch_activation_pins (store_id);
CREATE INDEX IF NOT EXISTS idx_branch_activation_email ON branch_activation_pins (branch_email);
CREATE INDEX IF NOT EXISTS idx_branch_activation_status ON branch_activation_pins (status);
CREATE INDEX IF NOT EXISTS idx_branch_activation_expires ON branch_activation_pins (expires_at);

CREATE OR REPLACE FUNCTION set_branch_activation_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_branch_activation_updated ON branch_activation_pins;
CREATE TRIGGER trg_branch_activation_updated
    BEFORE UPDATE ON branch_activation_pins
    FOR EACH ROW EXECUTE FUNCTION set_branch_activation_updated_at();

-- 3. Tabela de Associações de Lojas para Rateio de Mensalidade de Plataformas de Entrega
CREATE TABLE IF NOT EXISTS store_delivery_associations (
    association_id VARCHAR(36) PRIMARY KEY,
    matriz_store_id VARCHAR(36) NOT NULL
        REFERENCES tenant_stores(store_id) ON DELETE CASCADE,
    associated_store_id VARCHAR(36) NOT NULL
        REFERENCES tenant_stores(store_id) ON DELETE CASCADE,
    platform VARCHAR(50) NOT NULL, -- IFOOD, UBER_EATS, NOVENTA_NOVE_FOOD, RAPPI, KEETA
    fee_share_percent NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    fixed_fee_amount NUMERIC(10,2),
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    requested_by CITEXT,
    approved_by CITEXT,
    approved_at TIMESTAMPTZ,
    rejected_by CITEXT,
    rejected_at TIMESTAMPTZ,
    reject_reason VARCHAR(500),
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_association_status CHECK (status IN ('PENDING', 'ACTIVE', 'REJECTED', 'EXPIRED', 'CANCELLED')),
    CONSTRAINT chk_fee_share_percent CHECK (fee_share_percent >= 0 AND fee_share_percent <= 100),
    CONSTRAINT uq_store_delivery_assoc UNIQUE (matriz_store_id, associated_store_id, platform)
);

CREATE INDEX IF NOT EXISTS idx_store_delivery_assoc_matriz ON store_delivery_associations (matriz_store_id);
CREATE INDEX IF NOT EXISTS idx_store_delivery_assoc_associated ON store_delivery_associations (associated_store_id);
CREATE INDEX IF NOT EXISTS idx_store_delivery_assoc_status ON store_delivery_associations (status);
CREATE INDEX IF NOT EXISTS idx_store_delivery_assoc_platform ON store_delivery_associations (platform);

CREATE OR REPLACE FUNCTION set_store_delivery_assoc_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_store_delivery_assoc_updated ON store_delivery_associations;
CREATE TRIGGER trg_store_delivery_assoc_updated
    BEFORE UPDATE ON store_delivery_associations
    FOR EACH ROW EXECUTE FUNCTION set_store_delivery_assoc_updated_at();

-- 4. Tabela de Estoques por Filial (Sessão de estoque separada)
CREATE TABLE IF NOT EXISTS branch_inventories (
    inventory_id VARCHAR(36) PRIMARY KEY,
    branch_id UUID NOT NULL
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    store_id VARCHAR(36) NOT NULL
        REFERENCES tenant_stores(store_id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(500),
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    is_separate_session BOOLEAN NOT NULL DEFAULT TRUE,
    managed_by_store BOOLEAN NOT NULL DEFAULT TRUE,
    delivery_shared_from_matriz BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_sync_at TIMESTAMPTZ,
    CONSTRAINT chk_inventory_status CHECK (status IN ('ACTIVE', 'INACTIVE', 'SYNCING', 'ERROR')),
    CONSTRAINT uq_branch_inventory UNIQUE (branch_id)
);

CREATE INDEX IF NOT EXISTS idx_branch_inventory_branch ON branch_inventories (branch_id);
CREATE INDEX IF NOT EXISTS idx_branch_inventory_store ON branch_inventories (store_id);
CREATE INDEX IF NOT EXISTS idx_branch_inventory_tenant ON branch_inventories (tenant_id);
CREATE INDEX IF NOT EXISTS idx_branch_inventory_status ON branch_inventories (status);

CREATE OR REPLACE FUNCTION set_branch_inventory_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_branch_inventory_updated ON branch_inventories;
CREATE TRIGGER trg_branch_inventory_updated
    BEFORE UPDATE ON branch_inventories
    FOR EACH ROW EXECUTE FUNCTION set_branch_inventory_updated_at();

-- 5. View para facilitar consultas de Lojas com suas Filiais
CREATE OR REPLACE VIEW v_tenant_stores_with_branches AS
SELECT
    ts.store_id,
    ts.tenant_id,
    ts.name AS store_name,
    ts.slug AS store_slug,
    ts.trade_name,
    ts.cnpj,
    ts.owner_email,
    ts.owner_name,
    ts.segment,
    ts.tier,
    ts.status AS store_status,
    ts.max_branches,
    ts.approved_by,
    ts.approved_at,
    ts.created_at AS store_created_at,
    b.branch_id,
    b.name AS branch_name,
    b.slug AS branch_slug,
    b.is_active AS branch_active,
    b.created_at AS branch_created_at
FROM tenant_stores ts
LEFT JOIN tenant_delivery_branches b ON b.tenant_id = ts.tenant_id
WHERE ts.status IN ('APPROVED', 'PENDING_APPROVAL');

-- 6. View para associações de delivery ativas
CREATE OR REPLACE VIEW v_active_store_delivery_associations AS
SELECT
    sda.association_id,
    sda.matriz_store_id,
    ms.name AS matriz_store_name,
    ms.slug AS matriz_store_slug,
    sda.associated_store_id,
    as2.name AS associated_store_name,
    as2.slug AS associated_store_slug,
    sda.platform,
    sda.fee_share_percent,
    sda.fixed_fee_amount,
    sda.starts_at,
    sda.ends_at
FROM store_delivery_associations sda
JOIN tenant_stores ms ON ms.store_id = sda.matriz_store_id
JOIN tenant_stores as2 ON as2.store_id = sda.associated_store_id
WHERE sda.status = 'ACTIVE'
  AND (sda.starts_at IS NULL OR sda.starts_at <= CURRENT_TIMESTAMP)
  AND (sda.ends_at IS NULL OR sda.ends_at > CURRENT_TIMESTAMP)
  AND ms.status = 'APPROVED'
  AND as2.status = 'APPROVED';