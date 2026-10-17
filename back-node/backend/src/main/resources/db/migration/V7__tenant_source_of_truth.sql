CREATE TABLE IF NOT EXISTS business_registrations (
    request_id VARCHAR(32) PRIMARY KEY,
    business_name VARCHAR(255) NOT NULL,
    owner_email CITEXT NOT NULL,
    owner_name VARCHAR(255) NOT NULL,
    segment VARCHAR(80) NOT NULL,
    tier_requested VARCHAR(40) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING_APPROVAL'
        CHECK (status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED')),
    pin_salt BYTEA NOT NULL,
    pin_hash BYTEA NOT NULL,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    approved_at TIMESTAMPTZ,
    approved_by CITEXT,
    rejected_at TIMESTAMPTZ,
    rejected_by CITEXT,
    reject_reason TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_business_registration_pending_name
    ON business_registrations (lower(business_name))
    WHERE status = 'PENDING_APPROVAL';

CREATE INDEX IF NOT EXISTS idx_business_registration_owner
    ON business_registrations (owner_email, submitted_at DESC);

CREATE TABLE IF NOT EXISTS business_tenants (
    tenant_id VARCHAR(32) PRIMARY KEY,
    request_id VARCHAR(32) NOT NULL UNIQUE
        REFERENCES business_registrations(request_id),
    token_hash CHAR(64) NOT NULL UNIQUE,
    credentials_ciphertext TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'REVOKED', 'EXPIRED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS tenant_request_nonces (
    tenant_id VARCHAR(32) NOT NULL REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    nonce VARCHAR(128) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (tenant_id, nonce)
);
CREATE INDEX IF NOT EXISTS idx_tenant_request_nonces_expiry
    ON tenant_request_nonces (expires_at);

CREATE TABLE IF NOT EXISTS tenant_backconf_attempts (
    owner_email CITEXT PRIMARY KEY,
    failures INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tenant_delivery_onboarding (
    tenant_id VARCHAR(32) PRIMARY KEY
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    details JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tenant_delivery_integrations (
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    platform VARCHAR(50) NOT NULL,
    merchant_id VARCHAR(100) NOT NULL DEFAULT '',
    status VARCHAR(50) NOT NULL DEFAULT 'PENDING_PARTNER_REGISTRATION',
    logistics_mode VARCHAR(50) NOT NULL DEFAULT 'propria',
    encrypted_credentials TEXT NOT NULL,
    n8n_order_agent_id VARCHAR(64),
    catalog_sync_status VARCHAR(32) NOT NULL DEFAULT 'NOT_SYNCED',
    last_catalog_sync_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, platform)
);

CREATE TABLE IF NOT EXISTS tenant_n8n_agents (
    agent_id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    agent_name VARCHAR(120) NOT NULL,
    role TEXT NOT NULL,
    webhook_url TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_id, agent_name)
);

CREATE TABLE IF NOT EXISTS tenant_delivery_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    platform VARCHAR(50) NOT NULL,
    platform_order_id VARCHAR(100) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'RECEIVED',
    details JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_id, platform, platform_order_id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_delivery_orders_scope
    ON tenant_delivery_orders (tenant_id, created_at DESC);
