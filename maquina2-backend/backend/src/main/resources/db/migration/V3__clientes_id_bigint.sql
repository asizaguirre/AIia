-- V3: clientes.id era SERIAL (int4) mas a entidade usa Long (int8).
-- Com hibernate.hbm2ddl.auto=validate isso derruba o boot da M2
-- ("wrong column type encountered in column [id] in table [clientes]").
-- Alargamos a coluna e a sequência para bigint. Idempotente.
ALTER SEQUENCE IF EXISTS clientes_id_seq AS bigint;
ALTER TABLE IF EXISTS clientes ALTER COLUMN id TYPE BIGINT;
ALTER TABLE IF EXISTS clientes ALTER COLUMN id SET DEFAULT nextval('clientes_id_seq'::regclass);
