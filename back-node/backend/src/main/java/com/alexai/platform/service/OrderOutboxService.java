package com.alexai.platform.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;

/**
 * Order Outbox Service for async partner delivery integration.
 *
 * Implements the Outbox Pattern:
 * 1. Order received -> save to DB + create outbox event (same transaction)
 * 2. Background processor picks up pending events
 * 3. For each event: call partner API (n8n webhook) with exponential backoff + circuit breaker
 * 4. On success: mark event processed, update order status to SENT_TO_PARTNER
 * 5. On failure: increment retry count, schedule retry, move to EXHAUSTED after max retries
 *
 * Tables used:
 * - tenant_delivery_order_outbox: stores pending partner API calls
 * - tenant_delivery_orders: order status updates
 *
 * Retry schedule (exponential backoff):
 * 1st retry: 1 minute
 * 2nd retry: 2 minutes
 * 3rd retry: 4 minutes
 * 4th retry: 8 minutes
 * 5th retry: 16 minutes
 * 6th retry: 32 minutes
 * 7th retry: 60 minutes (capped)
 * Max retries: 7
 */
@Service
public class OrderOutboxService {

    private static final Logger log = LoggerFactory.getLogger(OrderOutboxService.class);

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;
    private final DeliveryPlatformAdapterRegistry adapterRegistry;
    private final ResilientWebhookProcessor webhookProcessor;
    private final Executor outboxExecutor;

    // n8n webhook base URL
    private final String n8nWebhookBaseUrl;

    // Retry configuration: 1min, 2min, 4min, 8min, 16min, 32min, 60min (max)
    private static final int MAX_RETRIES = 7;
    private static final long[] RETRY_BACKOFF_MINUTES = {1, 2, 4, 8, 16, 32, 60};

