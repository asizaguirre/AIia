-- V30: Add health_status column to tenant_delivery_integrations
-- This column is used by the controller to check if platform integration is healthy

-- Add health_status column to tenant_delivery_integrations (V7 table)
ALTER TABLE tenant_delivery_integrations
    ADD COLUMN IF NOT EXISTS health_status VARCHAR(50) DEFAULT 'HEALTHY'
        CHECK (health_status IN ('HEALTHY', 'DEGRADED', 'OFFLINE', 'AUTH_ERROR', 'PENDING_APPROVAL'));

-- Add index for health_status queries
CREATE INDEX IF NOT EXISTS idx_tenant_delivery_integrations_health
    ON tenant_delivery_integrations (tenant_id, platform, health_status);

-- Add health_status column to tenant_platform_delivery_integrations (V18 table) for consistency
ALTER TABLE tenant_platform_delivery_integrations
    ADD COLUMN IF NOT EXISTS health_status VARCHAR(50) DEFAULT 'HEALTHY'
        CHECK (health_status IN ('HEALTHY', 'DEGRADED', 'OFFLINE', 'AUTH_ERROR', 'PENDING_APPROVAL'));

-- Add index for health_status queries
CREATE INDEX IF NOT EXISTS idx_platform_integrations_health
    ON tenant_platform_delivery_integrations (tenant_id, platform, health_status);

-- Trigger for updated_at on tenant_delivery_integrations
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.triggers
        WHERE trigger_name = 'trg_delivery_integrations_updated'
        AND event_object_table = 'tenant_delivery_integrations'
    ) THEN
        CREATE TRIGGER trg_delivery_integrations_updated
            BEFORE UPDATE ON tenant_delivery_integrations
            FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    END IF;
END $$;