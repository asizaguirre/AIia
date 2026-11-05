-- V25: Cadastro do Segmento do Negócio e Aprendizado para Agentes IA (Matriz & Filiais)
ALTER TABLE tenant_delivery_branches
    ADD COLUMN IF NOT EXISTS business_segment VARCHAR(60),
    ADD COLUMN IF NOT EXISTS business_segment_other VARCHAR(120),
    ADD COLUMN IF NOT EXISTS specialties VARCHAR(500),
    ADD COLUMN IF NOT EXISTS key_ingredients VARCHAR(500),
    ADD COLUMN IF NOT EXISTS target_audience VARCHAR(500),
    ADD COLUMN IF NOT EXISTS target_ticket VARCHAR(60),
    ADD COLUMN IF NOT EXISTS target_margin VARCHAR(60),
    ADD COLUMN IF NOT EXISTS business_tone VARCHAR(120),
    ADD COLUMN IF NOT EXISTS market_focus VARCHAR(500),
    ADD COLUMN IF NOT EXISTS inherit_matriz_segment BOOLEAN NOT NULL DEFAULT TRUE;
