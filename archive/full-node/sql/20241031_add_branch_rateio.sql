-- 20241031_add_branch_rateio.sql
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables 
                 WHERE table_name = 'branch_rateio') THEN
    CREATE TABLE branch_rateio (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      branch_id        UUID NOT NULL,
      amount_cents     BIGINT,
      percentage       NUMERIC(5,2),
      effective_from   DATE NOT NULL,
      effective_to     DATE,
      created_at       TIMESTAMP WITH TIME ZONE DEFAULT now(),
      updated_at       TIMESTAMP WITH TIME ZONE DEFAULT now(),
      CONSTRAINT fk_rateio_branch
        FOREIGN KEY (branch_id) REFERENCES branch(id) ON DELETE CASCADE
    );
    CREATE INDEX idx_branch_rateio_branch ON branch_rateio (branch_id);
  END IF;
END $$;

