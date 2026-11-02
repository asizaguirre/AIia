-- V19: Tabela de Eventos de Webhook com Idempotency
-- Armazena webhooks recebidos para processamento idempotente

CREATE TABLE IF NOT EXISTS tenant_delivery_webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    idempotency_key VARCHAR(255) NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    payload JSONB NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_at TIMESTAMPTZ,
    success BOOLEAN,
    error_message TEXT,
    UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_tenant
    ON tenant_delivery_webhook_events (tenant_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_received
    ON tenant_delivery_webhook_events (received_at);
CREATE INDEX IF NOT EXISTS idx_webhook_events_processed
    ON tenant_delivery_webhook_events (processed_at) WHERE processed_at IS NOT NULL;

-- Trigger para limpeza automática de eventos antigos (opcional, via job)
-- Eventos mais velhos que 30 dias podem ser arquivados/deletados por job agendado