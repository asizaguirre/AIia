-- 20241031_add_raw_material_product.sql
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables 
                 WHERE table_name = 'raw_material_product') THEN
    CREATE TABLE raw_material_product (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      raw_material_id  UUID NOT NULL,
      product_id       UUID NOT NULL,
      quantity         NUMERIC(12,4) NOT NULL,
      created_at       TIMESTAMP WITH TIME ZONE DEFAULT now(),
      updated_at       TIMESTAMP WITH TIME ZONE DEFAULT now(),
      CONSTRAINT fk_rmp_raw_material
        FOREIGN KEY (raw_material_id) REFERENCES raw_material(id) ON DELETE CASCADE,
      CONSTRAINT fk_rmp_product
        FOREIGN KEY (product_id) REFERENCES product(id) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX uq_rmp_raw_material_product
      ON raw_material_product (raw_material_id, product_id);
  END IF;
END $$;

