-- V22: Matriz Approval Hierarchy and Enhanced RBAC
-- Adds SUPER_ADMIN, MATRIX, STORE, BRANCH roles with strict permissions
-- Matriz approval by SUPER_ADMIN only, PIN brute-force protection, audit logging

-- 1. Enum para roles do sistema
CREATE TYPE system_role AS ENUM ('SUPER_ADMIN', 'MATRIX', 'STORE', 'BRANCH');

-- 2. Tabela de aprovação de Matriz (apenas SUPER_ADMIN pode aprovar)
CREATE TABLE IF NOT EXISTS matriz_approvals (
    approval_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id VARCHAR(36) NOT NULL
        REFERENCES tenant_stores(store_id) ON DELETE CASCADE,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING', -- PENDING, APPROVED, REJECTED
    requested_by CITEXT NOT NULL, -- email de quem solicitou (dono da Matriz)
    requested_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_by CITEXT, -- email do SUPER_ADMIN que revisou
    reviewed_at TIMESTAMPTZ,
    reject_reason VARCHAR(500),
    tier VARCHAR(30) DEFAULT 'standard',
    max_branches INTEGER DEFAULT 5,
    metadata JSONB DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_matriz_approval_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED'))
);

CREATE INDEX IF NOT EXISTS idx_matriz_approvals_store ON matriz_approvals (store_id);
CREATE INDEX IF NOT EXISTS idx_matriz_approvals_status ON matriz_approvals (status);
CREATE INDEX IF NOT EXISTS idx_matriz_approvals_requested_by ON matriz_approvals (requested_by);

CREATE OR REPLACE FUNCTION set_matriz_approval_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_matriz_approval_updated ON matriz_approvals;
CREATE TRIGGER trg_matriz_approval_updated
    BEFORE UPDATE ON matriz_approvals
    FOR EACH ROW EXECUTE FUNCTION set_matriz_approval_updated_at();

-- 3. Extender tenant_stores com role MATRIX e referência à aprovação
ALTER TABLE tenant_stores
    ADD COLUMN IF NOT EXISTS system_role VARCHAR(30) DEFAULT 'STORE',
    ADD COLUMN IF NOT EXISTS matriz_approval_id UUID REFERENCES matriz_approvals(approval_id),
    ADD COLUMN IF NOT EXISTS super_admin_approved_by CITEXT,
    ADD COLUMN IF NOT EXISTS super_admin_approved_at TIMESTAMPTZ;

COMMENT ON COLUMN tenant_stores.system_role IS 'Role no sistema: SUPER_ADMIN, MATRIX, STORE, BRANCH';
COMMENT ON COLUMN tenant_stores.matriz_approval_id IS 'Referência à aprovação da Matriz pelo SUPER_ADMIN';

-- 4. Extender branch_activation_pins com proteção contra brute-force e rate-limit
ALTER TABLE branch_activation_pins
    ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_attempt_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS rate_limit_window_start TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS rate_limit_attempts INTEGER NOT NULL DEFAULT 0;

COMMENT ON COLUMN branch_activation_pins.attempt_count IS 'Tentativas de uso do PIN (brute-force protection)';
COMMENT ON COLUMN branch_activation_pins.max_attempts IS 'Máximo de tentativas antes de bloquear (padrão 5)';
COMMENT ON COLUMN branch_activation_pins.locked_until IS 'Timestamp até quando o PIN fica bloqueado após max_attempts';
COMMENT ON COLUMN branch_activation_pins.last_attempt_at IS 'Timestamp da última tentativa';
COMMENT ON COLUMN branch_activation_pins.rate_limit_window_start IS 'Início da janela de rate-limit (ex: 10 tentativas/hora)';
COMMENT ON COLUMN branch_activation_pins.rate_limit_attempts IS 'Tentativas na janela atual de rate-limit';

