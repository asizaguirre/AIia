CREATE TABLE IF NOT EXISTS configuracao_entrega_loja (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurante_id UUID NOT NULL UNIQUE,
    owner_email CITEXT NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    raio_maximo_km NUMERIC(5,2) NOT NULL CHECK (raio_maximo_km > 0),
    taxa_base NUMERIC(10,2) NOT NULL CHECK (taxa_base >= 0),
    valor_pedido_minimo_frete_gratis NUMERIC(10,2)
        CHECK (valor_pedido_minimo_frete_gratis IS NULL OR valor_pedido_minimo_frete_gratis >= 0),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_configuracao_entrega_owner
    ON configuracao_entrega_loja (owner_email);

CREATE TABLE IF NOT EXISTS pedido (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_externo VARCHAR(255),
    restaurante_id UUID NOT NULL,
    owner_email CITEXT NOT NULL,
    cliente_id UUID,
    plataforma VARCHAR(50) NOT NULL,
    status VARCHAR(50) NOT NULL,
    valor_total NUMERIC(10,2) NOT NULL CHECK (valor_total >= 0),
    taxa_entrega NUMERIC(10,2) NOT NULL CHECK (taxa_entrega >= 0),
    distancia_km NUMERIC(7,2) NOT NULL CHECK (distancia_km >= 0),
    endereco_entrega TEXT NOT NULL,
    idempotencia_key VARCHAR(255) NOT NULL UNIQUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pedido_restaurante ON pedido (restaurante_id);
CREATE INDEX IF NOT EXISTS idx_pedido_owner ON pedido (owner_email);
CREATE INDEX IF NOT EXISTS idx_pedido_plataforma ON pedido (plataforma);
CREATE INDEX IF NOT EXISTS idx_pedido_status ON pedido (status);
CREATE INDEX IF NOT EXISTS idx_pedido_criado_em ON pedido (criado_em);

CREATE TABLE IF NOT EXISTS item_pedido (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pedido_id UUID NOT NULL REFERENCES pedido(id) ON DELETE CASCADE,
    nome VARCHAR(255) NOT NULL,
    quantidade INTEGER NOT NULL CHECK (quantidade > 0),
    preco_unitario NUMERIC(10,2) NOT NULL CHECK (preco_unitario >= 0),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_item_pedido_pedido ON item_pedido (pedido_id);

CREATE OR REPLACE FUNCTION set_delivery_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_configuracao_entrega_updated ON configuracao_entrega_loja;
CREATE TRIGGER trg_configuracao_entrega_updated
    BEFORE UPDATE ON configuracao_entrega_loja
    FOR EACH ROW EXECUTE FUNCTION set_delivery_updated_at();

DROP TRIGGER IF EXISTS trg_pedido_updated ON pedido;
CREATE TRIGGER trg_pedido_updated
    BEFORE UPDATE ON pedido
    FOR EACH ROW EXECUTE FUNCTION set_delivery_updated_at();
