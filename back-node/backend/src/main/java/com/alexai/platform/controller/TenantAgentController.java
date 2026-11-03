/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.controller;

import com.alexai.platform.security.ApiAuthenticationFilter;
import com.alexai.platform.service.TenantAgentConversationService;
import com.alexai.platform.service.TenantProvisioningService;
import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/tenant/agents")
public class TenantAgentController {

  private final JdbcTemplate jdbc;
  private final TenantAgentConversationService conversations;

  public TenantAgentController(JdbcTemplate jdbc, TenantAgentConversationService conversations) {
    this.jdbc = jdbc;
    this.conversations = conversations;
  }

  @GetMapping
  public ResponseEntity<?> list(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    List<Map<String, Object>> agents =
        jdbc.query(
            """
                SELECT agent_id, agent_name, role, webhook_url, created_at
                FROM tenant_n8n_agents
                WHERE tenant_id = ?
                ORDER BY created_at
                """,
            (rs, row) -> {
              Map<String, Object> agent = new LinkedHashMap<>();
              agent.put("agent_id", rs.getString("agent_id"));
              agent.put("agent_name", rs.getString("agent_name"));
              agent.put("role", rs.getString("role"));
              agent.put("webhook_url", rs.getString("webhook_url"));
              agent.put("created_at", rs.getTimestamp("created_at"));
              return agent;
            },
            tenant.tenantId());
    return ResponseEntity.ok(agents);
  }

  @PostMapping
  public ResponseEntity<?> create(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, String> request) {
    String name = request.getOrDefault("agent_name", "").trim();
    String role = request.getOrDefault("role", "").trim();
    String webhookUrl = request.getOrDefault("webhook_url", "").trim();
    if (name.isBlank() || name.length() > 120 || role.isBlank() || role.length() > 4_000) {
      return ResponseEntity.badRequest()
          .body(
              Map.of(
                  "message",
                  "Nome do agente (até 120 caracteres) e função (até 4000) são obrigatórios."));
    }
    if (!validWebhookUrl(webhookUrl)) {
      return ResponseEntity.badRequest()
          .body(
              Map.of(
                  "message",
                  "Webhook precisa ser uma URL HTTP(S) válida, sem usuário, senha ou fragmento."));
    }
    String id = "agt_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
    try {
      jdbc.update(
          """
                    INSERT INTO tenant_n8n_agents (agent_id, tenant_id, agent_name, role, webhook_url)
                    VALUES (?, ?, ?, ?, ?)
                    """,
          id,
          tenant.tenantId(),
          name,
          role,
          webhookUrl);
    } catch (org.springframework.dao.DuplicateKeyException e) {
      return ResponseEntity.status(HttpStatus.CONFLICT)
          .body(Map.of("message", "Já existe um agente com este nome para o negócio."));
    }
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(Map.of("agent_id", id, "agent_name", name, "status", "CREATED"));
  }

  @DeleteMapping("/{agentId}")
  public ResponseEntity<?> delete(
      @PathVariable String agentId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    int deleted =
        jdbc.update(
            "DELETE FROM tenant_n8n_agents WHERE tenant_id = ? AND agent_id = ?",
            tenant.tenantId(),
            agentId);
    if (deleted == 0) {
      return ResponseEntity.status(HttpStatus.NOT_FOUND)
          .body(Map.of("message", "Agente não encontrado para este negócio."));
    }
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/{agentId}/chat")
  public ResponseEntity<?> chat(
      @PathVariable String agentId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, String> request) {
    String message = request.getOrDefault("message", "").trim();
    if (message.isBlank() || message.length() > 8_000) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "A mensagem deve conter de 1 a 8000 caracteres."));
    }

    Map<String, Object> agent;
    try {
      agent =
          jdbc.queryForMap(
              """
                    SELECT agent_id, agent_name, role
                    FROM tenant_n8n_agents
                    WHERE tenant_id = ? AND agent_id = ?
                    """,
              tenant.tenantId(),
              agentId);
    } catch (org.springframework.dao.EmptyResultDataAccessException e) {
      return ResponseEntity.status(HttpStatus.NOT_FOUND)
          .body(Map.of("message", "Agente não encontrado para este negócio."));
    }

    List<String> catalogItems =
        jdbc.query(
            """
                SELECT c.name, c.category, c.description, c.price, c.available,
                       COALESCE(b.name, 'Todas as filiais') AS branch_name
                FROM tenant_delivery_catalog_items c
                LEFT JOIN tenant_delivery_branches b
                  ON b.branch_id = c.branch_id AND b.tenant_id = c.tenant_id
                WHERE c.tenant_id = ?
                ORDER BY b.name NULLS FIRST, c.category, c.name
                LIMIT 50
                """,
            (rs, row) ->
                String.format(
                    Locale.forLanguageTag("pt-BR"),
                    "- %s | %s | R$ %.2f | %s | %s | %s",
                    rs.getString("branch_name"),
                    rs.getString("name"),
                    rs.getBigDecimal("price"),
                    rs.getBoolean("available") ? "disponível" : "indisponível",
                    rs.getString("category"),
                    rs.getString("description")),
            tenant.tenantId());
    String catalogContext =
        catalogItems.isEmpty()
            ? ""
            : "Catálogo atual do negócio (considere somente itens disponíveis):\n"
                + String.join("\n", catalogItems);

    var result =
        conversations.reply(
            String.valueOf(agent.get("agent_id")),
            String.valueOf(agent.get("agent_name")),
            String.valueOf(agent.get("role")),
            message,
            tenant.ownerEmail(),
            tenant.tenantId(),
            catalogContext,
            List.of(),
            "");
    return ResponseEntity.ok(
        Map.of(
            "tenant_id", tenant.tenantId(),
            "agent_id", agentId,
            "response", result.response(),
            "rag_documents_used", result.ragDocumentsUsed()));
  }

  private boolean validWebhookUrl(String value) {
    try {
      URI uri = URI.create(value);
      return ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
          && uri.getHost() != null
          && uri.getUserInfo() == null
          && uri.getFragment() == null;
    } catch (IllegalArgumentException e) {
      return false;
    }
  }
}
