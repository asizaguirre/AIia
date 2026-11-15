-- V28: Public Menu Access Keys for HMAC Authentication
-- Enables external clients (mobile apps, kiosks, partner integrations) to access
-- public delivery menu endpoints without admin credentials.

CREATE TABLE IF NOT EXISTS tenant_public_menu_access_keys (
    key_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    public_key VARCHAR(64) NOT NULL UNIQUE, -- e.g., "pmk_abc123def456"
    name VARCHAR(120) NOT NULL, -- Human-readable: "Mobile App", "Kiosk Terminal 1"
    hmac_secret VARCHAR(256) NOT NULL, -- Base64-encoded HMAC-SHA256 secret
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ, -- Null = never expires
    active BOOLEAN NOT NULL DEFAULT TRUE,
    rate_limit_per_minute INTEGER NOT NULL DEFAULT 100,
    description VARCHAR(500)
);

-- Index for fast lookup by public key
CREATE INDEX IF NOT EXISTS idx_public_menu_keys_public_key
    ON tenant_public_menu_access_keys (public_key);

-- Index for tenant key listing
CREATE INDEX IF NOT EXISTS idx_public_menu_keys_tenant
    ON tenant_public_menu_access_keys (tenant_id, active);

-- Nonce tracking table for replay prevention (10-minute window)
CREATE TABLE IF NOT EXISTS tenant_public_menu_nonces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    nonce VARCHAR(128) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_id, nonce)
);

-- Index for nonce cleanup
CREATE INDEX IF NOT EXISTS idx_public_menu_nonces_expiry
    ON tenant_public_menu_nonces (expires_at);