-- Preinitialized Data-Node databases are baselined at V1, so V1__init.sql is
-- skipped. Reconcile the API-owned tables expected by the persistence layer.
CREATE EXTENSION IF NOT EXISTS "citext";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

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
CREATE TRIGGER trg_pages_updated BEFORE UPDATE ON pages FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE INDEX IF NOT EXISTS idx_pages_owner ON pages (owner_email);
CREATE INDEX IF NOT EXISTS idx_pages_slug_trgm ON pages USING gin (slug gin_trgm_ops);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  email CITEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL DEFAULT (extract(epoch from now())*1000)::BIGINT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_users_updated ON users;
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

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
CREATE TRIGGER trg_access_requests_updated BEFORE UPDATE ON access_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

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
CREATE TRIGGER trg_custom_agents_updated BEFORE UPDATE ON custom_agents FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