-- 5. Tabela de tentativas de PIN para auditoria e rate-limit avançado
CREATE TABLE IF NOT EXISTS pin_attempts (
    attempt_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    activation_id VARCHAR(36) NOT NULL
        REFERENCES branch_activation_pins(activation_id) ON DELETE CASCADE,
    pin_provided VARCHAR(8) NOT NULL,
    success BOOLEAN NOT NULL,
    ip_address INET,
    user_agent TEXT,
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pin_attempts_activation ON pin_attempts (activation_id);
CREATE INDEX IF NOT EXISTS idx_pin_attempts_attempted_at ON pin_attempts (attempted_at);
CREATE INDEX IF NOT EXISTS idx_pin_attempts_ip ON pin_attempts (ip_address);

-- 6. Auditoria de ações críticas (Matriz approval, PIN generation, role changes)
CREATE TABLE IF NOT EXISTS security_audit_log (
    audit_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    action VARCHAR(100) NOT NULL, -- MATRIZ_APPROVAL_REQUESTED, MATRIZ_APPROVED, MATRIZ_REJECTED, PIN_GENERATED, PIN_USED, PIN_FAILED, ROLE_CHANGED, BRUTE_FORCE_DETECTED
    actor_email CITEXT NOT NULL, -- quem realizou a ação
    actor_role VARCHAR(30) NOT NULL, -- role do ator no momento
    target_type VARCHAR(50) NOT NULL, -- STORE, BRANCH, PIN, USER
    target_id VARCHAR(100) NOT NULL, -- ID do alvo
    tenant_id VARCHAR(32)
        REFERENCES business_tenants(tenant_id) ON DELETE SET NULL,
    store_id VARCHAR(36)
        REFERENCES tenant_stores(store_id) ON DELETE SET NULL,
    branch_id UUID
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE SET NULL,
    details JSONB DEFAULT '{}'::JSONB,
    ip_address INET,
    user_agent TEXT,
    success BOOLEAN NOT NULL,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_security_audit_actor ON security_audit_log (actor_email);
CREATE INDEX IF NOT EXISTS idx_security_audit_action ON security_audit_log (action);
CREATE INDEX IF NOT EXISTS idx_security_audit_target ON security_audit_log (target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_security_audit_tenant ON security_audit_log (tenant_id);
CREATE INDEX IF NOT EXISTS idx_security_audit_created ON security_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_audit_success ON security_audit_log (success);

-- 7. Extender branch_users com role BRANCH
ALTER TABLE branch_users
    ADD COLUMN IF NOT EXISTS system_role VARCHAR(30) DEFAULT 'BRANCH';

-- 8. View para Matrizes pendentes de aprovação
CREATE OR REPLACE VIEW v_pending_matriz_approvals AS
SELECT
    ma.approval_id,
    ma.store_id,
    ts.name AS store_name,
    ts.slug AS store_slug,
    ts.trade_name,
    ts.cnpj,
    ts.owner_email,
    ts.owner_name,
    ts.segment,
    ma.tier,
    ma.max_branches,
    ma.requested_by,
    ma.requested_at,
    ma.metadata
FROM matriz_approvals ma
JOIN tenant_stores ts ON ts.store_id = ma.store_id
WHERE ma.status = 'PENDING'
ORDER BY ma.requested_at ASC;

-- 9. View para estatísticas de segurança
CREATE OR REPLACE VIEW v_security_audit_summary AS
SELECT
    action,
    COUNT(*) AS total_count,
    COUNT(*) FILTER (WHERE success = TRUE) AS success_count,
    COUNT(*) FILTER (WHERE success = FALSE) AS failure_count,
    DATE_TRUNC('day', created_at) AS day
FROM security_audit_log
WHERE created_at > NOW() - INTERVAL '30 days'
GROUP BY action, DATE_TRUNC('day', created_at)
ORDER BY day DESC, action;

-- 10. View para detectar tentativas suspeitas de PIN
CREATE OR REPLACE VIEW v_suspicious_pin_activity AS
SELECT
    pa.activation_id,
    bap.store_id,
    bap.branch_email,
    COUNT(*) AS failed_attempts,
    COUNT(DISTINCT pa.ip_address) AS unique_ips,
    MAX(pa.attempted_at) AS last_attempt,
    MIN(pa.attempted_at) AS first_attempt
FROM pin_attempts pa
JOIN branch_activation_pins bap ON bap.activation_id = pa.activation_id
WHERE pa.success = FALSE
  AND pa.attempted_at > NOW() - INTERVAL '24 hours'
GROUP BY pa.activation_id, bap.store_id, bap.branch_email
HAVING COUNT(*) >= 3
ORDER BY failed_attempts DESC;