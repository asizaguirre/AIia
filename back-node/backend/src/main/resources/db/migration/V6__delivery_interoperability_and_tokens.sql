-- V6: Interoperabilidade Multi-Tenant com Plataformas de Entrega (iFood, 99Food, Rappi, Uber Eats, Keeta)
-- Amarrada estritamente ao Token do Negócio (tenant_token)

CREATE TABLE IF NOT EXISTS delivery_onboarding (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(64) NOT NULL,
    tenant_token VARCHAR(128) NOT NULL,
    cnpj VARCHAR(20) NOT NULL,
    cnae VARCHAR(20) NOT NULL,
    razao_social VARCHAR(255) NOT NULL,
    nome_fantasia VARCHAR(255) NOT NULL,
    vertical VARCHAR(50) NOT NULL DEFAULT 'alimentacao', -- alimentacao, mercado, farmacia, pet, conveniencia, ecommerce
    banco_codigo VARCHAR(10) NOT NULL,
    banco_agencia VARCHAR(10) NOT NULL,
    banco_conta VARCHAR(20) NOT NULL,
    banco_tipo_conta VARCHAR(20) DEFAULT 'PJ_CORRENTE',
    banco_chave_pix VARCHAR(100),
    cep VARCHAR(10) NOT NULL,
    logradouro VARCHAR(255) NOT NULL,
    numero VARCHAR(20) NOT NULL,
    complemento VARCHAR(100),
    bairro VARCHAR(100) NOT NULL,
    cidade VARCHAR(100) NOT NULL,
    estado VARCHAR(2) NOT NULL,
    responsavel_nome VARCHAR(255) NOT NULL,
    responsavel_cpf VARCHAR(14) NOT NULL,
    responsavel_rg VARCHAR(20),
    horarios_funcionamento JSONB NOT NULL DEFAULT '{}'::JSONB,
    logistica_tipo VARCHAR(50) NOT NULL DEFAULT 'propria', -- propria, plataforma, hibrida
    raio_entrega_km NUMERIC(5,2) DEFAULT 7.0,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_token)
);

CREATE INDEX IF NOT EXISTS idx_delivery_onboarding_token ON delivery_onboarding (tenant_token);
CREATE INDEX IF NOT EXISTS idx_delivery_onboarding_tenant ON delivery_onboarding (tenant_id);

CREATE TABLE IF NOT EXISTS delivery_integrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(64) NOT NULL,
    tenant_token VARCHAR(128) NOT NULL,
    platform VARCHAR(50) NOT NULL, -- IFOOD, NOVENTA_NOVE_FOOD, RAPPI, UBER_EATS, KEETA, OUTRA
    status VARCHAR(50) NOT NULL DEFAULT 'PENDING_PARTNER_REGISTRATION', -- CONFIGURED, ACTIVE, PENDING_PARTNER_REGISTRATION, INACTIVE
    merchant_id VARCHAR(100),
    encrypted_credentials TEXT, -- AES-256-GCM cifrado com chave derivada do tenant_token
    logistics_mode VARCHAR(50) DEFAULT 'propria',
    catalog_sync_status VARCHAR(50) DEFAULT 'NOT_SYNCED',
    n8n_order_agent_id VARCHAR(64), -- ID do agente n8n responsável pelo processamento de pedidos
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_token, platform)
);

CREATE INDEX IF NOT EXISTS idx_delivery_integrations_token ON delivery_integrations (tenant_token);
CREATE INDEX IF NOT EXISTS idx_delivery_integrations_platform ON delivery_integrations (platform);

CREATE TABLE IF NOT EXISTS delivery_platform_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(64) NOT NULL,
    tenant_token VARCHAR(128) NOT NULL,
    platform VARCHAR(50) NOT NULL,
    platform_order_id VARCHAR(100) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'RECEIVED', -- RECEIVED, CONFIRMED, PREPARING, READY_FOR_PICKUP, DISPATCHED, DELIVERED, CANCELLED
    customer_name VARCHAR(255),
    total_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    items JSONB NOT NULL DEFAULT '[]'::JSONB,
    delivery_address JSONB NOT NULL DEFAULT '{}'::JSONB,
    processed_by_n8n_agent VARCHAR(64),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (platform, platform_order_id)
);

CREATE INDEX IF NOT EXISTS idx_delivery_platform_orders_token ON delivery_platform_orders (tenant_token);
CREATE INDEX IF NOT EXISTS idx_delivery_platform_orders_status ON delivery_platform_orders (status);
