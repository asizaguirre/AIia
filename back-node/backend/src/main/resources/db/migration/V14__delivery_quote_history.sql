ALTER TABLE tenant_delivery_orders
    ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC(10, 2)
        CHECK (delivery_fee IS NULL OR delivery_fee >= 0),
    ADD COLUMN IF NOT EXISTS total_amount NUMERIC(10, 2),
    ADD COLUMN IF NOT EXISTS customer_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS logistics_mode VARCHAR(20),
    ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS estimated_delivery_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS prep_time_minutes INTEGER
        CHECK (prep_time_minutes IS NULL OR prep_time_minutes >= 0),
    ADD COLUMN IF NOT EXISTS courier_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE tenant_delivery_integrations
    ADD COLUMN IF NOT EXISTS health_status VARCHAR(30) NOT NULL DEFAULT 'PENDING_APPROVAL',
    ADD COLUMN IF NOT EXISTS last_health_check_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS tenant_delivery_quote_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    platform VARCHAR(50) NOT NULL,
    platform_order_id VARCHAR(100),
    delivery_fee NUMERIC(10, 2) NOT NULL CHECK (delivery_fee >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'BRL',
    estimated_minutes INTEGER CHECK (estimated_minutes IS NULL OR estimated_minutes > 0),
    source VARCHAR(30) NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_delivery_quote_history_tenant_platform_date
    ON tenant_delivery_quote_history (tenant_id, platform, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_delivery_quote_history_order
    ON tenant_delivery_quote_history (tenant_id, platform, platform_order_id, recorded_at DESC);
