/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;

@Service
public class NinetyNineFoodIntegrationService {

  private final DeliveryWebhookService webhooks;

  public NinetyNineFoodIntegrationService(DeliveryWebhookService webhooks) {
    this.webhooks = webhooks;
  }

  public DeliveryWebhookService.WebhookResult processWebhook(
      String tenantId, String idempotencyKey, String eventType, JsonNode payload) {
    try {
      return webhooks.process(tenantId, "99FOOD", idempotencyKey, eventType, payload);
    } catch (IllegalArgumentException exception) {
      throw exception;
    } catch (RuntimeException exception) {
      throw new NinetyNineFoodApiException(exception.getMessage(), exception);
    }
  }

  public static class NinetyNineFoodApiException extends RuntimeException {
    public NinetyNineFoodApiException(String message, Throwable cause) {
      super(message, cause);
    }
  }
}
