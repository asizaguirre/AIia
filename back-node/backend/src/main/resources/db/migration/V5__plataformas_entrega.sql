CREATE TABLE IF NOT EXISTS plataforma_entrega (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurante_id UUID NOT NULL,
    owner_email CITEXT NOT NULL,
    nome VARCHAR(100) NOT NULL,
    tipo VARCHAR(50) NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    comissao_percentual NUMERIC(5,2) CHECK (comissao_percentual >= 0 AND comissao_percentual <= 100),
    taxa_fixa NUMERIC(10,2) DEFAULT 0 CHECK (taxa_fixa >= 0),
    observacoes TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (restaurante_id, tipo)
);

CREATE INDEX IF NOT EXISTS idx_plataforma_entrega_restaurante
    ON plataforma_entrega (restaurante_id);

CREATE INDEX IF NOT EXISTS idx_plataforma_entrega_owner
    ON plataforma_entrega (owner_email);

CREATE INDEX IF NOT EXISTS idx_plataforma_entrega_tipo
    ON plataforma_entrega (tipo);

CREATE OR REPLACE FUNCTION set_plataforma_entrega_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_plataforma_entrega_updated ON plataforma_entrega;
CREATE TRIGGER trg_plataforma_entrega_updated
    BEFORE UPDATE ON plataforma_entrega
    FOR EACH ROW EXECUTE FUNCTION set_plataforma_entrega_updated_at();
