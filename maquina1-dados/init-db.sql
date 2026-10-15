-- AlEx Platform v2 — Fonte da verdade (Postgres 16)
-- Máquina 1. Idempotente para init + Flyway baseline.
-- citext é OBRIGATÓRIO aqui: slug/email são CITEXT e o Postgres 16 oficial não traz
-- a extensão instalada. Sem esta linha o script aborta no primeiro CITEXT e o banco
-- fica SEM NENHUMA tabela (a M2 então falha com: type "citext" does not exist).
CREATE EXTENSION IF NOT EXISTS "citext";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- updated_at automático
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$ LANGUAGE plpgsql;

-- Páginas públicas (espelha db/public_pages.json)
CREATE TABLE IF NOT EXISTS pages (
  id TEXT PRIMARY KEY,
  slug CITEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  owner_email CITEXT NOT NULL,
  created_at BIGINT NOT NULL DEFAULT (extract(epoch from now())*1000)::BIGINT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);
DROP TRIGGER IF EXISTS trg_pages_updated ON pages;
CREATE TRIGGER trg_pages_updated BEFORE UPDATE ON pages FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX IF NOT EXISTS idx_pages_owner ON pages (owner_email);
CREATE INDEX IF NOT EXISTS idx_pages_slug_trgm ON pages USING gin (slug gin_trgm_ops);

-- Usuários autorizados (espelha db/users.json)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  email CITEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL DEFAULT (extract(epoch from now())*1000)::BIGINT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_users_updated ON users;
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Pedidos de acesso (espelha db/access_requests.json)
CREATE TABLE IF NOT EXISTS access_requests (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  email CITEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING',
  created_at BIGINT NOT NULL DEFAULT (extract(epoch from now())*1000)::BIGINT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (email)
);
DROP TRIGGER IF EXISTS trg_access_requests_updated ON access_requests;
CREATE TRIGGER trg_access_requests_updated BEFORE UPDATE ON access_requests FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Agentes customizados (espelha db/custom_agents.json)
CREATE TABLE IF NOT EXISTS custom_agents (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  name CITEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  owner_email CITEXT NOT NULL,
  config JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at BIGINT NOT NULL DEFAULT (extract(epoch from now())*1000)::BIGINT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (name, owner_email)
);
DROP TRIGGER IF EXISTS trg_custom_agents_updated ON custom_agents;
CREATE TRIGGER trg_custom_agents_updated BEFORE UPDATE ON custom_agents FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Clientes (domínio novo do CDC/Logstash -> ES)
-- id BIGSERIAL: a entidade ClienteEntity usa Long; com ddl-auto=validate o
-- SERIAL (int4) tradicional derrubaria o boot da M2.
CREATE TABLE IF NOT EXISTS clientes (
  id BIGSERIAL PRIMARY KEY,
  nome TEXT NOT NULL,
  email CITEXT NOT NULL,
  cliente_dados JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);
DROP TRIGGER IF EXISTS trg_clientes_updated ON clientes;
CREATE TRIGGER trg_clientes_updated BEFORE UPDATE ON clientes FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX IF NOT EXISTS idx_clientes_updated ON clientes (updated_at);
CREATE INDEX IF NOT EXISTS idx_clientes_email ON clientes (email);
