-- V23: Pricing Recommendation System - Raw Materials, Profitability, and Recommendations
-- Extends RAG and agents for pricing recommendations per Matriz, Loja, and Filial

-- ============================================================
-- 1. RAW MATERIALS & SUPPLIERS TABLES
-- ============================================================

-- 1.1 Raw material inventory per tenant
CREATE TABLE IF NOT EXISTS tenant_raw_materials (
    material_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    name VARCHAR(160) NOT NULL,
    category VARCHAR(80) NOT NULL DEFAULT 'Geral',
    unit VARCHAR(20) NOT NULL, -- KG, L, UN, CX, PC
    current_stock NUMERIC(12,3) NOT NULL DEFAULT 0,
    min_stock NUMERIC(12,3) NOT NULL DEFAULT 0,
    max_stock NUMERIC(12,3),
    unit_cost NUMERIC(12,4) NOT NULL DEFAULT 0,
    supplier_id UUID,
    last_updated TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tenant_raw_materials_tenant ON tenant_raw_materials (tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_raw_materials_category ON tenant_raw_materials (tenant_id, category);
CREATE INDEX IF NOT EXISTS idx_tenant_raw_materials_supplier ON tenant_raw_materials (supplier_id);
CREATE INDEX IF NOT EXISTS idx_tenant_raw_materials_name_trgm ON tenant_raw_materials USING gin (name gin_trgm_ops);

COMMENT ON TABLE tenant_raw_materials IS 'Matérias-primas por tenant com estoque e custo unitário';
COMMENT ON COLUMN tenant_raw_materials.unit IS 'Unidade de medida: KG, L, UN, CX, PC';
COMMENT ON COLUMN tenant_raw_materials.unit_cost IS 'Custo unitário atual da matéria-prima';

-- 1.2 Supplier information
CREATE TABLE IF NOT EXISTS tenant_suppliers (
    supplier_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    name VARCHAR(160) NOT NULL,
    contact_email CITEXT,
    contact_phone VARCHAR(20),
    address VARCHAR(500),
    payment_terms VARCHAR(100), -- ex: "30 dias", "à vista", "15/30/45"
    rating NUMERIC(3,2) CHECK (rating >= 0 AND rating <= 5),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_tenant_supplier_name UNIQUE (tenant_id, name)
);

CREATE INDEX IF NOT EXISTS idx_tenant_suppliers_tenant ON tenant_suppliers (tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_suppliers_active ON tenant_suppliers (tenant_id, is_active);

COMMENT ON TABLE tenant_suppliers IS 'Fornecedores de matérias-primas por tenant';
COMMENT ON COLUMN tenant_suppliers.payment_terms IS 'Condições de pagamento (ex: 30 dias, à vista)';
COMMENT ON COLUMN tenant_suppliers.rating IS 'Avaliação do fornecedor (0-5)';

-- Add FK from tenant_raw_materials to tenant_suppliers
ALTER TABLE tenant_raw_materials
    ADD CONSTRAINT fk_tenant_raw_materials_supplier
    FOREIGN KEY (supplier_id) REFERENCES tenant_suppliers(supplier_id) ON DELETE SET NULL;

-- 1.3 Historical price tracking for raw materials
CREATE TABLE IF NOT EXISTS tenant_raw_material_prices (
    price_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id UUID NOT NULL
        REFERENCES tenant_raw_materials(material_id) ON DELETE CASCADE,
    supplier_id UUID
        REFERENCES tenant_suppliers(supplier_id) ON DELETE SET NULL,
    unit_cost NUMERIC(12,4) NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'BRL',
    effective_date DATE NOT NULL,
    source VARCHAR(50) NOT NULL DEFAULT 'MANUAL', -- MANUAL, INVOICE, API, MARKET
    notes VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tenant_raw_material_prices_material ON tenant_raw_material_prices (material_id, effective_date DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_raw_material_prices_supplier ON tenant_raw_material_prices (supplier_id, effective_date DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_raw_material_prices_date ON tenant_raw_material_prices (effective_date);

COMMENT ON TABLE tenant_raw_material_prices IS 'Histórico de preços de matérias-primas por fornecedor';
COMMENT ON COLUMN tenant_raw_material_prices.source IS 'Fonte do preço: MANUAL, INVOICE, API, MARKET';

-- 1.4 Branch-level raw material stock
CREATE TABLE IF NOT EXISTS tenant_branch_raw_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    material_id UUID NOT NULL
        REFERENCES tenant_raw_materials(material_id) ON DELETE CASCADE,
    current_stock NUMERIC(12,3) NOT NULL DEFAULT 0,
    reserved_stock NUMERIC(12,3) NOT NULL DEFAULT 0,
    last_inventory_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_branch_raw_material UNIQUE (branch_id, material_id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_branch_raw_materials_branch ON tenant_branch_raw_materials (branch_id);
CREATE INDEX IF NOT EXISTS idx_tenant_branch_raw_materials_material ON tenant_branch_raw_materials (material_id);

COMMENT ON TABLE tenant_branch_raw_materials IS 'Estoque de matérias-primas por filial';
COMMENT ON COLUMN tenant_branch_raw_materials.reserved_stock IS 'Estoque reservado para produção em andamento';

-- ============================================================
-- 2. PROFITABILITY & MARGINS TABLES
-- ============================================================

-- 2.1 Profitability config per store (Matriz/Loja level)
CREATE TABLE IF NOT EXISTS tenant_store_profitability (
    store_id VARCHAR(36) PRIMARY KEY
        REFERENCES tenant_stores(store_id) ON DELETE CASCADE,
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    target_margin_pct NUMERIC(5,2) NOT NULL DEFAULT 30.00, -- Margem alvo (%)
    min_margin_pct NUMERIC(5,2) NOT NULL DEFAULT 15.00,    -- Margem mínima aceitável (%)
    overhead_cost_pct NUMERIC(5,2) NOT NULL DEFAULT 20.00, -- Custo fixo/overhead (% sobre custo)
    delivery_cost_share_pct NUMERIC(5,2) NOT NULL DEFAULT 10.00, -- % do custo de delivery rateado
    updated_by CITEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_target_margin CHECK (target_margin_pct >= 0 AND target_margin_pct <= 100),
    CONSTRAINT chk_min_margin CHECK (min_margin_pct >= 0 AND min_margin_pct <= 100),
    CONSTRAINT chk_overhead CHECK (overhead_cost_pct >= 0 AND overhead_cost_pct <= 100),
    CONSTRAINT chk_delivery_share CHECK (delivery_cost_share_pct >= 0 AND delivery_cost_share_pct <= 100)
);

CREATE INDEX IF NOT EXISTS idx_tenant_store_profitability_tenant ON tenant_store_profitability (tenant_id);

COMMENT ON TABLE tenant_store_profitability IS 'Configuração de lucratividade por loja (Matriz/Loja)';
COMMENT ON COLUMN tenant_store_profitability.target_margin_pct IS 'Margem de lucro alvo (%)';
COMMENT ON COLUMN tenant_store_profitability.min_margin_pct IS 'Margem mínima aceitável (%)';
COMMENT ON COLUMN tenant_store_profitability.overhead_cost_pct IS 'Percentual de custos fixos/overhead sobre custo total';
COMMENT ON COLUMN tenant_store_profitability.delivery_cost_share_pct IS 'Percentual do custo de delivery a ser rateado nos itens';

-- 2.2 Profitability config per branch (Filial level - can override store config)
CREATE TABLE IF NOT EXISTS tenant_branch_profitability (
    branch_id UUID PRIMARY KEY
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    store_id VARCHAR(36) NOT NULL
        REFERENCES tenant_stores(store_id) ON DELETE CASCADE,
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    target_margin_pct NUMERIC(5,2) NOT NULL DEFAULT 30.00,
    min_margin_pct NUMERIC(5,2) NOT NULL DEFAULT 15.00,
    overhead_cost_pct NUMERIC(5,2) NOT NULL DEFAULT 20.00,
    delivery_cost_share_pct NUMERIC(5,2) NOT NULL DEFAULT 10.00,
    updated_by CITEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_branch_target_margin CHECK (target_margin_pct >= 0 AND target_margin_pct <= 100),
    CONSTRAINT chk_branch_min_margin CHECK (min_margin_pct >= 0 AND min_margin_pct <= 100),
    CONSTRAINT chk_branch_overhead CHECK (overhead_cost_pct >= 0 AND overhead_cost_pct <= 100),
    CONSTRAINT chk_branch_delivery_share CHECK (delivery_cost_share_pct >= 0 AND delivery_cost_share_pct <= 100)
);

CREATE INDEX IF NOT EXISTS idx_tenant_branch_profitability_store ON tenant_branch_profitability (store_id);
CREATE INDEX IF NOT EXISTS idx_tenant_branch_profitability_tenant ON tenant_branch_profitability (tenant_id);

COMMENT ON TABLE tenant_branch_profitability IS 'Configuração de lucratividade por filial (pode sobrescrever loja)';

-- 2.3 Calculated cost per menu item
CREATE TABLE IF NOT EXISTS tenant_item_costs (
    item_id UUID NOT NULL,
    branch_id UUID NOT NULL
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    store_id VARCHAR(36)
        REFERENCES tenant_stores(store_id) ON DELETE SET NULL,
    raw_material_cost NUMERIC(12,4) NOT NULL DEFAULT 0,
    delivery_cost_share NUMERIC(12,4) NOT NULL DEFAULT 0,
    overhead_share NUMERIC(12,4) NOT NULL DEFAULT 0,
    total_cost NUMERIC(12,4) NOT NULL DEFAULT 0,
    suggested_price NUMERIC(12,2) NOT NULL DEFAULT 0,
    margin_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
    calculated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (item_id, branch_id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_item_costs_branch ON tenant_item_costs (branch_id);
CREATE INDEX IF NOT EXISTS idx_tenant_item_costs_tenant ON tenant_item_costs (tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_item_costs_store ON tenant_item_costs (store_id);
CREATE INDEX IF NOT EXISTS idx_tenant_item_costs_calculated ON tenant_item_costs (calculated_at DESC);

COMMENT ON TABLE tenant_item_costs IS 'Custo calculado por item do cardápio por filial';
COMMENT ON COLUMN tenant_item_costs.raw_material_cost IS 'Custo das matérias-primas do item';
COMMENT ON COLUMN tenant_item_costs.delivery_cost_share IS 'Rateio do custo de delivery';
COMMENT ON COLUMN tenant_item_costs.overhead_share IS 'Rateio do overhead (custos fixos)';
COMMENT ON COLUMN tenant_item_costs.total_cost IS 'Custo total = matéria-prima + delivery + overhead';
COMMENT ON COLUMN tenant_item_costs.suggested_price IS 'Preço sugerido baseado na margem alvo';
COMMENT ON COLUMN tenant_item_costs.margin_pct IS 'Margem real calculada (%)';

-- 2.4 Delivery cost tracking per platform/branch
CREATE TABLE IF NOT EXISTS tenant_delivery_costs (
    cost_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    branch_id UUID NOT NULL
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    platform VARCHAR(50) NOT NULL, -- IFOOD, UBER_EATS, NOVENTA_NOVE_FOOD, RAPPI, KEETA, OWN
    avg_delivery_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
    avg_distance_km NUMERIC(6,2) NOT NULL DEFAULT 0,
    cost_per_km NUMERIC(8,4) NOT NULL DEFAULT 0,
    fixed_cost NUMERIC(10,2) NOT NULL DEFAULT 0,
    variable_cost_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_delivery_cost_period UNIQUE (tenant_id, branch_id, platform, period_start, period_end)
);

CREATE INDEX IF NOT EXISTS idx_tenant_delivery_costs_branch ON tenant_delivery_costs (branch_id, period_start DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_delivery_costs_tenant ON tenant_delivery_costs (tenant_id, period_start DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_delivery_costs_platform ON tenant_delivery_costs (platform, period_start DESC);

COMMENT ON TABLE tenant_delivery_costs IS 'Custos de delivery por plataforma/filial por período';
COMMENT ON COLUMN tenant_delivery_costs.platform IS 'Plataforma: IFOOD, UBER_EATS, NOVENTA_NOVE_FOOD, RAPPI, KEETA, OWN';
COMMENT ON COLUMN tenant_delivery_costs.variable_cost_pct IS 'Custo variável como % do valor do pedido';

-- ============================================================
-- 3. RECOMMENDATIONS TABLES
-- ============================================================

-- 3.1 What to produce/stock recommendations
CREATE TABLE IF NOT EXISTS tenant_production_recommendations (
    recommendation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    store_id VARCHAR(36)
        REFERENCES tenant_stores(store_id) ON DELETE SET NULL,
    branch_id UUID
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE SET NULL,
    level VARCHAR(20) NOT NULL CHECK (level IN ('MATRIZ', 'LOJA', 'FILIAL')),
    item_id UUID NOT NULL,
    item_name VARCHAR(160) NOT NULL,
    category VARCHAR(80) NOT NULL,
    recommended_action VARCHAR(20) NOT NULL CHECK (recommended_action IN ('PRODUCE', 'STOCK', 'REDUCE', 'DISCONTINUE')),
    recommended_quantity NUMERIC(12,3),
    reasoning TEXT NOT NULL,
    confidence_score NUMERIC(3,2) NOT NULL CHECK (confidence_score >= 0 AND confidence_score <= 1),
    generated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    valid_until TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'IMPLEMENTED'))
);

CREATE INDEX IF NOT EXISTS idx_tenant_production_rec_tenant ON tenant_production_recommendations (tenant_id, generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_production_rec_store ON tenant_production_recommendations (store_id, generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_production_rec_branch ON tenant_production_recommendations (branch_id, generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_production_rec_level ON tenant_production_recommendations (level, status);
CREATE INDEX IF NOT EXISTS idx_tenant_production_rec_item ON tenant_production_recommendations (item_id);
CREATE INDEX IF NOT EXISTS idx_tenant_production_rec_status ON tenant_production_recommendations (status, valid_until);

COMMENT ON TABLE tenant_production_recommendations IS 'Recomendações do que produzir/estocar por nível (Matriz/Loja/Filial)';
COMMENT ON COLUMN tenant_production_recommendations.level IS 'Nível da recomendação: MATRIZ, LOJA, FILIAL';
COMMENT ON COLUMN tenant_production_recommendations.recommended_action IS 'Ação: PRODUCE, STOCK, REDUCE, DISCONTINUE';
COMMENT ON COLUMN tenant_production_recommendations.confidence_score IS 'Score de confiança 0-1';

-- 3.2 Suggested final prices
CREATE TABLE IF NOT EXISTS tenant_pricing_recommendations (
    recommendation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    store_id VARCHAR(36)
        REFERENCES tenant_stores(store_id) ON DELETE SET NULL,
    branch_id UUID
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE SET NULL,
    level VARCHAR(20) NOT NULL CHECK (level IN ('MATRIZ', 'LOJA', 'FILIAL')),
    item_id UUID NOT NULL,
    item_name VARCHAR(160) NOT NULL,
    current_price NUMERIC(12,2) NOT NULL,
    suggested_price NUMERIC(12,2) NOT NULL,
    raw_material_cost NUMERIC(12,4) NOT NULL,
    delivery_cost NUMERIC(12,4) NOT NULL,
    margin_pct NUMERIC(5,2) NOT NULL,
    price_change_pct NUMERIC(6,2) NOT NULL, -- % de mudança do preço atual
    reasoning TEXT NOT NULL,
    confidence_score NUMERIC(3,2) NOT NULL CHECK (confidence_score >= 0 AND confidence_score <= 1),
    generated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    valid_until TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'IMPLEMENTED'))
);

CREATE INDEX IF NOT EXISTS idx_tenant_pricing_rec_tenant ON tenant_pricing_recommendations (tenant_id, generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_pricing_rec_store ON tenant_pricing_recommendations (store_id, generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_pricing_rec_branch ON tenant_pricing_recommendations (branch_id, generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_pricing_rec_level ON tenant_pricing_recommendations (level, status);
CREATE INDEX IF NOT EXISTS idx_tenant_pricing_rec_item ON tenant_pricing_recommendations (item_id);
CREATE INDEX IF NOT EXISTS idx_tenant_pricing_rec_status ON tenant_pricing_recommendations (status, valid_until);

COMMENT ON TABLE tenant_pricing_recommendations IS 'Recomendações de preço final sugerido por nível (Matriz/Loja/Filial)';
COMMENT ON COLUMN tenant_pricing_recommendations.level IS 'Nível da recomendação: MATRIZ, LOJA, FILIAL';
COMMENT ON COLUMN tenant_pricing_recommendations.price_change_pct IS 'Variação percentual do preço atual para sugerido';

-- 3.3 Changeable items for Public Menu gamification
CREATE TABLE IF NOT EXISTS tenant_menu_gamification_recommendations (
    recommendation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    store_id VARCHAR(36)
        REFERENCES tenant_stores(store_id) ON DELETE SET NULL,
    branch_id UUID
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE SET NULL,
    level VARCHAR(20) NOT NULL CHECK (level IN ('MATRIZ', 'LOJA', 'FILIAL')),
    item_id UUID NOT NULL,
    item_name VARCHAR(160) NOT NULL,
    is_changeable BOOLEAN NOT NULL DEFAULT TRUE,
    change_type VARCHAR(20) NOT NULL CHECK (change_type IN ('PRICE', 'DESCRIPTION', 'AVAILABILITY', 'IMAGE')),
    suggested_change JSONB NOT NULL DEFAULT '{}'::JSONB,
    engagement_potential_score NUMERIC(3,2) NOT NULL CHECK (engagement_potential_score >= 0 AND engagement_potential_score <= 1),
    reasoning TEXT NOT NULL,
    generated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    valid_until TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'IMPLEMENTED'))
);

CREATE INDEX IF NOT EXISTS idx_tenant_menu_gamification_rec_tenant ON tenant_menu_gamification_recommendations (tenant_id, generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_menu_gamification_rec_store ON tenant_menu_gamification_recommendations (store_id, generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_menu_gamification_rec_branch ON tenant_menu_gamification_recommendations (branch_id, generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_menu_gamification_rec_level ON tenant_menu_gamification_recommendations (level, status);
CREATE INDEX IF NOT EXISTS idx_tenant_menu_gamification_rec_item ON tenant_menu_gamification_recommendations (item_id);
CREATE INDEX IF NOT EXISTS idx_tenant_menu_gamification_rec_changeable ON tenant_menu_gamification_recommendations (is_changeable, change_type);
CREATE INDEX IF NOT EXISTS idx_tenant_menu_gamification_rec_status ON tenant_menu_gamification_recommendations (status, valid_until);

COMMENT ON TABLE tenant_menu_gamification_recommendations IS 'Itens alteráveis no Menu Público para maximizar engajamento da gamificação';
COMMENT ON COLUMN tenant_menu_gamification_recommendations.change_type IS 'Tipo de alteração: PRICE, DESCRIPTION, AVAILABILITY, IMAGE';
COMMENT ON COLUMN tenant_menu_gamification_recommendations.suggested_change IS 'JSON com detalhes da mudança sugerida';
COMMENT ON COLUMN tenant_menu_gamification_recommendations.engagement_potential_score IS 'Potencial de engajamento 0-1';

-- ============================================================
-- 4. TRIGGERS FOR updated_at
-- ============================================================

-- Raw materials
CREATE OR REPLACE FUNCTION set_tenant_raw_materials_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tenant_raw_materials_updated ON tenant_raw_materials;
CREATE TRIGGER trg_tenant_raw_materials_updated
    BEFORE UPDATE ON tenant_raw_materials
    FOR EACH ROW EXECUTE FUNCTION set_tenant_raw_materials_updated_at();

-- Suppliers
CREATE OR REPLACE FUNCTION set_tenant_suppliers_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tenant_suppliers_updated ON tenant_suppliers;
CREATE TRIGGER trg_tenant_suppliers_updated
    BEFORE UPDATE ON tenant_suppliers
    FOR EACH ROW EXECUTE FUNCTION set_tenant_suppliers_updated_at();

-- Branch raw materials
CREATE OR REPLACE FUNCTION set_tenant_branch_raw_materials_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tenant_branch_raw_materials_updated ON tenant_branch_raw_materials;
CREATE TRIGGER trg_tenant_branch_raw_materials_updated
    BEFORE UPDATE ON tenant_branch_raw_materials
    FOR EACH ROW EXECUTE FUNCTION set_tenant_branch_raw_materials_updated_at();

-- Store profitability
CREATE OR REPLACE FUNCTION set_tenant_store_profitability_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tenant_store_profitability_updated ON tenant_store_profitability;
CREATE TRIGGER trg_tenant_store_profitability_updated
    BEFORE UPDATE ON tenant_store_profitability
    FOR EACH ROW EXECUTE FUNCTION set_tenant_store_profitability_updated_at();

-- Branch profitability
CREATE OR REPLACE FUNCTION set_tenant_branch_profitability_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tenant_branch_profitability_updated ON tenant_branch_profitability;
CREATE TRIGGER trg_tenant_branch_profitability_updated
    BEFORE UPDATE ON tenant_branch_profitability
    FOR EACH ROW EXECUTE FUNCTION set_tenant_branch_profitability_updated_at();

-- ============================================================
-- 5. VIEWS FOR EASY QUERYING
-- ============================================================

-- View: Raw materials with supplier info
CREATE OR REPLACE VIEW v_tenant_raw_materials_with_supplier AS
SELECT
    rm.material_id,
    rm.tenant_id,
    rm.name,
    rm.category,
    rm.unit,
    rm.current_stock,
    rm.min_stock,
    rm.max_stock,
    rm.unit_cost,
    rm.last_updated,
    s.supplier_id,
    s.name AS supplier_name,
    s.contact_email AS supplier_email,
    s.payment_terms,
    s.rating AS supplier_rating
FROM tenant_raw_materials rm
LEFT JOIN tenant_suppliers s ON s.supplier_id = rm.supplier_id;

-- View: Branch raw materials with material details
CREATE OR REPLACE VIEW v_tenant_branch_raw_materials_detail AS
SELECT
    brm.id,
    brm.branch_id,
    b.name AS branch_name,
    b.slug AS branch_slug,
    brm.material_id,
    rm.name AS material_name,
    rm.category,
    rm.unit,
    brm.current_stock,
    brm.reserved_stock,
    (brm.current_stock - brm.reserved_stock) AS available_stock,
    rm.min_stock,
    rm.max_stock,
    rm.unit_cost,
    (brm.current_stock * rm.unit_cost) AS stock_value,
    brm.last_inventory_date,
    CASE
        WHEN brm.current_stock <= rm.min_stock THEN 'LOW'
        WHEN rm.max_stock IS NOT NULL AND brm.current_stock >= rm.max_stock THEN 'OVERSTOCKED'
        ELSE 'OK'
    END AS stock_status
FROM tenant_branch_raw_materials brm
JOIN tenant_delivery_branches b ON b.branch_id = brm.branch_id
JOIN tenant_raw_materials rm ON rm.material_id = brm.material_id;

-- View: Store profitability with branch overrides
CREATE OR REPLACE VIEW v_tenant_profitability_resolved AS
SELECT
    CASE WHEN bp.branch_id IS NOT NULL THEN bp.branch_id::text ELSE sp.store_id END AS entity_id,
    bp.branch_id,
    sp.store_id,
    sp.tenant_id,
    COALESCE(bp.target_margin_pct, sp.target_margin_pct) AS target_margin_pct,
    COALESCE(bp.min_margin_pct, sp.min_margin_pct) AS min_margin_pct,
    COALESCE(bp.overhead_cost_pct, sp.overhead_cost_pct) AS overhead_cost_pct,
    COALESCE(bp.delivery_cost_share_pct, sp.delivery_cost_share_pct) AS delivery_cost_share_pct,
    CASE WHEN bp.branch_id IS NOT NULL THEN 'BRANCH' ELSE 'STORE' END AS config_level
FROM tenant_store_profitability sp
LEFT JOIN tenant_branch_profitability bp ON bp.store_id = sp.store_id;

-- View: Item costs with profitability context
CREATE OR REPLACE VIEW v_tenant_item_costs_with_margin AS
SELECT
    ic.*,
    tc.name AS item_name,
    tc.category,
    b.name AS branch_name,
    b.slug AS branch_slug,
    COALESCE(bp.target_margin_pct, sp.target_margin_pct) AS target_margin_pct,
    COALESCE(bp.min_margin_pct, sp.min_margin_pct) AS min_margin_pct,
    CASE
        WHEN ic.suggested_price > 0 THEN ((ic.suggested_price - ic.total_cost) / ic.suggested_price) * 100
        ELSE 0
    END AS calculated_margin_pct,
    CASE
        WHEN ic.margin_pct >= COALESCE(bp.min_margin_pct, sp.min_margin_pct) THEN 'OK'
        WHEN ic.margin_pct >= 0 THEN 'BELOW_MIN'
        ELSE 'NEGATIVE'
    END AS margin_status
FROM tenant_item_costs ic
JOIN tenant_delivery_catalog_items tc ON tc.item_id = ic.item_id AND tc.tenant_id = ic.tenant_id
JOIN tenant_delivery_branches b ON b.branch_id = ic.branch_id
LEFT JOIN tenant_branch_profitability bp ON bp.branch_id = ic.branch_id
LEFT JOIN tenant_store_profitability sp ON sp.store_id = ic.store_id;

-- View: Pending recommendations by level
CREATE OR REPLACE VIEW v_pending_recommendations_by_level AS
SELECT 'PRODUCTION' AS rec_type, pr.recommendation_id, pr.tenant_id, pr.store_id, pr.branch_id, pr.level,
       pr.item_id, pr.item_name, pr.category, pr.recommended_action AS action,
       pr.reasoning, pr.confidence_score, pr.generated_at, pr.valid_until, pr.status
FROM tenant_production_recommendations pr
WHERE pr.status = 'PENDING' AND (pr.valid_until IS NULL OR pr.valid_until > CURRENT_TIMESTAMP)

UNION ALL

SELECT 'PRICING' AS rec_type, pr.recommendation_id, pr.tenant_id, pr.store_id, pr.branch_id, pr.level,
       pr.item_id, pr.item_name, NULL AS category, 'PRICE_UPDATE' AS action,
       pr.reasoning, pr.confidence_score, pr.generated_at, pr.valid_until, pr.status
FROM tenant_pricing_recommendations pr
WHERE pr.status = 'PENDING' AND (pr.valid_until IS NULL OR pr.valid_until > CURRENT_TIMESTAMP)

UNION ALL

SELECT 'GAMIFICATION' AS rec_type, mgr.recommendation_id, mgr.tenant_id, mgr.store_id, mgr.branch_id, mgr.level,
       mgr.item_id, mgr.item_name, NULL AS category, mgr.change_type AS action,
       mgr.reasoning, mgr.engagement_potential_score AS confidence_score, mgr.generated_at, mgr.valid_until, mgr.status
FROM tenant_menu_gamification_recommendations mgr
WHERE mgr.status = 'PENDING' AND (mgr.valid_until IS NULL OR mgr.valid_until > CURRENT_TIMESTAMP)

ORDER BY rec_type, level, generated_at DESC;

-- ============================================================
-- 6. GRANTS (if using role-based access)
-- ============================================================
-- GRANT SELECT ON ALL TABLES IN SCHEMA public TO alex_readonly;
-- GRANT INSERT, UPDATE ON tenant_raw_materials, tenant_suppliers, tenant_raw_material_prices, tenant_branch_raw_materials TO alex_writer;
-- GRANT INSERT, UPDATE ON tenant_store_profitability, tenant_branch_profitability, tenant_item_costs, tenant_delivery_costs TO alex_writer;
-- GRANT INSERT, UPDATE ON tenant_production_recommendations, tenant_pricing_recommendations, tenant_menu_gamification_recommendations TO alex_writer;