    public OrderOutboxService(
            JdbcTemplate jdbc,
            ObjectMapper objectMapper,
            DeliveryPlatformAdapterRegistry adapterRegistry,
            ResilientWebhookProcessor webhookProcessor,
            @Qualifier("outboxExecutor") ThreadPoolTaskExecutor outboxExecutor,
            @Value("${alex.n8n-webhook-base-url:http://localhost:5678/webhook}") String n8nWebhookBaseUrl) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.adapterRegistry = adapterRegistry;
        this.webhookProcessor = webhookProcessor;
        this.outboxExecutor = outboxExecutor;
        this.n8nWebhookBaseUrl = n8nWebhookBaseUrl;
    }

    /**
     * Enqueue an order for partner delivery processing.
     * Called from PublicDeliveryMenuController.submitOrder() when logistics_mode = "plataforma".
     *
     * @param tenantId Tenant identifier
     * @param branchId Branch UUID (can be null for main menu orders)
     * @param platform Target platform (IFOOD, UBER_EATS, 99FOOD, RAPPI, KEETA)
     * @param orderId Order UUID
     * @param payload Order payload for partner API
     * @return CompletableFuture with the outbox event ID
     */
    @Transactional
    public CompletableFuture<UUID> enqueueOrder(
            String tenantId,
            UUID branchId,
            String platform,
            String orderId,
            Map<String, Object> payload) {

        return CompletableFuture.supplyAsync(() -> {
            try {
                String payloadJson = objectMapper.writeValueAsString(payload);

                // Insert outbox event
                UUID eventId = UUID.randomUUID();
                String sql = """
                    INSERT INTO tenant_delivery_order_outbox
                    (id, tenant_id, branch_id, platform, platform_order_id, event_type, payload, status, retry_count, max_retries, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, 'ORDER_CREATE', ?::jsonb, 'PENDING', 0, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                    """;

                jdbc.update(sql, eventId, tenantId, branchId, platform, orderId, payloadJson, MAX_RETRIES);

                log.info("Enqueued order for partner delivery: eventId={} orderId={} platform={} tenantId={}",
                        eventId, orderId, platform, tenantId);

                return eventId;
            } catch (Exception e) {
                log.error("Failed to enqueue order for partner delivery: orderId={} platform={} tenantId={}", orderId, platform, tenantId, e);
                throw new RuntimeException("Failed to enqueue order for partner delivery", e);
            }
        }, outboxExecutor);
    }

    /**
     * Process pending outbox events.
     * Called by scheduled job (every 30 seconds).
     * Uses FOR UPDATE SKIP LOCKED to avoid duplicate processing.
     */
    @Transactional
    public void processPendingEvents() {
        log.debug("Processing pending outbox events");

        // Fetch and lock pending events (batch of 50)
        List<OutboxEvent> events = jdbc.query("""
                SELECT id, tenant_id, branch_id, platform, platform_order_id, event_type,
                       payload, status, retry_count, max_retries, next_retry_at, last_error,
                       created_at, updated_at, sent_at
                FROM tenant_delivery_order_outbox
                WHERE status IN ('PENDING', 'FAILED')
                  AND retry_count < max_retries
                  AND (next_retry_at IS NULL OR next_retry_at <= CURRENT_TIMESTAMP)
                ORDER BY created_at ASC
                LIMIT 50
                FOR UPDATE SKIP LOCKED
                """, this::mapRowToOutboxEvent);

        if (events.isEmpty()) {
            log.debug("No pending outbox events to process");
            return;
        }

        log.info("Processing {} pending outbox events", events.size());

        for (OutboxEvent event : events) {
            processEvent(event);
        }
    }

    /**
     * Process failed events that are ready for retry.
     * Called by scheduled job (every 60 seconds).
     */
    @Transactional
    public void retryFailedEntries() {
        log.debug("Retrying failed outbox entries");

        List<OutboxEvent> events = jdbc.query("""
                SELECT id, tenant_id, branch_id, platform, platform_order_id, event_type,
                       payload, status, retry_count, max_retries, next_retry_at, last_error,
                       created_at, updated_at, sent_at
                FROM tenant_delivery_order_outbox
                WHERE status = 'FAILED'
                  AND retry_count < max_retries
                  AND next_retry_at <= CURRENT_TIMESTAMP
                ORDER BY next_retry_at ASC
                LIMIT 50
                FOR UPDATE SKIP LOCKED
                """, this::mapRowToOutboxEvent);

        if (events.isEmpty()) {
            log.debug("No failed outbox events ready for retry");
            return;
        }

        log.info("Retrying {} failed outbox events", events.size());

        for (OutboxEvent event : events) {
            processEvent(event);
        }
    }

    private OutboxEvent mapRowToOutboxEvent(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
        return new OutboxEvent(
                rs.getObject("id", UUID.class),
                rs.getString("tenant_id"),
                rs.getObject("branch_id", UUID.class),
                rs.getString("platform"),
                rs.getString("platform_order_id"),
                rs.getString("event_type"),
                rs.getString("payload"),
                rs.getString("status"),
                rs.getInt("retry_count"),
                rs.getInt("max_retries"),
                rs.getObject("next_retry_at", Instant.class),
                rs.getString("last_error"),
                rs.getObject("created_at", Instant.class),
                rs.getObject("updated_at", Instant.class),
                rs.getObject("sent_at", Instant.class)
        );
    }

    private void processEvent(OutboxEvent event) {
        log.info("Processing outbox event: eventId={} orderId={} platform={} retry={}/{}",
                event.id(), event.platformOrderId(), event.platform(), event.retryCount(), event.maxRetries());

        try {
            // Get platform adapter
            Optional<DeliveryPlatformAdapter> adapterOpt = adapterRegistry.find(event.platform());
            if (adapterOpt.isEmpty()) {
                throw new IllegalStateException("No adapter for platform: " + event.platform());
            }
            DeliveryPlatformAdapter adapter = adapterOpt.get();

            // Check circuit breaker via webhook processor
            CircuitBreaker.State cbState = webhookProcessor.getCircuitBreakerState(event.platform());
            if (cbState == CircuitBreaker.State.OPEN) {
                log.warn("Circuit breaker OPEN for platform={}, scheduling retry for eventId={}",
                        event.platform(), event.id());
                scheduleRetry(event, "Circuit breaker OPEN");
                return;
            }

            // Call partner API via n8n webhook
            Map<String, Object> result = sendToPartnerPlatform(adapter, event);

            // On success: mark event as SENT, update order status
            markEventSent(event, result);
            updateOrderStatus(event.platformOrderId(), "SENT_TO_PARTNER", result);

        } catch (Exception e) {
            log.error("Failed to process outbox event: eventId={} error={}", event.id(), e.getMessage());
            handleFailure(event, e);
        }
    }

    /**
     * Send order to partner platform via n8n webhook.
     * Uses the n8n_order_agent_id for branch-specific routing.
     */
    private Map<String, Object> sendToPartnerPlatform(DeliveryPlatformAdapter adapter, OutboxEvent event) {
        // Get n8n agent ID for this branch/platform combination
        String n8nAgentId = getN8nAgentId(event.tenantId(), event.branchId(), event.platform());

        if (n8nAgentId == null || n8nAgentId.isBlank()) {
            throw new IllegalStateException(
                    "No n8n_order_agent_id configured for tenant=" + event.tenantId() +
                    " branch=" + event.branchId() + " platform=" + event.platform());
        }

        // Build webhook URL: {base_url}/{n8n_agent_id}/{platform}/order
        String webhookUrl = n8nWebhookBaseUrl + "/" + n8nAgentId + "/" + event.platform().toLowerCase() + "/order";

        log.info("Sending order to n8n webhook: url={} eventId={}", webhookUrl, event.id());

        // Parse payload
        Map<String, Object> payload;
        try {
            payload = objectMapper.readValue(event.payload(), Map.class);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to parse outbox payload", e);
        }

        // Add metadata for n8n routing
        payload.put("n8n_agent_id", n8nAgentId);
        payload.put("outbox_event_id", event.id().toString());
        payload.put("tenant_id", event.tenantId());
        payload.put("branch_id", event.branchId() != null ? event.branchId().toString() : null);
        payload.put("platform", event.platform());
        payload.put("platform_order_id", event.platformOrderId());

        // TODO: Make actual HTTP call to n8n webhook
        // For now, simulate the call and return mock response
        // In production, use WebClient or RestTemplate with proper timeout and error handling
        return callN8nWebhook(webhookUrl, payload);
    }

    /**
     * Get n8n_order_agent_id for branch/platform routing.
     * First checks branch_merchants table, then falls back to tenant integration.
     */
    private String getN8nAgentId(String tenantId, UUID branchId, String platform) {
        // Try branch-specific n8n agent first
        if (branchId != null) {
            String branchAgentId = jdbc.queryForObject("""
                    SELECT n8n_order_agent_id FROM tenant_delivery_branch_merchants
                    WHERE tenant_id = ? AND branch_id = ? AND platform = ? AND is_active = TRUE
                    """, String.class, tenantId, branchId, platform);

            if (branchAgentId != null && !branchAgentId.isBlank()) {
                return branchAgentId;
            }
        }

        // Fallback to tenant-level integration
        return jdbc.queryForObject("""
                SELECT n8n_order_agent_id FROM tenant_delivery_integrations
                WHERE tenant_id = ? AND platform = ?
                """, String.class, tenantId, platform);
    }

    /**
     * Make HTTP call to n8n webhook.
     * In production, use WebClient with proper error handling, timeouts, and retries.
     */
    private Map<String, Object> callN8nWebhook(String webhookUrl, Map<String, Object> payload) {
        // TODO: Implement actual HTTP call using WebClient
        // Example:
        // return webClient.post()
        //     .uri(webhookUrl)
        //     .contentType(MediaType.APPLICATION_JSON)
        //     .bodyValue(payload)
        //     .retrieve()
        //     .bodyToMono(Map.class)
        //     .block(Duration.ofSeconds(30));

        // For now, simulate successful response
        log.info("MOCK: Would call n8n webhook at {} with payload: {}", webhookUrl, payload);

        return Map.of(
                "partner_order_id", "partner-" + UUID.randomUUID(),
                "status", "CONFIRMED",
                "estimated_ready_time", Instant.now().plusSeconds(1800).toString(),
                "n8n_webhook_url", webhookUrl
        );
    }

    private void markEventSent(OutboxEvent event, Map<String, Object> result) {
        String sql = """
            UPDATE tenant_delivery_order_outbox
            SET status = 'SENT', response = ?::jsonb, sent_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """;

        try {
            String responseJson = objectMapper.writeValueAsString(result);
            jdbc.update(sql, responseJson, event.id());
            log.info("Outbox event marked as SENT: eventId={} partnerOrderId={}",
                    event.id(), result.get("partner_order_id"));
        } catch (Exception e) {
            log.error("Failed to mark event as SENT: eventId={}", event.id(), e);
            throw new RuntimeException("Failed to mark event as SENT", e);
        }
    }

    private void updateOrderStatus(String platformOrderId, String status, Map<String, Object> partnerResponse) {
        String partnerOrderId = (String) partnerResponse.get("partner_order_id");

        String sql = """
            UPDATE tenant_delivery_orders
            SET status = ?, platform_order_id = COALESCE(platform_order_id, ?), updated_at = CURRENT_TIMESTAMP
            WHERE platform = 'PUBLIC_MENU' AND platform_order_id = ?
            """;

        int updated = jdbc.update(sql, status, partnerOrderId, platformOrderId);
        if (updated > 0) {
            log.info("Order status updated: orderId={} status={} partnerOrderId={}",
                    platformOrderId, status, partnerOrderId);
        } else {
            log.warn("Order not found for status update: platformOrderId={}", platformOrderId);
        }
    }

    private void handleFailure(OutboxEvent event, Exception e) {
        int newRetryCount = event.retryCount() + 1;

        if (newRetryCount >= event.maxRetries()) {
            // Max retries exceeded -> move to EXHAUSTED
            moveToExhausted(event, e);
        } else {
            // Schedule retry with exponential backoff
            scheduleRetry(event, e.getMessage());
        }
    }

    private void scheduleRetry(OutboxEvent event, String errorMessage) {
        int retryCount = event.retryCount() + 1;

        // Exponential backoff: 1min, 2min, 4min, 8min, 16min, 32min, 60min (capped)
        long backoffMinutes = RETRY_BACKOFF_MINUTES[Math.min(retryCount - 1, RETRY_BACKOFF_MINUTES.length - 1)];
        Instant nextRetryAt = Instant.now().plusSeconds(backoffMinutes * 60);

        String sql = """
            UPDATE tenant_delivery_order_outbox
            SET status = 'FAILED', retry_count = ?, next_retry_at = ?, last_error = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """;

        jdbc.update(sql, retryCount, nextRetryAt, errorMessage, event.id());

        log.info("Scheduled retry for outbox event: eventId={} retryCount={}/{} nextRetryAt={} backoffMinutes={}",
                event.id(), retryCount, event.maxRetries(), nextRetryAt, backoffMinutes);
    }

    private void moveToExhausted(OutboxEvent event, Exception e) {
        String sql = """
            UPDATE tenant_delivery_order_outbox
            SET status = 'EXHAUSTED', last_error = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """;

        jdbc.update(sql, e.getMessage(), event.id());

        log.error("Outbox event moved to EXHAUSTED after {} retries: eventId={} error={}",
                event.maxRetries(), event.id(), e.getMessage());

        // Also update order status to PARTNER_UNAVAILABLE
        updateOrderStatus(event.platformOrderId(), "PARTNER_UNAVAILABLE",
                Map.of("error", e.getMessage(), "exhausted", true));
    }

    /**
     * Outbox event record.
     */
    public record OutboxEvent(
            UUID id,
            String tenantId,
            UUID branchId,
            String platform,
            String platformOrderId,
            String eventType,
            String payload,
            String status,
            int retryCount,
            int maxRetries,
            Instant nextRetryAt,
            String lastError,
            Instant createdAt,
            Instant updatedAt,
            Instant sentAt
    ) {}
}