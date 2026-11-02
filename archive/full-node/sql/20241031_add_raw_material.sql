-- 20241031_add_raw_material.sql
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables 
                 WHERE table_name = 'raw_material') THEN
    CREATE TABLE raw_material (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id        UUID NOT NULL,
      name             VARCHAR(255) NOT NULL,
      unit_cost        NUMERIC(12,4) NOT NULL,
      unit_measure     VARCHAR(50) NOT NULL,
      created_at       TIMESTAMP WITH TIME ZONE DEFAULT now(),
      updated_at       TIMESTAMP WITH TIME ZONE DEFAULT now(),
      CONSTRAINT fk_raw_material_tenant
        FOREIGN KEY (tenant_id) REFERENCES tenant(id) ON DELETE CASCADE
    );
    CREATE INDEX idx_raw_material_tenant ON raw_material (tenant_id);
  END IF;
END $$;

