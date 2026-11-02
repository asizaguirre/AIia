/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.controller;

import com.alexai.platform.security.ApiAuthenticationFilter;
import com.alexai.platform.service.PublicMenuAssistantService;
import com.alexai.platform.service.TenantProvisioningService;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/tenant/public-assistant")
public class TenantPublicAssistantController {

  private static final int MAX_FIELD_LENGTH = 10_000;

  private final JdbcTemplate jdbc;
  private final PublicMenuAssistantService assistant;

  public TenantPublicAssistantController(JdbcTemplate jdbc, PublicMenuAssistantService assistant) {
    this.jdbc = jdbc;
    this.assistant = assistant;
  }

  @GetMapping
  public ResponseEntity<?> getBehavior(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    ResponseEntity<?> denied = requireMatrixTenant(tenant.tenantId());
    if (denied != null) return denied;

    return ResponseEntity.ok(readBehavior(tenant.tenantId()));
  }

  @PutMapping
  public ResponseEntity<?> saveDraft(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, ?> request) {
    ResponseEntity<?> denied = requireMatrixTenant(tenant.tenantId());
    if (denied != null) return denied;

    BehaviorDraft draft = parseDraft(request);
    if (draft == null) {
      return ResponseEntity.badRequest()
          .body(
              Map.of(
                  "message",
                  "Selecione um agente existente e confira os campos (máximo de 10.000 caracteres cada)."));
    }
    Boolean agentExists =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                    SELECT 1 FROM tenant_n8n_agents
                    WHERE tenant_id = ? AND agent_id = ?
                )
                """,
            Boolean.class,
            tenant.tenantId(),
            draft.agentId());
    if (!Boolean.TRUE.equals(agentExists)) {
      return ResponseEntity.status(HttpStatus.NOT_FOUND)
          .body(
              Map.of(
                  "message",
                  "O agente selecionado não existe neste tenant. Escolha um agente já cadastrado."));
    }

    jdbc.update(
        """
                INSERT INTO tenant_public_assistant_behavior (tenant_id, draft_config, updated_at)
                VALUES (?, jsonb_build_object(
                    'agent_id', ?, 'personality', ?, 'policies', ?, 'knowledge_base', ?
                ), CURRENT_TIMESTAMP)
                ON CONFLICT (tenant_id) DO UPDATE SET
                    draft_config = EXCLUDED.draft_config,
                    updated_at = CURRENT_TIMESTAMP
                """,
        tenant.tenantId(),
        draft.agentId(),
        draft.personality(),
        draft.policies(),
        draft.knowledgeBase());
    return ResponseEntity.ok(readBehavior(tenant.tenantId()));
  }

  @PostMapping("/test")
  public ResponseEntity<?> testBehavior(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, ?> request) {
    ResponseEntity<?> denied = requireMatrixTenant(tenant.tenantId());
    if (denied != null) return denied;

    BehaviorDraft draft = parseDraft(request);
    Object rawQuestion = request.get("question");
    String question = rawQuestion instanceof String value ? value.trim() : "";
    if (draft == null || question.isBlank() || question.length() > 1_000) {
      return ResponseEntity.badRequest()
          .body(
              Map.of(
                  "message",
                  "Selecione um agente, informe uma pergunta de até 1.000 caracteres e confira os campos."));
    }
    try {
      String answer =
          assistant.testBehavior(
              tenant.tenantId(),
              tenant.ownerEmail(),
              draft.agentId(),
              draft.personality(),
              draft.policies(),
              draft.knowledgeBase(),
              question);
      return ResponseEntity.ok(Map.of("answer", answer));
    } catch (org.springframework.dao.EmptyResultDataAccessException exception) {
      return ResponseEntity.status(HttpStatus.NOT_FOUND)
          .body(
              Map.of(
                  "message",
                  "O agente selecionado não existe neste tenant. Escolha um agente já cadastrado."));
    }
  }

  @PostMapping("/publish")
  public ResponseEntity<?> publish(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    ResponseEntity<?> denied = requireMatrixTenant(tenant.tenantId());
    if (denied != null) return denied;

    int published =
        jdbc.update(
            """
                UPDATE tenant_public_assistant_behavior
                SET published_config = draft_config,
                    published_at = CURRENT_TIMESTAMP,
                    updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ?
                  AND EXISTS (
                      SELECT 1 FROM tenant_n8n_agents a
                      WHERE a.tenant_id = tenant_public_assistant_behavior.tenant_id
                        AND a.agent_id = draft_config ->> 'agent_id'
                  )
                """,
            tenant.tenantId());
    if (published == 0) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Salve um rascunho com um agente existente antes de publicar."));
    }
    return ResponseEntity.ok(readBehavior(tenant.tenantId()));
  }

  private ResponseEntity<?> requireMatrixTenant(String tenantId) {
    Boolean isMatrix =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                    SELECT 1 FROM tenant_stores
                    WHERE tenant_id = ? AND system_role = 'MATRIX'
                )
                """,
            Boolean.class,
            tenantId);
    return Boolean.TRUE.equals(isMatrix)
        ? null
        : ResponseEntity.status(HttpStatus.FORBIDDEN)
            .body(
                Map.of(
                    "message",
                    "A configuração do assistente público está disponível somente para a loja matriz."));
  }

  private Map<String, Object> readBehavior(String tenantId) {
    return jdbc.query(
        """
                SELECT draft_config ->> 'agent_id' AS agent_id,
                       draft_config ->> 'personality' AS personality,
                       draft_config ->> 'policies' AS policies,
                       draft_config ->> 'knowledge_base' AS knowledge_base,
                       published_config IS NOT NULL AS published,
                       published_at
                FROM tenant_public_assistant_behavior
                WHERE tenant_id = ?
                """,
        rs -> {
          Map<String, Object> response = new LinkedHashMap<>();
          if (rs.next()) {
            response.put("agent_id", rs.getString("agent_id"));
            response.put("personality", rs.getString("personality"));
            response.put("policies", rs.getString("policies"));
            response.put("knowledge_base", rs.getString("knowledge_base"));
            response.put("published", rs.getBoolean("published"));
            response.put("published_at", rs.getTimestamp("published_at"));
          } else {
            response.put("agent_id", "");
            response.put("personality", "");
            response.put("policies", "");
            response.put("knowledge_base", "");
            response.put("published", false);
            response.put("published_at", null);
          }
          return response;
        },
        tenantId);
  }

  private BehaviorDraft parseDraft(Map<String, ?> request) {
    String agentId = text(request, "agent_id");
    String personality = text(request, "personality");
    String policies = text(request, "policies");
    String knowledgeBase = text(request, "knowledge_base");
    if (agentId.isBlank()
        || agentId.length() > 64
        || personality.length() > MAX_FIELD_LENGTH
        || policies.length() > MAX_FIELD_LENGTH
        || knowledgeBase.length() > MAX_FIELD_LENGTH) {
      return null;
    }
    return new BehaviorDraft(agentId, personality, policies, knowledgeBase);
  }

  private String text(Map<String, ?> request, String key) {
    Object value = request.get(key);
    return value instanceof String text ? text.trim() : "";
  }

  private record BehaviorDraft(
      String agentId, String personality, String policies, String knowledgeBase) {}
}
