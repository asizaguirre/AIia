-- 20241031_add_public_menu.sql
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables 
                 WHERE table_name = 'public_menu') THEN
    CREATE TABLE public_menu (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_type       VARCHAR(20) NOT NULL,
      owner_id         UUID NOT NULL,
      title            VARCHAR(255) NOT NULL,
      created_at       TIMESTAMP WITH TIME ZONE DEFAULT now(),
      updated_at       TIMESTAMP WITH TIME ZONE DEFAULT now(),
      CONSTRAINT uq_public_menu_owner UNIQUE (owner_type, owner_id)
    );
    CREATE INDEX idx_public_menu_owner ON public_menu (owner_type, owner_id);
  END IF;
END $$;

