-- V27: Add n8n_order_agent_id to tenant_delivery_branch_merchants for webhook routing
-- When logistics_mode = "plataforma", webhooks from n8n must route to the correct branch

ALTER TABLE tenant_delivery_branch_merchants
    ADD COLUMN IF NOT EXISTS n8n_order_agent_id VARCHAR(64);

-- Index for webhook routing lookup
CREATE INDEX IF NOT EXISTS idx_branch_merchants_n8n_agent
    ON tenant_delivery_branch_merchants (n8n_order_agent_id)
    WHERE n8n_order_agent_id IS NOT NULL;