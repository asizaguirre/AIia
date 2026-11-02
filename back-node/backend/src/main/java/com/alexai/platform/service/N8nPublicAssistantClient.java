/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Duration;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

/** Sends tenant-scoped prompts to the shared n8n workflow used by public pages. */
@Component
public class N8nPublicAssistantClient {

  private static final Logger LOGGER = LoggerFactory.getLogger(N8nPublicAssistantClient.class);

  private final RestTemplate restTemplate;
  private final boolean enabled;
  private final String webhookUrl;
  private final String model;

  public N8nPublicAssistantClient(
      RestTemplateBuilder restTemplateBuilder,
      @Value("${n8n.enabled:true}") boolean enabled,
      @Value("${n8n.webhook.chat-url:http://n8n:5678/webhook/public-menu-assistant}")
          String webhookUrl,
      @Value("${ollama.model:qwen2.5:3b}") String model) {
    this.restTemplate =
        restTemplateBuilder
            .setConnectTimeout(Duration.ofSeconds(3))
            .setReadTimeout(Duration.ofSeconds(45))
            .build();
    this.enabled = enabled;
    this.webhookUrl = webhookUrl;
    this.model = model;
  }

  public Optional<String> generate(
      String agentId,
      String agentName,
      String role,
      String message,
      String tenantId,
      String prompt) {
    if (!enabled || webhookUrl.isBlank()) return Optional.empty();

    Map<String, String> payload =
        Map.of(
            "agent_id", valueOrEmpty(agentId),
            "agent", valueOrEmpty(agentName),
            "agent_name", valueOrEmpty(agentName),
            "role", valueOrEmpty(role),
            "message", valueOrEmpty(message),
            "tenant_id", valueOrEmpty(tenantId),
            "prompt", valueOrEmpty(prompt),
            "model", model);
    try {
      JsonNode response = restTemplate.postForObject(webhookUrl, payload, JsonNode.class);
      if (response != null && response.isArray() && !response.isEmpty()) {
        response = response.get(0);
      }
      if (response != null) {
        for (String key : new String[] {"response", "reply", "output"}) {
          JsonNode answer = response.get(key);
          if (answer != null && !answer.isNull() && !answer.asText().isBlank()) {
            return Optional.of(answer.asText().trim());
          }
        }
      }
      LOGGER.warn("n8n public assistant returned no response; using the local LLM fallback.");
    } catch (RestClientException exception) {
      LOGGER.warn(
          "n8n public assistant request failed ({}); using the local LLM fallback.",
          exception.getClass().getSimpleName());
    }
    return Optional.empty();
  }

  private static String valueOrEmpty(String value) {
    return value == null ? "" : value;
  }
}
