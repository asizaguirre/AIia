/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;

@Service
public class RappiIntegrationService {

  private final DeliveryWebhookService webhooks;

  public RappiIntegrationService(DeliveryWebhookService webhooks) {
    this.webhooks = webhooks;
  }

  public DeliveryWebhookService.WebhookResult processWebhook(
      String tenantId, String idempotencyKey, String eventType, JsonNode payload) {
    try {
      return webhooks.process(tenantId, "RAPPI", idempotencyKey, eventType, payload);
    } catch (IllegalArgumentException exception) {
      throw exception;
    } catch (RuntimeException exception) {
      throw new RappiApiException(exception.getMessage(), exception);
    }
  }

  public static class RappiApiException extends RuntimeException {
    public RappiApiException(String message, Throwable cause) {
      super(message, cause);
    }
  }
}
