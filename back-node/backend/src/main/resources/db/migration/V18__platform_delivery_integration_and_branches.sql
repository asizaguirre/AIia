-- V18: Otimização de Filiais - Conta Única do Parceiro + Pool de Entregadores
-- Permite uma única conta iFood/Uber Eats/99Food/Rappi/Keeta por tenant
-- com múltiplos merchant_ids (um por filial) e pool compartilhado de entregadores

-- 1. Integração em nível de plataforma (conta única por tenant por plataforma)
CREATE TABLE IF NOT EXISTS tenant_platform_delivery_integrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    platform VARCHAR(50) NOT NULL, -- IFOOD, UBER_EATS, NOVENTA_NOVE_FOOD, RAPPI, KEETA
    -- Credenciais da conta mestre do parceiro (client_id, client_secret, etc.)
    encrypted_credentials TEXT NOT NULL, -- AES-256-GCM cifrado com chave derivada do tenant_token
    status VARCHAR(50) NOT NULL DEFAULT 'CONFIGURED', -- CONFIGURED, AUTHORIZED, ACTIVE, INACTIVE
    -- Configurações da conta mestre
    master_account_name VARCHAR(255), -- Nome da conta no portal do parceiro
    account_type VARCHAR(50) DEFAULT 'CENTRALIZED', -- CENTRALIZED (client_credentials), DISTRIBUTED (OAuth)
    logistics_mode VARCHAR(50) DEFAULT 'PLATFORM', -- PLATFORM, OWN, HYBRID
    -- Metadados
    catalog_sync_status VARCHAR(50) DEFAULT 'NOT_SYNCED',
    last_catalog_sync_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_id, platform)
);

CREATE INDEX IF NOT EXISTS idx_platform_integrations_tenant
    ON tenant_platform_delivery_integrations (tenant_id);

-- 2. Mapeamento de Merchant ID por Filial (branch)
CREATE TABLE IF NOT EXISTS tenant_delivery_branch_merchants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    branch_id UUID NOT NULL
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    platform VARCHAR(50) NOT NULL, -- IFOOD, UBER_EATS, NOVENTA_NOVE_FOOD, RAPPI, KEETA
    merchant_id VARCHAR(100) NOT NULL, -- ID da loja no portal do parceiro
    merchant_name VARCHAR(255), -- Nome da loja no portal
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    -- Configurações específicas da filial nesta plataforma
    delivery_radius_km NUMERIC(5,2) DEFAULT 7.0,
    min_order_value NUMERIC(10,2) DEFAULT 0.00,
    estimated_prep_time_min INTEGER DEFAULT 30,
    -- Sincronização
    catalog_sync_status VARCHAR(50) DEFAULT 'NOT_SYNCED',
    last_catalog_sync_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_id, branch_id, platform),
    UNIQUE (platform, merchant_id) -- Um merchant_id pertence a uma única filial
);

CREATE INDEX IF NOT EXISTS idx_branch_merchants_tenant_branch
    ON tenant_delivery_branch_merchants (tenant_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_branch_merchants_platform_merchant
    ON tenant_delivery_branch_merchants (platform, merchant_id);

-- 3. Pool de Entregadores Compartilhado (nível tenant)
CREATE TABLE IF NOT EXISTS tenant_delivery_drivers (
    driver_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    -- Identificação do entregador
    external_driver_id VARCHAR(100), -- ID no sistema do parceiro (se integrado)
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    document VARCHAR(20), -- CPF/CNPJ
    vehicle_type VARCHAR(50), -- MOTO, BIKE, CAR, FOOT
    vehicle_plate VARCHAR(10),
    -- Status e disponibilidade
    status VARCHAR(50) NOT NULL DEFAULT 'OFFLINE', -- ONLINE, OFFLINE, BUSY, ON_BREAK
    current_branch_id UUID
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE SET NULL,
    -- Área de atuação (raio em km a partir da filial atual)
    coverage_radius_km NUMERIC(5,2) DEFAULT 5.0,
    -- Métricas
    total_deliveries INTEGER NOT NULL DEFAULT 0,
    avg_delivery_time_min NUMERIC(5,2),
    rating NUMERIC(3,2),
    -- Integração com parceiro (webhook endpoints, tokens, etc.)
    platform_driver_data JSONB DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_drivers_tenant_status
    ON tenant_delivery_drivers (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_drivers_tenant_branch
    ON tenant_delivery_drivers (tenant_id, current_branch_id);

-- 4. Alocação de Entregadores por Filial (quais entregadores atendem qual filial)
CREATE TABLE IF NOT EXISTS tenant_delivery_branch_drivers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    branch_id UUID NOT NULL
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    driver_id UUID NOT NULL
        REFERENCES tenant_delivery_drivers(driver_id) ON DELETE CASCADE,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE, -- Filial principal do entregador
    priority INTEGER NOT NULL DEFAULT 100, -- Prioridade (menor = mais prioritário)
    max_concurrent_orders INTEGER NOT NULL DEFAULT 3,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (branch_id, driver_id)
);

CREATE INDEX IF NOT EXISTS idx_branch_drivers_branch
    ON tenant_delivery_branch_drivers (branch_id);
CREATE INDEX IF NOT EXISTS idx_branch_drivers_driver
    ON tenant_delivery_branch_drivers (driver_id);

-- 5. Roteamento de Pedidos por Merchant ID (ordem → filial)
ALTER TABLE tenant_delivery_orders
    ADD COLUMN IF NOT EXISTS branch_id UUID
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS merchant_id VARCHAR(100),
    ADD COLUMN IF NOT EXISTS assigned_driver_id UUID
        REFERENCES tenant_delivery_drivers(driver_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS routing_status VARCHAR(50) DEFAULT 'PENDING', -- PENDING, ROUTED, ASSIGNED, PICKED_UP
    ADD COLUMN IF NOT EXISTS routed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_delivery_orders_branch
    ON tenant_delivery_orders (tenant_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_delivery_orders_merchant
    ON tenant_delivery_orders (platform, merchant_id);
CREATE INDEX IF NOT EXISTS idx_delivery_orders_driver
    ON tenant_delivery_orders (tenant_id, assigned_driver_id);

-- 6. Trigger para atualizar updated_at
CREATE OR REPLACE FUNCTION set_platform_integration_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_platform_integration_updated ON tenant_platform_delivery_integrations;
CREATE TRIGGER trg_platform_integration_updated
    BEFORE UPDATE ON tenant_platform_delivery_integrations
    FOR EACH ROW EXECUTE FUNCTION set_platform_integration_updated_at();

CREATE OR REPLACE FUNCTION set_branch_merchant_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_branch_merchant_updated ON tenant_delivery_branch_merchants;
CREATE TRIGGER trg_branch_merchant_updated
    BEFORE UPDATE ON tenant_delivery_branch_merchants
    FOR EACH ROW EXECUTE FUNCTION set_branch_merchant_updated_at();

-- 7. View para facilitar consultas de roteamento
CREATE OR REPLACE VIEW v_tenant_delivery_routing AS
SELECT
    bm.tenant_id,
    bm.platform,
    bm.merchant_id,
    bm.branch_id,
    b.name AS branch_name,
    b.slug AS branch_slug,
    b.pickup_address,
    b.pickup_city,
    b.pickup_state,
    bm.is_active AS merchant_active,
    b.is_active AS branch_active
FROM tenant_delivery_branch_merchants bm
JOIN tenant_delivery_branches b ON b.branch_id = bm.branch_id
WHERE bm.is_active = TRUE AND b.is_active = TRUE;