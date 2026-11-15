-- V26: Order Outbox Table for Async Partner Delivery Integration
-- Implements the Outbox Pattern for reliable message delivery to partner platforms

CREATE TABLE IF NOT EXISTS tenant_delivery_order_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    branch_id UUID
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE SET NULL,
    platform VARCHAR(50) NOT NULL, -- IFOOD, UBER_EATS, NOVENTA_NOVE_FOOD, RAPPI, KEETA
    platform_order_id VARCHAR(100), -- Order ID returned by partner platform
    event_type VARCHAR(50) NOT NULL DEFAULT 'ORDER_CREATE', -- ORDER_CREATE, ORDER_UPDATE, ORDER_CANCEL
    payload JSONB NOT NULL, -- Full order payload for partner API
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING', -- PENDING, PROCESSING, SENT, FAILED, EXHAUSTED, CANCELLED
    retry_count INTEGER NOT NULL DEFAULT 0,
    max_retries INTEGER NOT NULL DEFAULT 7,
    next_retry_at TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sent_at TIMESTAMPTZ
);

-- Index for pending events processing (used by scheduled job)
CREATE INDEX IF NOT EXISTS idx_order_outbox_pending
    ON tenant_delivery_order_outbox (tenant_id, status, next_retry_at)
    WHERE status IN ('PENDING', 'FAILED');

-- Index for failed events retry processing
CREATE INDEX IF NOT EXISTS idx_order_outbox_failed_retry
    ON tenant_delivery_order_outbox (status, next_retry_at)
    WHERE status = 'FAILED';

-- Trigger to update updated_at
CREATE OR REPLACE FUNCTION set_order_outbox_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_order_outbox_updated ON tenant_delivery_order_outbox;
CREATE TRIGGER trg_order_outbox_updated
    BEFORE UPDATE ON tenant_delivery_order_outbox
    FOR EACH ROW EXECUTE FUNCTION set_order_outbox_updated_at();