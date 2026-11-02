/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class DeliveryWebhookService {

  private static final Set<String> ORDER_STATUSES =
      Set.of(
          "RECEIVED",
          "CONFIRMED",
          "PREPARING",
          "READY",
          "DISPATCHED",
          "DELIVERED",
          "CANCELLED",
          "COMPLETED");

  private final JdbcTemplate jdbc;
  private final PlatformDeliveryIntegrationService platforms;

  public DeliveryWebhookService(JdbcTemplate jdbc, PlatformDeliveryIntegrationService platforms) {
    this.jdbc = jdbc;
    this.platforms = platforms;
  }

  public WebhookResult process(
      String tenantId, String platform, String idempotencyKey, String eventType, JsonNode payload) {
    if (tenantId == null
        || tenantId.isBlank()
        || idempotencyKey == null
        || idempotencyKey.isBlank()
        || idempotencyKey.length() > 255) {
      throw new IllegalArgumentException(
          "Tenant e chave de idempotência válidos são obrigatórios.");
    }
    if (payload == null || !payload.isObject()) {
      throw new IllegalArgumentException("O conteúdo do webhook deve ser um objeto JSON.");
    }
    String normalizedEvent =
        eventType == null || eventType.isBlank() ? "UNKNOWN" : eventType.trim();
    if (normalizedEvent.length() > 100) {
      throw new IllegalArgumentException("O tipo de evento excede o limite permitido.");
    }

    int inserted =
        jdbc.update(
            """
                INSERT INTO tenant_delivery_webhook_events
                  (tenant_id, idempotency_key, event_type, payload)
                VALUES (?, ?, ?, ?::jsonb)
                ON CONFLICT (tenant_id, idempotency_key) DO NOTHING
                """,
            tenantId,
            idempotencyKey,
            normalizedEvent,
            payload.toString());
    if (inserted == 0) {
      return new WebhookResult(false, idempotencyKey);
    }

    try {
      String orderId =
          firstText(payload, "orderId")
              .or(() -> firstText(payload.path("order"), "id"))
              .or(() -> firstText(payload, "id"))
              .orElse("");
      String merchantId =
          firstText(payload, "merchantId")
              .or(() -> firstText(payload.path("merchant"), "id"))
              .or(() -> firstText(payload.path("store"), "id"))
              .orElse("");
      if (!orderId.isBlank()) {
        String status = orderStatus(normalizedEvent, payload);
        String branchId =
            merchantId.isBlank()
                ? null
                : platforms
                    .findBranchByMerchantId(tenantId, platform, merchantId)
                    .map(mapping -> mapping.branchId().toString())
                    .orElse(null);
        jdbc.update(
            """
                        INSERT INTO tenant_delivery_orders
                          (tenant_id, platform, platform_order_id, status, details, branch_id, merchant_id)
                        VALUES (?, ?, ?, ?, ?::jsonb, ?::uuid, ?)
                        ON CONFLICT (tenant_id, platform, platform_order_id) DO UPDATE SET
                          status = EXCLUDED.status,
                          details = EXCLUDED.details,
                          branch_id = COALESCE(EXCLUDED.branch_id, tenant_delivery_orders.branch_id),
                          merchant_id = COALESCE(EXCLUDED.merchant_id, tenant_delivery_orders.merchant_id),
                          updated_at = CURRENT_TIMESTAMP
                        """,
            tenantId,
            platform,
            orderId,
            status,
            payload.toString(),
            branchId,
            merchantId.isBlank() ? null : merchantId);
      }
      jdbc.update(
          """
                    UPDATE tenant_delivery_webhook_events
                    SET processed_at = CURRENT_TIMESTAMP, success = TRUE
                    WHERE tenant_id = ? AND idempotency_key = ?
                    """,
          tenantId,
          idempotencyKey);
      return new WebhookResult(true, idempotencyKey);
    } catch (RuntimeException exception) {
      jdbc.update(
          """
                    UPDATE tenant_delivery_webhook_events
                    SET processed_at = CURRENT_TIMESTAMP, success = FALSE, error_message = ?
                    WHERE tenant_id = ? AND idempotency_key = ?
                    """,
          safeMessage(exception),
          tenantId,
          idempotencyKey);
      throw exception;
    }
  }

  private static String orderStatus(String eventType, JsonNode payload) {
    String rawStatus = firstText(payload, "status").orElse(eventType);
    String normalized = rawStatus.toUpperCase(Locale.ROOT).replace(' ', '_');
    for (String status : ORDER_STATUSES) {
      if (normalized.contains(status)) {
        return status;
      }
    }
    return "RECEIVED";
  }

  private static Optional<String> firstText(JsonNode node, String field) {
    JsonNode value = node.path(field);
    return value.isTextual() && !value.asText().isBlank()
        ? Optional.of(value.asText().trim())
        : Optional.empty();
  }

  private static String safeMessage(RuntimeException exception) {
    String message = exception.getMessage();
    if (message == null || message.isBlank()) {
      return "Falha ao processar o evento de entrega.";
    }
    return message.length() > 500 ? message.substring(0, 500) : message;
  }

  public record WebhookResult(boolean success, String idempotencyKey) {}
}
