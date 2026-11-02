-- 20241031_add_menu_item.sql
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables 
                 WHERE table_name = 'menu_item') THEN
    CREATE TABLE menu_item (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      menu_id          UUID NOT NULL,
      name             VARCHAR(255) NOT NULL,
      description      TEXT,
      base_price_cents BIGINT NOT NULL,
      editable         BOOLEAN NOT NULL DEFAULT FALSE,
      image_path       VARCHAR(512),
      created_at       TIMESTAMP WITH TIME ZONE DEFAULT now(),
      updated_at       TIMESTAMP WITH TIME ZONE DEFAULT now(),
      CONSTRAINT fk_menu_item_menu
        FOREIGN KEY (menu_id) REFERENCES public_menu(id) ON DELETE CASCADE
    );
    CREATE INDEX idx_menu_item_menu ON menu_item (menu_id);
  END IF;
END $$;

