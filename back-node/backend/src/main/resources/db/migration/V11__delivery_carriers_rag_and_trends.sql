-- V11: Suporte a RAG de produtos, mercado, frete e transportadoras mais baratas
CREATE TABLE IF NOT EXISTS rag_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    raw_content TEXT NOT NULL,
    doc_type VARCHAR(50) DEFAULT 'catalog_item',
    is_indexed BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_rag_documents_tenant ON rag_documents(tenant_id);
CREATE INDEX IF NOT EXISTS idx_rag_documents_updated ON rag_documents(updated_at);

-- Transportadoras / Provedores de frete configurados e tabela de cotação
CREATE TABLE IF NOT EXISTS tenant_delivery_carriers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    carrier_key VARCHAR(50) NOT NULL, -- PROPRIA, UBER_DIRECT, IFOOD_ENTREGA, RAPPI_TURBO, LOGGI, LALAMOVE, KEETA
    carrier_name VARCHAR(100) NOT NULL,
    base_fee NUMERIC(10, 2) NOT NULL DEFAULT 5.00,
    fee_per_km NUMERIC(10, 2) NOT NULL DEFAULT 1.50,
    min_delivery_time_min INTEGER NOT NULL DEFAULT 20,
    max_delivery_time_min INTEGER NOT NULL DEFAULT 45,
    hire_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    auto_select_cheapest BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_id, carrier_key)
);

CREATE INDEX IF NOT EXISTS idx_tenant_delivery_carriers_tenant ON tenant_delivery_carriers(tenant_id);

-- Pesquisa e tendências de busca do comércio em plataformas parceiras
CREATE TABLE IF NOT EXISTS delivery_market_trends (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    segment VARCHAR(80) NOT NULL,
    platform VARCHAR(50) NOT NULL,
    product_category VARCHAR(100) NOT NULL,
    keyword VARCHAR(150) NOT NULL,
    search_volume_score INTEGER NOT NULL DEFAULT 100,
    trending_growth_pct NUMERIC(5, 2) NOT NULL DEFAULT 0.0,
    recommended_action TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_delivery_market_trends_segment ON delivery_market_trends(segment, platform);
