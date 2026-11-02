CREATE TABLE IF NOT EXISTS tenant_public_assistant_behavior (
    tenant_id VARCHAR(32) PRIMARY KEY
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    draft_config JSONB NOT NULL DEFAULT
        '{"agent_id":"","personality":"","policies":"","knowledge_base":""}'::JSONB,
    published_config JSONB,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    published_at TIMESTAMPTZ
);
