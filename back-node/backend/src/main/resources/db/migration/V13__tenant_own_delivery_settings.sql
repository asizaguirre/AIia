CREATE TABLE tenant_own_delivery_settings (
    tenant_id VARCHAR(32) PRIMARY KEY
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    active BOOLEAN NOT NULL DEFAULT FALSE,
    max_distance_km NUMERIC(6, 2) NOT NULL DEFAULT 5.00
        CHECK (max_distance_km > 0 AND max_distance_km <= 200),
    base_fee NUMERIC(8, 2) NOT NULL DEFAULT 0.00
        CHECK (base_fee >= 0),
    fee_per_km NUMERIC(8, 2) NOT NULL DEFAULT 0.00
        CHECK (fee_per_km >= 0),
    free_delivery_min_total NUMERIC(10, 2)
        CHECK (free_delivery_min_total IS NULL OR free_delivery_min_total >= 0),
    min_delivery_time_min INTEGER NOT NULL DEFAULT 30
        CHECK (min_delivery_time_min > 0 AND min_delivery_time_min <= 720),
    max_delivery_time_min INTEGER NOT NULL DEFAULT 60
        CHECK (max_delivery_time_min >= min_delivery_time_min AND max_delivery_time_min <= 720),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
