/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.controller;

import com.alexai.platform.security.ApiAuthenticationFilter;
import com.alexai.platform.service.DeliveryCarrierOptimizerService;
import com.alexai.platform.service.DeliveryDriverPoolService;
import com.alexai.platform.service.DeliveryPlatformAdapterRegistry;
import com.alexai.platform.service.DeliveryPlatformApiException;
import com.alexai.platform.service.DeliveryPlatformChecklistCatalog;
import com.alexai.platform.service.DeliverySyncAndRagService;
import com.alexai.platform.service.IfoodIntegrationService;
import com.alexai.platform.service.KeetaIntegrationService;
import com.alexai.platform.service.MarketTrendsService;
import com.alexai.platform.service.NinetyNineFoodIntegrationService;
import com.alexai.platform.service.PlatformDeliveryIntegrationService;
import com.alexai.platform.service.RappiIntegrationService;
import com.alexai.platform.service.TenantProvisioningService;
import com.alexai.platform.service.UberEatsIntegrationService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tenant/delivery")
public class DeliveryInteroperabilityController {

  private final JdbcTemplate jdbc;
  private final ObjectMapper objectMapper;
  private final TenantProvisioningService tenants;
  private final DeliverySyncAndRagService syncAndRagService;
  private final DeliveryCarrierOptimizerService carrierService;
  private final MarketTrendsService marketTrendsService;
  private final DeliveryPlatformAdapterRegistry adapterRegistry;
  private final IfoodIntegrationService ifood;
  private final UberEatsIntegrationService uberEats;
  private final NinetyNineFoodIntegrationService ninetyNineFood;
  private final RappiIntegrationService rappi;
  private final KeetaIntegrationService keeta;
  private final PlatformDeliveryIntegrationService platformIntegrationService;
  private final DeliveryDriverPoolService driverPoolService;

  public DeliveryInteroperabilityController(
      JdbcTemplate jdbc,
      ObjectMapper objectMapper,
      TenantProvisioningService tenants,
      IfoodIntegrationService ifood,
      UberEatsIntegrationService uberEats,
      NinetyNineFoodIntegrationService ninetyNineFood,
      RappiIntegrationService rappi,
      KeetaIntegrationService keeta,
      DeliverySyncAndRagService syncAndRagService,
      DeliveryCarrierOptimizerService carrierService,
      MarketTrendsService marketTrendsService,
      DeliveryPlatformAdapterRegistry adapterRegistry,
      PlatformDeliveryIntegrationService platformIntegrationService,
      DeliveryDriverPoolService driverPoolService) {
    this.jdbc = jdbc;
    this.objectMapper = objectMapper;
    this.tenants = tenants;
    this.ifood = ifood;
    this.uberEats = uberEats;
    this.ninetyNineFood = ninetyNineFood;
    this.rappi = rappi;
    this.keeta = keeta;
    this.syncAndRagService = syncAndRagService;
    this.carrierService = carrierService;
    this.marketTrendsService = marketTrendsService;
    this.adapterRegistry = adapterRegistry;
    this.platformIntegrationService = platformIntegrationService;
    this.driverPoolService = driverPoolService;
  }

  // ────────────────────────────────────────────────────────────────────────────
  // 1. CHECKLIST E ORIENTAÇÕES PARA CADASTRO DE PARCEIRO
  // ────────────────────────────────────────────────────────────────────────────
  @GetMapping("/checklist/{platform}")
  public ResponseEntity<?> getPlatformChecklist(@PathVariable String platform) {
    String normalized = platform.trim().toUpperCase(Locale.ROOT);
    try {
      adapterRegistry.environment(normalized);
    } catch (IllegalArgumentException exception) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Identificador de integração inválido."));
    }
    String environment = adapterRegistry.environment(normalized);
    return ResponseEntity.ok(
        DeliveryPlatformChecklistCatalog.getChecklist(normalized, environment));
  }

  // ────────────────────────────────────────────────────────────────────────────
  // 2. FLUXO PADRONIZADO DE ONBOARDING VINCULADO AO TOKEN DO NEGÓCIO
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/onboarding")
  public ResponseEntity<?> saveOnboarding(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    String tenantId = tenant.tenantId();

    // Validação de campos obrigatórios do onboarding
    List<String> requiredFields =
        List.of(
            "cnpj",
            "cnae",
            "razao_social",
            "nome_fantasia",
            "banco_codigo",
            "banco_agencia",
            "banco_conta",
            "cep",
            "logradouro",
            "numero",
            "bairro",
            "cidade",
            "estado",
            "responsavel_nome",
            "responsavel_cpf");

    for (String field : requiredFields) {
      if (!body.containsKey(field) || String.valueOf(body.get(field)).isBlank()) {
        return ResponseEntity.badRequest()
            .body(Map.of("message", "Campo obrigatório ausente: " + field));
      }
    }

    try {
      String encryptedDetails = tenants.encryptTenantData("delivery-onboarding", body);
      String storedDetails =
          objectMapper.writeValueAsString(Map.of("ciphertext", encryptedDetails));
      jdbc.update(
          """
                    INSERT INTO tenant_delivery_onboarding (tenant_id, details, updated_at)
                    VALUES (?, ?::jsonb, CURRENT_TIMESTAMP)
                    ON CONFLICT (tenant_id) DO UPDATE
                    SET details = EXCLUDED.details, updated_at = CURRENT_TIMESTAMP
                    """,
          tenantId,
          storedDetails);
    } catch (Exception e) {
      throw new IllegalStateException("Falha ao proteger e salvar os dados de onboarding.", e);
    }

    return ResponseEntity.ok(
        Map.of(
            "status", "SUCCESS",
            "tenant_id", tenantId,
            "message",
                "Dados de onboarding empresarial salvos com sucesso e vinculados ao Token do Negócio!"));
  }

  @GetMapping("/onboarding")
  public ResponseEntity<?> getOnboarding(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    List<String> rows =
        jdbc.query(
            """
                SELECT details::text FROM tenant_delivery_onboarding WHERE tenant_id = ?
                """,
            (rs, row) -> rs.getString(1),
            tenant.tenantId());
    if (rows.isEmpty()) {
      return ResponseEntity.status(HttpStatus.NOT_FOUND)
          .body(Map.of("message", "Onboarding ainda não preenchido para este negócio."));
    }
    try {
      Map<String, Object> stored =
          objectMapper.readValue(rows.getFirst(), new TypeReference<>() {});
      Object ciphertext = stored.get("ciphertext");
      if (!(ciphertext instanceof String encoded)) {
        throw new IllegalStateException("Formato cifrado de onboarding inválido.");
      }
      return ResponseEntity.ok(tenants.decryptTenantData("delivery-onboarding", encoded));
    } catch (Exception e) {
      throw new IllegalStateException("Não foi possível decifrar os dados de onboarding.", e);
    }
  }

  // ────────────────────────────────────────────────────────────────────────────
  // 3. CONFIGURAÇÃO SEGURA (CRIPTOGRAFADA) DE CREDENCIAIS POR PLATAFORMA
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/platforms/{platform}/configure")
  public ResponseEntity<?> configurePlatform(
      @PathVariable String platform,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    String tenantId = tenant.tenantId();

    String p = platform.trim().toUpperCase(Locale.ROOT);
    try {
      adapterRegistry.environment(p);
    } catch (IllegalArgumentException exception) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Identificador de integração inválido."));
    }
    String merchantId = String.valueOf(body.getOrDefault("merchant_id", "")).trim();
    String n8nAgentId = String.valueOf(body.getOrDefault("n8n_order_agent_id", "")).trim();
    String logisticsMode = String.valueOf(body.getOrDefault("logistics_mode", "propria")).trim();
    if (!n8nAgentId.isBlank()) {
      Boolean agentBelongsToTenant =
          jdbc.queryForObject(
              """
                    SELECT EXISTS (
                        SELECT 1 FROM tenant_n8n_agents WHERE tenant_id = ? AND agent_id = ?
                    )
                    """,
              Boolean.class,
              tenantId,
              n8nAgentId);
      if (!Boolean.TRUE.equals(agentBelongsToTenant)) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
            .body(Map.of("message", "Agente n8n não encontrado para este negócio."));
      }
    }

    // Cifragem das credenciais e configurações privadas da integração.
    Map<String, Object> sensitiveCreds = new HashMap<>();
    List<String> protectedFields =
        List.of(
            "client_id",
            "client_secret",
            "api_key",
            "merchant_secret",
            "oauth_token",
            "access_token",
            "authorization_access_token");
    List<String> previousCredentials =
        jdbc.query(
            """
                SELECT encrypted_credentials::text
                FROM tenant_delivery_integrations
                WHERE tenant_id = ? AND platform = ?
                """,
            (rs, row) -> rs.getString(1),
            tenantId,
            p);
    if (!previousCredentials.isEmpty()) {
      try {
        JsonNode credentialEnvelope = objectMapper.readTree(previousCredentials.getFirst());
        String previousCiphertext = credentialEnvelope.path("ciphertext").asText("");
        if (!previousCiphertext.isBlank()) {
          sensitiveCreds.putAll(tenants.decryptTenantData("delivery:" + p, previousCiphertext));
        }
      } catch (Exception e) {
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
            .body(
                Map.of("message", "Falha ao recuperar as credenciais criptografadas existentes."));
      }
    }
    String previousClientId = String.valueOf(sensitiveCreds.getOrDefault("client_id", ""));
    String previousClientSecret = String.valueOf(sensitiveCreds.getOrDefault("client_secret", ""));
    boolean credentialsChanged =
        (body.containsKey("client_id")
                && !previousClientId.equals(String.valueOf(body.get("client_id"))))
            || (body.containsKey("client_secret")
                && !previousClientSecret.equals(String.valueOf(body.get("client_secret"))));
    for (String k : protectedFields) {
      if (body.containsKey(k)) sensitiveCreds.put(k, body.get(k));
    }

    boolean hasCredentials =
        !String.valueOf(sensitiveCreds.getOrDefault("client_id", "")).isBlank()
            || !String.valueOf(sensitiveCreds.getOrDefault("client_secret", "")).isBlank()
            || !String.valueOf(sensitiveCreds.getOrDefault("api_key", "")).isBlank();
    if (!hasCredentials) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Informe ao menos uma credencial para configurar a integração."));
    }
    if (credentialsChanged) {
      sensitiveCreds.remove("access_token");
      sensitiveCreds.remove("access_token_expires_at");
      sensitiveCreds.remove("authorization_access_token");
      sensitiveCreds.remove("authorization_access_token_expires_at");
      sensitiveCreds.remove("authorization_state");
      sensitiveCreds.remove("authorization_state_expires_at");
      sensitiveCreds.remove("authorization_redirect_uri");
    }

    String encryptedCredentials;
    try {
      String ciphertext = tenants.encryptTenantData("delivery:" + p, sensitiveCreds);
      encryptedCredentials = objectMapper.writeValueAsString(Map.of("ciphertext", ciphertext));
    } catch (Exception e) {
      return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
          .body(Map.of("message", "Falha na cifragem de segurança das credenciais."));
    }

    try {
      jdbc.update(
          """
                    INSERT INTO tenant_delivery_integrations
                      (tenant_id, platform, merchant_id, status, logistics_mode, encrypted_credentials,
                       n8n_order_agent_id, catalog_sync_status, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 'NOT_SYNCED', CURRENT_TIMESTAMP)
                    ON CONFLICT (tenant_id, platform) DO UPDATE SET
                      merchant_id = EXCLUDED.merchant_id,
                      status = EXCLUDED.status,
                      logistics_mode = EXCLUDED.logistics_mode,
                      encrypted_credentials = EXCLUDED.encrypted_credentials,
                      n8n_order_agent_id = EXCLUDED.n8n_order_agent_id,
                      updated_at = CURRENT_TIMESTAMP
                    """,
          tenantId,
          p,
          merchantId,
          "PENDING_APPROVAL",
          logisticsMode,
          encryptedCredentials,
          n8nAgentId.isBlank() ? null : n8nAgentId);
    } catch (Exception e) {
      return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
          .body(Map.of("message", "Erro ao salvar integração da plataforma."));
    }

    return ResponseEntity.ok(
        Map.of(
            "status", "CONFIGURED",
            "platform", p,
            "merchant_id", merchantId,
            "n8n_order_agent_id", n8nAgentId,
            "message", "Integração configurada e credenciais protegidas com sucesso."));
  }

  @GetMapping("/platforms")
  public ResponseEntity<?> listPlatforms(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    List<Map<String, Object>> result =
        jdbc.query(
            """
                SELECT platform, merchant_id, status, logistics_mode, n8n_order_agent_id,
                       health_status, last_health_check_at,
                       catalog_sync_status, last_catalog_sync_at, updated_at
                FROM tenant_delivery_integrations
                WHERE tenant_id = ?
                ORDER BY platform
                """,
            (rs, row) -> {
              Map<String, Object> item = new LinkedHashMap<>();
              item.put("platform", rs.getString("platform"));
              item.put("merchant_id", rs.getString("merchant_id"));
              item.put("status", rs.getString("status"));
              item.put("health_status", rs.getString("health_status"));
              item.put(
                  "integration_environment", adapterRegistry.environment(rs.getString("platform")));
              item.put("last_health_check_at", rs.getTimestamp("last_health_check_at"));
              item.put("logistics_mode", rs.getString("logistics_mode"));
              item.put("n8n_order_agent_id", rs.getString("n8n_order_agent_id"));
              item.put("catalog_synced", "SYNCED".equals(rs.getString("catalog_sync_status")));
              item.put("catalog_imported", "IMPORTED".equals(rs.getString("catalog_sync_status")));
              item.put("last_catalog_sync_at", rs.getTimestamp("last_catalog_sync_at"));
              item.put("updated_at", rs.getTimestamp("updated_at"));
              item.put("credentials_secured", true);
              return item;
            },
            tenant.tenantId());
    return ResponseEntity.ok(result);
  }

  @PostMapping("/platforms/{platform}/authorize")
  public ResponseEntity<?> authorizePlatform(
      @PathVariable String platform,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestHeader(value = "Origin", required = false) String origin,
      @RequestBody(required = false) Map<String, Object> body) {
    Map<String, Object> request = body == null ? Map.of() : body;
    try {
      return ResponseEntity.ok(
          adapterRegistry.beginAuthorization(
              platform,
              tenant.tenantId(),
              String.valueOf(request.getOrDefault("redirect_uri", "")),
              origin == null ? "" : origin));
    } catch (UnsupportedOperationException exception) {
      return ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED)
          .body(
              Map.of(
                  "status", "NOT_IMPLEMENTED",
                  "message", "A autorização ainda não está disponível para esta integração."));
    } catch (IllegalArgumentException exception) {
      return ResponseEntity.badRequest()
          .body(
              Map.of("message", "Não foi possível iniciar a autorização com os dados informados."));
    } catch (IfoodIntegrationService.IfoodApiException exception) {
      int statusCode = exception.statusCode();
      String message =
          switch (statusCode) {
            case 400 ->
                "O iFood não aceitou os dados da aplicação. Confira o Client ID e se a aplicação está aprovada e vinculada à loja.";
            case 401, 403 ->
                "O iFood recusou a autenticação. Confira o Client ID e o Client Secret da aplicação aprovada no Developer e a autorização da loja no Portal do Parceiro.";
            case 0 ->
                "Não foi possível alcançar a API do iFood. Verifique a conexão do Back-Node e tente novamente.";
            default ->
                "O iFood não concluiu a autorização (HTTP "
                    + statusCode
                    + "). Tente novamente ou verifique o status da API do parceiro.";
          };
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", message));
    } catch (RuntimeException exception) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
          .body(Map.of("message", "Não foi possível iniciar a autorização da integração."));
    }
  }

  @PostMapping("/platforms/{platform}/authorize/complete")
  public ResponseEntity<?> completePlatformAuthorization(
      @PathVariable String platform,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    try {
      return ResponseEntity.ok(
          adapterRegistry.completeAuthorization(
              platform,
              tenant.tenantId(),
              String.valueOf(body.getOrDefault("authorization_code", "")),
              String.valueOf(body.getOrDefault("state", ""))));
    } catch (UnsupportedOperationException exception) {
      return ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED)
          .body(
              Map.of(
                  "status", "NOT_IMPLEMENTED",
                  "message", "A autorização ainda não está disponível para esta integração."));
    } catch (IllegalArgumentException exception) {
      return ResponseEntity.badRequest()
          .body(
              Map.of(
                  "message", "Não foi possível concluir a autorização com os dados informados."));
    } catch (RuntimeException exception) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
          .body(Map.of("message", "Não foi possível concluir a autorização da integração."));
    }
  }

  @PostMapping("/platforms/{platform}/health")
  public ResponseEntity<?> checkPlatformHealth(
      @PathVariable String platform,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    try {
      Map<String, Object> result = adapterRegistry.checkHealth(platform, tenant.tenantId());
      String status =
          "SANDBOX".equals(adapterRegistry.environment(platform)) ? "SANDBOX" : "ONLINE";
      jdbc.update(
          """
                    UPDATE tenant_delivery_integrations
                    SET health_status = ?, last_health_check_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND platform = ?
                    """,
          status,
          tenant.tenantId(),
          platform.toUpperCase().trim());
      return ResponseEntity.ok(result);
    } catch (UnsupportedOperationException exception) {
      return ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED)
          .body(
              Map.of(
                  "health_status", "NOT_IMPLEMENTED",
                  "message", "A validação ainda não está disponível para esta integração."));
    } catch (DeliveryPlatformApiException exception) {
      String status = exception.authenticationFailure() ? "AUTH_ERROR" : "OFFLINE";
      jdbc.update(
          """
                    UPDATE tenant_delivery_integrations
                    SET health_status = ?, last_health_check_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND platform = ?
                    """,
          status,
          tenant.tenantId(),
          platform.toUpperCase().trim());
      return ResponseEntity.status(
              exception.authenticationFailure() ? HttpStatus.CONFLICT : HttpStatus.BAD_GATEWAY)
          .body(
              Map.of("health_status", status, "message", "A integração não concluiu a validação."));
    } catch (IllegalArgumentException | IllegalStateException exception) {
      jdbc.update(
          """
                    UPDATE tenant_delivery_integrations
                    SET health_status = 'AUTH_ERROR', last_health_check_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND platform = ?
                    """,
          tenant.tenantId(),
          platform.toUpperCase().trim());
      return ResponseEntity.status(HttpStatus.CONFLICT)
          .body(
              Map.of(
                  "health_status", "AUTH_ERROR",
                  "message", "Verifique as credenciais e permissões da integração."));
    } catch (RuntimeException exception) {
      jdbc.update(
          """
                    UPDATE tenant_delivery_integrations
                    SET health_status = 'OFFLINE', last_health_check_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND platform = ?
                    """,
          tenant.tenantId(),
          platform.toUpperCase().trim());
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
          .body(
              Map.of(
                  "health_status", "OFFLINE",
                  "message", "A integração não respondeu à validação."));
    }
  }

  @GetMapping("/platforms/quotes")
  public ResponseEntity<?> listPlatformDeliveryQuotes(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    List<Map<String, Object>> quotes =
        jdbc.query(
            """
                SELECT platform, health_status
                FROM tenant_delivery_integrations
                WHERE tenant_id = ?
                ORDER BY platform
                """,
            (rs, row) -> {
              String platform = rs.getString("platform");
              String integrationStatus = rs.getString("health_status");
              Map<String, Object> quote = new LinkedHashMap<>();
              quote.put("platform", platform);
              quote.put("delivery_fee", null);
              quote.put("currency", "BRL");
              quote.put("estimated_minutes", null);
              quote.put("quote_status", "UNAVAILABLE");
              quote.put(
                  "integration_status",
                  integrationStatus == null
                      ? adapterRegistry.environment(platform)
                      : integrationStatus);
              quote.put("message", "Cotação não disponível via API oficial.");
              quote.put("quoted_at", null);
              return quote;
            },
            tenant.tenantId());
    return ResponseEntity.ok(quotes);
  }

  @GetMapping("/branches")
  public ResponseEntity<?> listBranches(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    List<Map<String, Object>> branches =
        jdbc.query(
            """
                SELECT branch_id, name, slug, title, description, pickup_address,
                       pickup_neighborhood, pickup_city, pickup_state, pickup_cep,
                       pickup_notes, is_active, business_segment, business_segment_other,
                       specialties, key_ingredients, target_audience, target_ticket,
                       target_margin, business_tone, market_focus, inherit_matriz_segment
                FROM tenant_delivery_branches
                WHERE tenant_id = ?
                ORDER BY name
                """,
            (rs, row) -> {
              Map<String, Object> branch = new LinkedHashMap<>();
              branch.put("branch_id", rs.getObject("branch_id", UUID.class).toString());
              branch.put("name", rs.getString("name"));
              branch.put("slug", rs.getString("slug"));
              branch.put("title", rs.getString("title"));
              branch.put("description", rs.getString("description"));
              branch.put("pickup_address", rs.getString("pickup_address"));
              branch.put("pickup_neighborhood", rs.getString("pickup_neighborhood"));
              branch.put("pickup_city", rs.getString("pickup_city"));
              branch.put("pickup_state", rs.getString("pickup_state"));
              branch.put("pickup_cep", rs.getString("pickup_cep"));
              branch.put("pickup_notes", rs.getString("pickup_notes"));
              branch.put("is_active", rs.getBoolean("is_active"));
              branch.put("business_segment", rs.getString("business_segment"));
              branch.put("business_segment_other", rs.getString("business_segment_other"));
              branch.put("specialties", rs.getString("specialties"));
              branch.put("key_ingredients", rs.getString("key_ingredients"));
              branch.put("target_audience", rs.getString("target_audience"));
              branch.put("target_ticket", rs.getString("target_ticket"));
              branch.put("target_margin", rs.getString("target_margin"));
              branch.put("business_tone", rs.getString("business_tone"));
              branch.put("market_focus", rs.getString("market_focus"));
              branch.put("inherit_matriz_segment", rs.getObject("inherit_matriz_segment") != null ? rs.getBoolean("inherit_matriz_segment") : true);
              return branch;
            },
            tenant.tenantId());
    return ResponseEntity.ok(branches);
  }

  @PostMapping("/branches")
  public ResponseEntity<?> saveBranch(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    String name = textValue(body.get("name"));
    String slug = textValue(body.get("slug")).toLowerCase(Locale.ROOT);
    String title = textValue(body.get("title"));
    String description = textValue(body.get("description"));
    String pickupAddress = textValue(body.get("pickup_address"));
    String pickupNeighborhood = textValue(body.get("pickup_neighborhood"));
    String pickupCity = textValue(body.get("pickup_city"));
    String pickupState = textValue(body.get("pickup_state")).toUpperCase(Locale.ROOT);
    String pickupCep = textValue(body.get("pickup_cep"));
    String pickupNotes = textValue(body.get("pickup_notes"));
    String businessSegment = textValue(body.get("business_segment"));
    String businessSegmentOther = textValue(body.get("business_segment_other"));
    String specialties = textValue(body.get("specialties"));
    String keyIngredients = textValue(body.get("key_ingredients"));
    String targetAudience = textValue(body.get("target_audience"));
    String targetTicket = textValue(body.get("target_ticket"));
    String targetMargin = textValue(body.get("target_margin"));
    String businessTone = textValue(body.get("business_tone"));
    String marketFocus = textValue(body.get("market_focus"));
    boolean inheritMatrizSegment = body.get("inherit_matriz_segment") instanceof Boolean b ? b : true;

    String rawBranchId = textValue(body.get("branch_id"));
    UUID existingBranchId = null;
    if (!rawBranchId.isBlank()) {
      try {
        existingBranchId = UUID.fromString(rawBranchId);
      } catch (IllegalArgumentException ignored) {
      }
    }

    if (name.isBlank()
        || name.length() > 120
        || title.isBlank()
        || title.length() > 120
        || description.length() > 500
        || pickupAddress.length() > 255
        || pickupNeighborhood.length() > 100
        || pickupCity.length() > 100
        || !pickupState.isBlank() && !pickupState.matches("[A-Z]{2}")
        || pickupCep.length() > 10
        || pickupNotes.length() > 500
        || !slug.matches("[a-z0-9]+(?:-[a-z0-9]+)*")
        || slug.length() > 80) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Confira o nome, endereço e slug público da filial."));
    }

    Boolean slugInUse =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                    SELECT 1 FROM tenant_delivery_public_menus WHERE slug = ?
                    UNION ALL
                    SELECT 1 FROM tenant_delivery_category_configs WHERE custom_public_slug = ?
                    UNION ALL
                    SELECT 1 FROM tenant_delivery_branches WHERE slug = ? AND (?::uuid IS NULL OR branch_id != ?)
                )
                """,
            Boolean.class,
            slug,
            slug,
            slug,
            existingBranchId,
            existingBranchId);
    if (Boolean.TRUE.equals(slugInUse)) {
      return ResponseEntity.status(HttpStatus.CONFLICT)
          .body(
              Map.of("message", "Este endereço público já está sendo usado. Escolha outro slug."));
    }

    UUID branchId = existingBranchId != null ? existingBranchId : UUID.randomUUID();
    try {
      if (existingBranchId != null) {
        jdbc.update(
            """
                UPDATE tenant_delivery_branches
                SET name = ?, slug = ?, title = ?, description = ?, pickup_address = ?,
                    pickup_neighborhood = ?, pickup_city = ?, pickup_state = ?, pickup_cep = ?,
                    pickup_notes = ?, business_segment = ?, business_segment_other = ?,
                    specialties = ?, key_ingredients = ?, target_audience = ?, target_ticket = ?,
                    target_margin = ?, business_tone = ?, market_focus = ?,
                    inherit_matriz_segment = ?, updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND branch_id = ?
                """,
            name,
            slug,
            title,
            description,
            pickupAddress,
            pickupNeighborhood,
            pickupCity,
            pickupState,
            pickupCep,
            pickupNotes,
            businessSegment,
            businessSegmentOther,
            specialties,
            keyIngredients,
            targetAudience,
            targetTicket,
            targetMargin,
            businessTone,
            marketFocus,
            inheritMatrizSegment,
            tenant.tenantId(),
            existingBranchId);
      } else {
        jdbc.update(
            """
                INSERT INTO tenant_delivery_branches
                    (branch_id, tenant_id, name, slug, title, description, pickup_address,
                     pickup_neighborhood, pickup_city, pickup_state, pickup_cep, pickup_notes,
                     business_segment, business_segment_other, specialties, key_ingredients,
                     target_audience, target_ticket, target_margin, business_tone,
                     market_focus, inherit_matriz_segment)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
            branchId,
            tenant.tenantId(),
            name,
            slug,
            title,
            description,
            pickupAddress,
            pickupNeighborhood,
            pickupCity,
            pickupState,
            pickupCep,
            pickupNotes,
            businessSegment,
            businessSegmentOther,
            specialties,
            keyIngredients,
            targetAudience,
            targetTicket,
            targetMargin,
            businessTone,
            marketFocus,
            inheritMatrizSegment);
      }
    } catch (org.springframework.dao.DuplicateKeyException exception) {
      return ResponseEntity.status(HttpStatus.CONFLICT)
          .body(Map.of("message", "Já existe uma filial com esse nome ou endereço público."));
    }

    Map<String, Object> response = new LinkedHashMap<>();
    response.put("branch_id", branchId.toString());
    response.put("name", name);
    response.put("slug", slug);
    response.put("title", title);
    response.put("description", description);
    response.put("pickup_address", pickupAddress);
    response.put("pickup_neighborhood", pickupNeighborhood);
    response.put("pickup_city", pickupCity);
    response.put("pickup_state", pickupState);
    response.put("pickup_cep", pickupCep);
    response.put("pickup_notes", pickupNotes);
    response.put("is_active", true);
    response.put("business_segment", businessSegment);
    response.put("business_segment_other", businessSegmentOther);
    response.put("specialties", specialties);
    response.put("key_ingredients", keyIngredients);
    response.put("target_audience", targetAudience);
    response.put("target_ticket", targetTicket);
    response.put("target_margin", targetMargin);
    response.put("business_tone", businessTone);
    response.put("market_focus", marketFocus);
    response.put("inherit_matriz_segment", inheritMatrizSegment);

    return ResponseEntity.status(existingBranchId != null ? HttpStatus.OK : HttpStatus.CREATED)
        .body(response);
  }

  @GetMapping("/catalog")
  public ResponseEntity<?> listCatalog(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    List<Map<String, Object>> items =
        jdbc.query(
            """
                SELECT item_id, name, description, category, subcategory, branch_id, price, available,
                       image_media_id, exclusive_to_branch, target_platforms, created_at, updated_at
                FROM tenant_delivery_catalog_items
                WHERE tenant_id = ?
                ORDER BY category, subcategory, name
                """,
            (rs, row) -> {
              Map<String, Object> item = new LinkedHashMap<>();
              item.put("id", rs.getObject("item_id", UUID.class).toString());
              item.put("name", rs.getString("name"));
              item.put("description", rs.getString("description"));
              item.put("category", rs.getString("category"));
              item.put(
                  "subcategory",
                  rs.getString("subcategory") == null ? "" : rs.getString("subcategory"));
              UUID branchId = rs.getObject("branch_id", UUID.class);
              item.put("branch_id", branchId == null ? null : branchId.toString());
              item.put("price", rs.getBigDecimal("price"));
              item.put("available", rs.getBoolean("available"));
              item.put("exclusive_to_branch", rs.getBoolean("exclusive_to_branch"));
              UUID imageId = rs.getObject("image_media_id", UUID.class);
              item.put("image_media_id", imageId == null ? null : imageId.toString());

              String rawTargets = rs.getString("target_platforms");
              List<?> targets = List.of();
              if (rawTargets != null && !rawTargets.isBlank()) {
                try {
                  targets = objectMapper.readValue(rawTargets, List.class);
                } catch (Exception ignored) {
                }
              }
              item.put("target_platforms", targets);

              item.put("created_at", rs.getTimestamp("created_at").toInstant().toEpochMilli());
              item.put("updated_at", rs.getTimestamp("updated_at").toInstant().toEpochMilli());
              return item;
            },
            tenant.tenantId());
    return ResponseEntity.ok(items);
  }

  @PostMapping("/catalog")
  public ResponseEntity<?> saveCatalogItem(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    String name = String.valueOf(body.getOrDefault("name", "")).trim();
    String description = String.valueOf(body.getOrDefault("description", "")).trim();
    String category = String.valueOf(body.getOrDefault("category", "Geral")).trim();
    String subcategory = String.valueOf(body.getOrDefault("subcategory", "")).trim();
    boolean exclusiveToBranch = Boolean.TRUE.equals(body.get("exclusive_to_branch"));
    UUID branchId = null;
    Object rawBranchId = body.get("branch_id");
    if (rawBranchId instanceof String branchIdValue && !branchIdValue.isBlank()) {
      try {
        branchId = UUID.fromString(branchIdValue);
      } catch (IllegalArgumentException exception) {
        return ResponseEntity.badRequest().body(Map.of("message", "Filial do produto inválida."));
      }
      Boolean branchBelongsToTenant =
          jdbc.queryForObject(
              """
                    SELECT EXISTS (
                        SELECT 1 FROM tenant_delivery_branches
                        WHERE tenant_id = ? AND branch_id = ? AND is_active = TRUE
                    )
                    """,
              Boolean.class,
              tenant.tenantId(),
              branchId);
      if (!Boolean.TRUE.equals(branchBelongsToTenant)) {
        return ResponseEntity.badRequest()
            .body(
                Map.of(
                    "message",
                    "A filial selecionada não pertence a este negócio ou está inativa."));
      }
    }

    if (name.isBlank()
        || name.length() > 160
        || description.length() > 1000
        || category.isBlank()
        || category.length() > 80
        || subcategory.length() > 80) {
      return ResponseEntity.badRequest()
          .body(
              Map.of(
                  "message",
                  "Nome e categoria são obrigatórios; limites: nome (até 160), categoria e subcategoria (até 80) e descrição (até 1000)."));
    }

    BigDecimal price;
    try {
      price = new BigDecimal(String.valueOf(body.get("price")));
      if (price.scale() > 2
          || price.signum() <= 0
          || price.compareTo(new BigDecimal("99999999.99")) > 0) {
        throw new NumberFormatException("Preço fora do intervalo.");
      }
    } catch (NumberFormatException e) {
      return ResponseEntity.badRequest()
          .body(
              Map.of(
                  "message",
                  "Preço inválido. Informe um valor maior que zero e até 99.999.999,99 com no máximo duas casas decimais."));
    }
    if (!(body.get("available") instanceof Boolean available)) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Disponibilidade precisa ser booleana."));
    }
    UUID imageMediaId = null;
    Object rawImageId = body.get("image_media_id");
    if (rawImageId instanceof String imageId && !imageId.isBlank()) {
      try {
        imageMediaId = UUID.fromString(imageId);
      } catch (IllegalArgumentException e) {
        return ResponseEntity.badRequest().body(Map.of("message", "Imagem do produto inválida."));
      }
      Boolean imageBelongsToTenant =
          jdbc.queryForObject(
              """
                    SELECT EXISTS (SELECT 1 FROM tenant_delivery_menu_media WHERE tenant_id = ? AND media_id = ?)
                    """,
              Boolean.class,
              tenant.tenantId(),
              imageMediaId);
      if (!Boolean.TRUE.equals(imageBelongsToTenant)) {
        return ResponseEntity.badRequest()
            .body(Map.of("message", "A imagem não pertence a este negócio."));
      }
    }

    UUID itemId;
    try {
      Object rawId = body.get("id");
      itemId =
          rawId == null || String.valueOf(rawId).isBlank()
              ? UUID.randomUUID()
              : UUID.fromString(String.valueOf(rawId));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", "Identificador de item inválido."));
    }

    // Plataformas alvo para publicação
    List<String> targetPlatforms = new ArrayList<>();
    Object rawTargets = body.get("target_platforms");
    if (rawTargets instanceof List<?> list) {
      for (Object item : list) {
        if (item != null && !String.valueOf(item).isBlank()) {
          targetPlatforms.add(String.valueOf(item).trim().toUpperCase());
        }
      }
    }
    if (!(rawTargets instanceof List<?>)) {
      targetPlatforms = List.of("IFOOD", "99FOOD", "RAPPI", "UBER_EATS", "KEETA");
    }
    String targetPlatformsJson = writeJson(targetPlatforms);

    jdbc.update(
        """
                INSERT INTO tenant_delivery_catalog_items
                    (tenant_id, item_id, name, description, category, subcategory, branch_id, exclusive_to_branch, price, available, image_media_id, target_platforms, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, CURRENT_TIMESTAMP)
                ON CONFLICT (tenant_id, item_id) DO UPDATE SET
                    name = EXCLUDED.name,
                    description = EXCLUDED.description,
                    category = EXCLUDED.category,
                    subcategory = EXCLUDED.subcategory,
                    branch_id = EXCLUDED.branch_id,
                    exclusive_to_branch = EXCLUDED.exclusive_to_branch,
                    price = EXCLUDED.price,
                    available = EXCLUDED.available,
                    image_media_id = EXCLUDED.image_media_id,
                    target_platforms = EXCLUDED.target_platforms,
                    updated_at = CURRENT_TIMESTAMP
                """,
        tenant.tenantId(),
        itemId,
        name,
        description,
        category,
        subcategory,
        branchId,
        exclusiveToBranch,
        price,
        available,
        imageMediaId,
        targetPlatformsJson);

    // Replicação automática para o RAG no Banco e Elasticsearch
    syncAndRagService.replicateProductToRag(
        tenant.tenantId(), itemId, name, description, category, price, available);

    // A gravação local é independente; publica somente nas plataformas selecionadas
    String syncNotice =
        "Produto salvo no catálogo local; nenhuma integração está configurada para sincronização.";
    try {
      Map<String, Object> publishRes =
          syncAndRagService.publishCatalogAfterLocalEdit(tenant.tenantId(), targetPlatforms);
      int total = ((Number) publishRes.getOrDefault("total_platforms", 0)).intValue();
      int synced = ((Number) publishRes.getOrDefault("synced_platforms", 0)).intValue();
      if (total == 0) {
        syncNotice =
            "Produto salvo localmente (nenhuma das plataformas selecionadas possui integração ativa no momento).";
      } else if (synced == total) {
        syncNotice = "Produto salvo e sincronizado em " + synced + " plataforma(s) selecionada(s).";
      } else {
        Map<?, ?> details = (Map<?, ?>) publishRes.getOrDefault("platform_details", Map.of());
        List<String> incompletePlatforms =
            details.entrySet().stream()
                .filter(
                    entry ->
                        !"SUCCESS"
                            .equals(String.valueOf(((Map<?, ?>) entry.getValue()).get("status"))))
                .map(entry -> String.valueOf(entry.getKey()))
                .toList();
        syncNotice =
            "Produto salvo localmente; sincronização parcial ("
                + synced
                + "/"
                + total
                + "). "
                + "Verifique: "
                + String.join(", ", incompletePlatforms)
                + ".";
      }
    } catch (RuntimeException exception) {
      syncNotice =
          "Produto salvo localmente, mas a sincronização automática falhou: "
              + exception.getMessage();
    }
    return ResponseEntity.ok(
        Map.ofEntries(
            Map.entry("id", itemId.toString()),
            Map.entry("name", name),
            Map.entry("description", description),
            Map.entry("category", category),
            Map.entry("subcategory", subcategory),
            Map.entry("branch_id", branchId == null ? "" : branchId.toString()),
            Map.entry("exclusive_to_branch", exclusiveToBranch),
            Map.entry("price", price),
            Map.entry("available", available),
            Map.entry("target_platforms", targetPlatforms),
            Map.entry("image_media_id", imageMediaId == null ? "" : imageMediaId.toString()),
            Map.entry("sync_notice", syncNotice)));
  }

  // ────────────────────────────────────────────────────────────────────────────
  // GESTÃO DE CATEGORIAS / FILIAIS: AUTENTICAÇÃO, SUBCATEGORIAS & PÁGINAS PÚBLICAS
  // ────────────────────────────────────────────────────────────────────────────
  @GetMapping("/categories/configs")
  public ResponseEntity<?> listCategoryConfigs(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    List<Map<String, Object>> configs =
        jdbc.query(
            """
                SELECT category, pickup_address, pickup_neighborhood, pickup_city,
                       pickup_state, pickup_cep, pickup_notes, custom_public_slug,
                       page_title, page_description, is_active, access_key, access_secret,
                       manager_name, manager_email, is_authenticated, publish_only_authenticated,
                       allowed_subcategories, updated_at
                FROM tenant_delivery_category_configs
                WHERE tenant_id = ?
                ORDER BY category
                """,
            (rs, row) -> {
              Map<String, Object> c = new LinkedHashMap<>();
              c.put("category", rs.getString("category"));
              c.put("pickup_address", rs.getString("pickup_address"));
              c.put("pickup_neighborhood", rs.getString("pickup_neighborhood"));
              c.put("pickup_city", rs.getString("pickup_city"));
              c.put("pickup_state", rs.getString("pickup_state"));
              c.put("pickup_cep", rs.getString("pickup_cep"));
              c.put("pickup_notes", rs.getString("pickup_notes"));
              c.put("custom_public_slug", rs.getString("custom_public_slug"));
              c.put("page_title", rs.getString("page_title"));
              c.put("page_description", rs.getString("page_description"));
              c.put("is_active", rs.getBoolean("is_active"));

              // Dados de autenticação da filial
              c.put(
                  "access_key",
                  rs.getString("access_key") == null ? "" : rs.getString("access_key"));
              c.put(
                  "access_secret",
                  rs.getString("access_secret") == null ? "" : rs.getString("access_secret"));
              c.put(
                  "manager_name",
                  rs.getString("manager_name") == null ? "" : rs.getString("manager_name"));
              c.put(
                  "manager_email",
                  rs.getString("manager_email") == null ? "" : rs.getString("manager_email"));
              c.put("is_authenticated", rs.getBoolean("is_authenticated"));
              c.put("publish_only_authenticated", rs.getBoolean("publish_only_authenticated"));

              String rawSubcats = rs.getString("allowed_subcategories");
              List<?> subcats = List.of();
              if (rawSubcats != null && !rawSubcats.isBlank()) {
                try {
                  subcats = objectMapper.readValue(rawSubcats, List.class);
                } catch (Exception ignored) {
                }
              }
              c.put("allowed_subcategories", subcats);

              c.put("updated_at", rs.getTimestamp("updated_at").toInstant().toEpochMilli());
              return c;
            },
            tenant.tenantId());
    return ResponseEntity.ok(configs);
  }

  @PostMapping("/categories/configs")
  public ResponseEntity<?> saveCategoryConfig(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    String category = String.valueOf(body.getOrDefault("category", "")).trim();
    if (category.isBlank() || category.length() > 80) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Nome da categoria inválido ou não informado."));
    }
    String pickupAddress = String.valueOf(body.getOrDefault("pickup_address", "")).trim();
    String pickupNeighborhood = String.valueOf(body.getOrDefault("pickup_neighborhood", "")).trim();
    String pickupCity = String.valueOf(body.getOrDefault("pickup_city", "")).trim();
    String pickupState = String.valueOf(body.getOrDefault("pickup_state", "")).trim().toUpperCase();
    String pickupCep = String.valueOf(body.getOrDefault("pickup_cep", "")).trim();
    String pickupNotes = String.valueOf(body.getOrDefault("pickup_notes", "")).trim();
    String customPublicSlug =
        String.valueOf(body.getOrDefault("custom_public_slug", "")).trim().toLowerCase(Locale.ROOT);
    if (customPublicSlug.isBlank()) customPublicSlug = null;
    String pageTitle = String.valueOf(body.getOrDefault("page_title", "")).trim();
    if (pageTitle.isBlank()) pageTitle = null;
    String pageDescription = String.valueOf(body.getOrDefault("page_description", "")).trim();
    if (pageDescription.isBlank()) pageDescription = null;
    boolean isActive = !Boolean.FALSE.equals(body.get("is_active"));

    // Autenticação da filial
    String accessKey = String.valueOf(body.getOrDefault("access_key", "")).trim();
    String accessSecret = String.valueOf(body.getOrDefault("access_secret", "")).trim();
    String managerName = String.valueOf(body.getOrDefault("manager_name", "")).trim();
    String managerEmail = String.valueOf(body.getOrDefault("manager_email", "")).trim();
    boolean isAuthenticated =
        Boolean.TRUE.equals(body.get("is_authenticated"))
            || (!accessKey.isBlank() && !accessSecret.isBlank());
    boolean publishOnlyAuthenticated =
        !Boolean.FALSE.equals(body.get("publish_only_authenticated"));

    // Subcategorias exclusivas
    List<String> subcategories = new ArrayList<>();
    Object rawSubcats = body.get("allowed_subcategories");
    if (rawSubcats instanceof List<?> list) {
      for (Object item : list) {
        if (item != null && !String.valueOf(item).isBlank()) {
          subcategories.add(String.valueOf(item).trim());
        }
      }
    }
    String subcategoriesJson;
    try {
      subcategoriesJson = objectMapper.writeValueAsString(subcategories);
    } catch (Exception e) {
      subcategoriesJson = "[]";
    }

    jdbc.update(
        """
                INSERT INTO tenant_delivery_category_configs
                    (tenant_id, category, pickup_address, pickup_neighborhood, pickup_city,
                     pickup_state, pickup_cep, pickup_notes, custom_public_slug,
                     page_title, page_description, is_active, access_key, access_secret,
                     manager_name, manager_email, is_authenticated, publish_only_authenticated,
                     allowed_subcategories, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, CURRENT_TIMESTAMP)
                ON CONFLICT (tenant_id, category) DO UPDATE SET
                    pickup_address = EXCLUDED.pickup_address,
                    pickup_neighborhood = EXCLUDED.pickup_neighborhood,
                    pickup_city = EXCLUDED.pickup_city,
                    pickup_state = EXCLUDED.pickup_state,
                    pickup_cep = EXCLUDED.pickup_cep,
                    pickup_notes = EXCLUDED.pickup_notes,
                    custom_public_slug = EXCLUDED.custom_public_slug,
                    page_title = EXCLUDED.page_title,
                    page_description = EXCLUDED.page_description,
                    is_active = EXCLUDED.is_active,
                    access_key = EXCLUDED.access_key,
                    access_secret = EXCLUDED.access_secret,
                    manager_name = EXCLUDED.manager_name,
                    manager_email = EXCLUDED.manager_email,
                    is_authenticated = EXCLUDED.is_authenticated,
                    publish_only_authenticated = EXCLUDED.publish_only_authenticated,
                    allowed_subcategories = EXCLUDED.allowed_subcategories,
                    updated_at = CURRENT_TIMESTAMP
                """,
        tenant.tenantId(),
        category,
        pickupAddress,
        pickupNeighborhood,
        pickupCity,
        pickupState,
        pickupCep,
        pickupNotes,
        customPublicSlug,
        pageTitle,
        pageDescription,
        isActive,
        accessKey,
        accessSecret,
        managerName,
        managerEmail,
        isAuthenticated,
        publishOnlyAuthenticated,
        subcategoriesJson);

    return ResponseEntity.ok(
        Map.of(
            "status",
            "SAVED",
            "category",
            category,
            "is_authenticated",
            isAuthenticated,
            "message",
            "Configuração de filial, subcategorias e autenticação da categoria salva com sucesso."));
  }

  @PostMapping("/categories/authenticate")
  public ResponseEntity<?> authenticateBranchCategory(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    String category = String.valueOf(body.getOrDefault("category", "")).trim();
    String accessKey = String.valueOf(body.getOrDefault("access_key", "")).trim();
    String accessSecret = String.valueOf(body.getOrDefault("access_secret", "")).trim();

    if (category.isBlank() || accessKey.isBlank() || accessSecret.isBlank()) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Categoria, Chave de Acesso e Segredo são obrigatórios."));
    }

    List<Map<String, Object>> rows =
        jdbc.query(
            """
                SELECT access_key, access_secret FROM tenant_delivery_category_configs
                WHERE tenant_id = ? AND category = ?
                """,
            (rs, row) ->
                Map.of(
                    "key", rs.getString("access_key") == null ? "" : rs.getString("access_key"),
                    "secret",
                        rs.getString("access_secret") == null ? "" : rs.getString("access_secret")),
            tenant.tenantId(),
            category);

    if (rows.isEmpty()
        || !accessKey.equals(rows.getFirst().get("key"))
        || !accessSecret.equals(rows.getFirst().get("secret"))) {
      return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
          .body(Map.of("message", "Credenciais da filial incorretas para esta categoria."));
    }

    jdbc.update(
        """
                UPDATE tenant_delivery_category_configs
                SET is_authenticated = TRUE, updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND category = ?
                """,
        tenant.tenantId(),
        category);

    return ResponseEntity.ok(
        Map.of(
            "status", "AUTHENTICATED",
            "category", category,
            "message",
                "Filial autenticada com sucesso! O menu público desta filial agora pode ser publicado."));
  }

  @DeleteMapping("/catalog/{itemId}")
  public ResponseEntity<?> deleteCatalogItem(
      @PathVariable UUID itemId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    int deleted =
        jdbc.update(
            """
                DELETE FROM tenant_delivery_catalog_items
                WHERE tenant_id = ? AND item_id = ?
                """,
            tenant.tenantId(),
            itemId);
    if (deleted == 0) {
      return ResponseEntity.status(HttpStatus.NOT_FOUND)
          .body(Map.of("message", "Item não encontrado neste negócio."));
    }
    return ResponseEntity.noContent().build();
  }

  // ────────────────────────────────────────────────────────────────────────────
  // 4. SINCRONIZAÇÃO DE CATÁLOGO & AGENTE n8n DE PEDIDOS
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/platforms/{platform}/sync-catalog")
  public ResponseEntity<?> syncCatalog(
      @PathVariable String platform,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody(required = false) Map<String, Object> catalogPayload) {
    String p = platform.toUpperCase().trim();
    Boolean configured =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                    SELECT 1 FROM tenant_delivery_integrations WHERE tenant_id = ? AND platform = ?
                )
                """,
            Boolean.class,
            tenant.tenantId(),
            p);
    if (!Boolean.TRUE.equals(configured)) {
      return ResponseEntity.status(HttpStatus.NOT_FOUND)
          .body(Map.of("message", "Configure a integração antes de iniciar a sincronização."));
    }
    try {
      return ResponseEntity.ok(adapterRegistry.syncCatalog(p, tenant.tenantId()));
    } catch (UnsupportedOperationException exception) {
      return ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED)
          .body(
              Map.of(
                  "status", "NOT_IMPLEMENTED",
                  "message", "A sincronização ainda não está disponível para esta integração."));
    } catch (IllegalArgumentException exception) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Revise os dados enviados para sincronização."));
    } catch (IllegalStateException exception) {
      return ResponseEntity.status(HttpStatus.CONFLICT)
          .body(Map.of("message", "A integração precisa de autorização antes da sincronização."));
    } catch (RuntimeException exception) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
          .body(Map.of("message", "Não foi possível concluir a sincronização."));
    }
  }

  @PostMapping("/ifood/authorization/centralized")
  public ResponseEntity<?> authenticateIfoodCentralized(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    try {
      return ResponseEntity.ok(ifood.authenticateCentralized(tenant.tenantId()));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (IfoodIntegrationService.IfoodApiException e) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    } catch (IllegalStateException e) {
      return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
    }
  }

  @PostMapping("/ifood/authorization/start")
  public ResponseEntity<?> startIfoodAuthorization(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    try {
      return ResponseEntity.ok(ifood.startAuthorization(tenant.tenantId()));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (IfoodIntegrationService.IfoodApiException e) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    } catch (IllegalStateException e) {
      return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
    }
  }

  @PostMapping("/ifood/authorization/complete")
  public ResponseEntity<?> completeIfoodAuthorization(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    try {
      return ResponseEntity.ok(
          ifood.completeAuthorization(
              tenant.tenantId(), String.valueOf(body.getOrDefault("authorization_code", ""))));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (IfoodIntegrationService.IfoodApiException e) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    } catch (IllegalStateException e) {
      return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
    }
  }

  @PostMapping("/ifood/test")
  public ResponseEntity<?> testIfoodConnection(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    try {
      return ResponseEntity.ok(ifood.testConnection(tenant.tenantId()));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (IfoodIntegrationService.IfoodApiException e) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    } catch (IllegalStateException e) {
      return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
    }
  }

  @GetMapping("/ifood/categories")
  public ResponseEntity<?> listIfoodCategories(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    try {
      return ResponseEntity.ok(ifood.listCategories(tenant.tenantId()));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (IfoodIntegrationService.IfoodApiException e) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    } catch (IllegalStateException e) {
      return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
    }
  }

  @PostMapping("/ifood/import-catalog")
  public ResponseEntity<?> importIfoodCatalog(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    try {
      return ResponseEntity.ok(ifood.importCatalog(tenant.tenantId()));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (IfoodIntegrationService.IfoodApiException e) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    } catch (IllegalStateException e) {
      return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
    }
  }

  @GetMapping("/ifood/merchants")
  public ResponseEntity<?> listIfoodMerchants(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    try {
      return ResponseEntity.ok(ifood.listAuthorizedMerchants(tenant.tenantId()));
    } catch (IfoodIntegrationService.IfoodApiException e) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    } catch (IllegalStateException e) {
      return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
    }
  }

  @PostMapping("/ifood/merchant")
  public ResponseEntity<?> selectIfoodMerchant(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    try {
      String merchantId = String.valueOf(body.getOrDefault("merchant_id", "")).trim();
      ifood.selectMerchant(tenant.tenantId(), merchantId);
      return ResponseEntity.ok(Map.of("status", "AUTHORIZED", "merchant_id", merchantId));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (IfoodIntegrationService.IfoodApiException e) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    } catch (IllegalStateException e) {
      return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
    }
  }

  // ────────────────────────────────────────────────────────────────────────────
  // WEBHOOK iFood COM IDEMPOTENCY
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/ifood/webhook")
  @Transactional
  public ResponseEntity<?> ifoodWebhook(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
      @RequestHeader(value = "X-Idempotency-Key", required = false) String xIdempotencyKey,
      @RequestHeader(value = "X-Event-Type", required = false) String eventTypeHeader,
      @RequestBody JsonNode payload) {

    String tenantId = tenant.tenantId();
    String key = idempotencyKey != null ? idempotencyKey : xIdempotencyKey;
    if (key == null || key.isBlank()) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Header Idempotency-Key ou X-Idempotency-Key é obrigatório."));
    }

    String eventType = eventTypeHeader != null ? eventTypeHeader : "UNKNOWN";
    // Tenta extrair do payload se não veio no header
    if ("UNKNOWN".equals(eventType)) {
      eventType = payload.path("event").asText("");
      if (eventType.isBlank()) eventType = payload.path("eventType").asText("");
      if (eventType.isBlank()) eventType = payload.path("type").asText("");
    }

    try {
      var result = ifood.processWebhook(tenantId, key, eventType, payload);
      if (!result.success() && result.message().startsWith("DUPLICATE")) {
        return ResponseEntity.ok(
            Map.of(
                "status", "DUPLICATE",
                "idempotency_key", result.idempotencyKey(),
                "message", "Webhook duplicado ignorado"));
      }
      return ResponseEntity.ok(
          Map.of(
              "status", "PROCESSED",
              "idempotency_key", result.idempotencyKey(),
              "message", result.message()));
    } catch (IfoodIntegrationService.IfoodApiException e) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (Exception e) {
      return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
          .body(Map.of("message", "Erro interno ao processar webhook: " + e.getMessage()));
    }
  }

  @GetMapping("/ifood/webhook/history")
  public ResponseEntity<?> getWebhookHistory(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "50") int size) {
    if (page < 0 || size < 1 || size > 200) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Parâmetros de paginação inválidos."));
    }
    List<Map<String, Object>> events =
        jdbc.query(
            """
                SELECT id, idempotency_key, event_type, payload, received_at,
                       processed_at, success, error_message
                FROM tenant_delivery_webhook_events
                WHERE tenant_id = ?
                ORDER BY received_at DESC LIMIT ? OFFSET ?
                """,
            (rs, row) -> {
              Map<String, Object> event = new LinkedHashMap<>();
              event.put("id", rs.getObject("id", UUID.class).toString());
              event.put("idempotency_key", rs.getString("idempotency_key"));
              event.put("event_type", rs.getString("event_type"));
              event.put("received_at", rs.getTimestamp("received_at").toInstant().toEpochMilli());
              event.put(
                  "processed_at",
                  rs.getTimestamp("processed_at") != null
                      ? rs.getTimestamp("processed_at").toInstant().toEpochMilli()
                      : null);
              event.put("success", rs.getObject("success", Boolean.class));
              event.put("error_message", rs.getString("error_message"));
              return event;
            },
            tenant.tenantId(),
            size,
            (long) page * size);
    return ResponseEntity.ok(events);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // WEBHOOK Uber Eats COM IDEMPOTENCY
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/uber-eats/webhook")
  @Transactional
  public ResponseEntity<?> uberEatsWebhook(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
      @RequestHeader(value = "X-Idempotency-Key", required = false) String xIdempotencyKey,
      @RequestHeader(value = "X-Event-Type", required = false) String eventTypeHeader,
      @RequestBody JsonNode payload) {

    String tenantId = tenant.tenantId();
    String key = idempotencyKey != null ? idempotencyKey : xIdempotencyKey;
    if (key == null || key.isBlank()) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Header Idempotency-Key ou X-Idempotency-Key é obrigatório."));
    }

    String eventType = eventTypeHeader != null ? eventTypeHeader : "UNKNOWN";
    // Tenta extrair do payload se não veio no header
    if ("UNKNOWN".equals(eventType)) {
      eventType = payload.path("event").asText("");
      if (eventType.isBlank()) eventType = payload.path("eventType").asText("");
      if (eventType.isBlank()) eventType = payload.path("type").asText("");
    }

    try {
      boolean processed = uberEats.processWebhook(tenantId, key, eventType, payload);
      if (!processed) {
        return ResponseEntity.ok(
            Map.of(
                "status", "DUPLICATE",
                "idempotency_key", key,
                "message", "Webhook duplicado ignorado"));
      }
      return ResponseEntity.ok(
          Map.of(
              "status", "PROCESSED",
              "idempotency_key", key,
              "message", "Webhook Uber Eats processado com sucesso."));
    } catch (UberEatsIntegrationService.UberEatsApiException e) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (Exception e) {
      return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
          .body(Map.of("message", "Erro interno ao processar webhook: " + e.getMessage()));
    }
  }

  @GetMapping("/uber-eats/webhook/history")
  public ResponseEntity<?> getUberEatsWebhookHistory(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "50") int size) {
    if (page < 0 || size < 1 || size > 200) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Parâmetros de paginação inválidos."));
    }
    List<Map<String, Object>> events =
        jdbc.query(
            """
                SELECT id, idempotency_key, event_type, payload, received_at,
                       processed_at, success, error_message
                FROM tenant_delivery_webhook_events
                WHERE tenant_id = ?
                ORDER BY received_at DESC LIMIT ? OFFSET ?
                """,
            (rs, row) -> {
              Map<String, Object> event = new LinkedHashMap<>();
              event.put("id", rs.getObject("id", UUID.class).toString());
              event.put("idempotency_key", rs.getString("idempotency_key"));
              event.put("event_type", rs.getString("event_type"));
              event.put("received_at", rs.getTimestamp("received_at").toInstant().toEpochMilli());
              event.put(
                  "processed_at",
                  rs.getTimestamp("processed_at") != null
                      ? rs.getTimestamp("processed_at").toInstant().toEpochMilli()
                      : null);
              event.put("success", rs.getObject("success", Boolean.class));
              event.put("error_message", rs.getString("error_message"));
              return event;
            },
            tenant.tenantId(),
            size,
            (long) page * size);
    return ResponseEntity.ok(events);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // WEBHOOK 99Food COM IDEMPOTENCY
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/99food/webhook")
  @Transactional
  public ResponseEntity<?> ninetyNineFoodWebhook(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
      @RequestHeader(value = "X-Idempotency-Key", required = false) String xIdempotencyKey,
      @RequestHeader(value = "X-Event-Type", required = false) String eventTypeHeader,
      @RequestBody JsonNode payload) {

    String tenantId = tenant.tenantId();
    String key = idempotencyKey != null ? idempotencyKey : xIdempotencyKey;
    if (key == null || key.isBlank()) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Header Idempotency-Key ou X-Idempotency-Key é obrigatório."));
    }

    String eventType = eventTypeHeader != null ? eventTypeHeader : "UNKNOWN";
    if ("UNKNOWN".equals(eventType)) {
      eventType = payload.path("event").asText("");
      if (eventType.isBlank()) eventType = payload.path("eventType").asText("");
      if (eventType.isBlank()) eventType = payload.path("type").asText("");
    }

    try {
      var result = ninetyNineFood.processWebhook(tenantId, key, eventType, payload);
      if (!result.success()) {
        return ResponseEntity.ok(
            Map.of(
                "status", "DUPLICATE",
                "idempotency_key", result.idempotencyKey(),
                "message", "Webhook duplicado ignorado"));
      }
      return ResponseEntity.ok(
          Map.of(
              "status", "PROCESSED",
              "idempotency_key", result.idempotencyKey(),
              "message", "Webhook 99Food processado com sucesso."));
    } catch (NinetyNineFoodIntegrationService.NinetyNineFoodApiException e) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (Exception e) {
      return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
          .body(Map.of("message", "Erro interno ao processar webhook: " + e.getMessage()));
    }
  }

  @GetMapping("/99food/webhook/history")
  public ResponseEntity<?> getNinetyNineFoodWebhookHistory(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "50") int size) {
    if (page < 0 || size < 1 || size > 200) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Parâmetros de paginação inválidos."));
    }
    List<Map<String, Object>> events =
        jdbc.query(
            """
                SELECT id, idempotency_key, event_type, payload, received_at,
                       processed_at, success, error_message
                FROM tenant_delivery_webhook_events
                WHERE tenant_id = ?
                ORDER BY received_at DESC LIMIT ? OFFSET ?
                """,
            (rs, row) -> {
              Map<String, Object> event = new LinkedHashMap<>();
              event.put("id", rs.getObject("id", UUID.class).toString());
              event.put("idempotency_key", rs.getString("idempotency_key"));
              event.put("event_type", rs.getString("event_type"));
              event.put("received_at", rs.getTimestamp("received_at").toInstant().toEpochMilli());
              event.put(
                  "processed_at",
                  rs.getTimestamp("processed_at") != null
                      ? rs.getTimestamp("processed_at").toInstant().toEpochMilli()
                      : null);
              event.put("success", rs.getObject("success", Boolean.class));
              event.put("error_message", rs.getString("error_message"));
              return event;
            },
            tenant.tenantId(),
            size,
            (long) page * size);
    return ResponseEntity.ok(events);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // WEBHOOK Rappi COM IDEMPOTENCY
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/rappi/webhook")
  @Transactional
  public ResponseEntity<?> rappiWebhook(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
      @RequestHeader(value = "X-Idempotency-Key", required = false) String xIdempotencyKey,
      @RequestHeader(value = "X-Event-Type", required = false) String eventTypeHeader,
      @RequestBody JsonNode payload) {

    String tenantId = tenant.tenantId();
    String key = idempotencyKey != null ? idempotencyKey : xIdempotencyKey;
    if (key == null || key.isBlank()) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Header Idempotency-Key ou X-Idempotency-Key é obrigatório."));
    }

    String eventType = eventTypeHeader != null ? eventTypeHeader : "UNKNOWN";
    if ("UNKNOWN".equals(eventType)) {
      eventType = payload.path("event").asText("");
      if (eventType.isBlank()) eventType = payload.path("eventType").asText("");
      if (eventType.isBlank()) eventType = payload.path("type").asText("");
    }

    try {
      var result = rappi.processWebhook(tenantId, key, eventType, payload);
      if (!result.success()) {
        return ResponseEntity.ok(
            Map.of(
                "status", "DUPLICATE",
                "idempotency_key", result.idempotencyKey(),
                "message", "Webhook duplicado ignorado"));
      }
      return ResponseEntity.ok(
          Map.of(
              "status", "PROCESSED",
              "idempotency_key", result.idempotencyKey(),
              "message", "Webhook Rappi processado com sucesso."));
    } catch (RappiIntegrationService.RappiApiException e) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (Exception e) {
      return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
          .body(Map.of("message", "Erro interno ao processar webhook: " + e.getMessage()));
    }
  }

  @GetMapping("/rappi/webhook/history")
  public ResponseEntity<?> getRappiWebhookHistory(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "50") int size) {
    if (page < 0 || size < 1 || size > 200) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Parâmetros de paginação inválidos."));
    }
    List<Map<String, Object>> events =
        jdbc.query(
            """
                SELECT id, idempotency_key, event_type, payload, received_at,
                       processed_at, success, error_message
                FROM tenant_delivery_webhook_events
                WHERE tenant_id = ?
                ORDER BY received_at DESC LIMIT ? OFFSET ?
                """,
            (rs, row) -> {
              Map<String, Object> event = new LinkedHashMap<>();
              event.put("id", rs.getObject("id", UUID.class).toString());
              event.put("idempotency_key", rs.getString("idempotency_key"));
              event.put("event_type", rs.getString("event_type"));
              event.put("received_at", rs.getTimestamp("received_at").toInstant().toEpochMilli());
              event.put(
                  "processed_at",
                  rs.getTimestamp("processed_at") != null
                      ? rs.getTimestamp("processed_at").toInstant().toEpochMilli()
                      : null);
              event.put("success", rs.getObject("success", Boolean.class));
              event.put("error_message", rs.getString("error_message"));
              return event;
            },
            tenant.tenantId(),
            size,
            (long) page * size);
    return ResponseEntity.ok(events);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // WEBHOOK Keeta COM IDEMPOTENCY
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/keeta/webhook")
  @Transactional
  public ResponseEntity<?> keetaWebhook(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
      @RequestHeader(value = "X-Idempotency-Key", required = false) String xIdempotencyKey,
      @RequestHeader(value = "X-Event-Type", required = false) String eventTypeHeader,
      @RequestBody JsonNode payload) {

    String tenantId = tenant.tenantId();
    String key = idempotencyKey != null ? idempotencyKey : xIdempotencyKey;
    if (key == null || key.isBlank()) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Header Idempotency-Key ou X-Idempotency-Key é obrigatório."));
    }

    String eventType = eventTypeHeader != null ? eventTypeHeader : "UNKNOWN";
    if ("UNKNOWN".equals(eventType)) {
      eventType = payload.path("event").asText("");
      if (eventType.isBlank()) eventType = payload.path("eventType").asText("");
      if (eventType.isBlank()) eventType = payload.path("type").asText("");
    }

    try {
      var result = keeta.processWebhook(tenantId, key, eventType, payload);
      if (!result.success()) {
        return ResponseEntity.ok(
            Map.of(
                "status", "DUPLICATE",
                "idempotency_key", result.idempotencyKey(),
                "message", "Webhook duplicado ignorado"));
      }
      return ResponseEntity.ok(
          Map.of(
              "status", "PROCESSED",
              "idempotency_key", result.idempotencyKey(),
              "message", "Webhook Keeta processado com sucesso."));
    } catch (KeetaIntegrationService.KeetaApiException e) {
      return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (Exception e) {
      return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
          .body(Map.of("message", "Erro interno ao processar webhook: " + e.getMessage()));
    }
  }

  @GetMapping("/keeta/webhook/history")
  public ResponseEntity<?> getKeetaWebhookHistory(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "50") int size) {
    if (page < 0 || size < 1 || size > 200) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Parâmetros de paginação inválidos."));
    }
    List<Map<String, Object>> events =
        jdbc.query(
            """
                SELECT id, idempotency_key, event_type, payload, received_at,
                       processed_at, success, error_message
                FROM tenant_delivery_webhook_events
                WHERE tenant_id = ?
                ORDER BY received_at DESC LIMIT ? OFFSET ?
                """,
            (rs, row) -> {
              Map<String, Object> event = new LinkedHashMap<>();
              event.put("id", rs.getObject("id", UUID.class).toString());
              event.put("idempotency_key", rs.getString("idempotency_key"));
              event.put("event_type", rs.getString("event_type"));
              event.put("received_at", rs.getTimestamp("received_at").toInstant().toEpochMilli());
              event.put(
                  "processed_at",
                  rs.getTimestamp("processed_at") != null
                      ? rs.getTimestamp("processed_at").toInstant().toEpochMilli()
                      : null);
              event.put("success", rs.getObject("success", Boolean.class));
              event.put("error_message", rs.getString("error_message"));
              return event;
            },
            tenant.tenantId(),
            size,
            (long) page * size);
    return ResponseEntity.ok(events);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // ORDERS
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/orders")
  @Transactional
  public ResponseEntity<?> storeOrder(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> order) {
    String platform = textValue(order.get("platform")).toUpperCase(Locale.ROOT);
    String platformOrderId = textValue(order.get("platform_order_id"));
    String status = textValue(order.getOrDefault("status", "RECEIVED")).toUpperCase(Locale.ROOT);
    Timestamp archivedAt;
    try {
      archivedAt = timestampValue(order.get("archived_at"));
    } catch (IllegalArgumentException exception) {
      return ResponseEntity.badRequest().body(Map.of("message", "Data de arquivamento inválida."));
    }
    if (platform.isBlank()
        || !platform.matches("[A-Z0-9_-]{1,50}")
        || platformOrderId.isBlank()
        || platformOrderId.length() > 100) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Plataforma e identificador do pedido são obrigatórios."));
    }
    if (!Set.of(
            "RECEIVED", "ACCEPTED", "PREPARING", "READY", "DISPATCHED", "DELIVERED", "CANCELLED")
        .contains(status)) {
      return ResponseEntity.badRequest().body(Map.of("message", "Status de pedido inválido."));
    }
    if (archivedAt != null && !Set.of("DELIVERED", "CANCELLED").contains(status)) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Somente pedidos entregues ou cancelados podem ser arquivados."));
    }
    Boolean configured =
        "PUBLIC_MENU".equals(platform)
            || Boolean.TRUE.equals(
                jdbc.queryForObject(
                    """
                SELECT EXISTS (
                    SELECT 1 FROM tenant_delivery_integrations
                    WHERE tenant_id = ? AND platform = ?
                )
                """,
                    Boolean.class,
                    tenant.tenantId(),
                    platform));
    if (!configured) {
      return ResponseEntity.status(HttpStatus.NOT_FOUND)
          .body(Map.of("message", "Integração de entrega não configurada para este negócio."));
    }
    Object detailsValue = order.getOrDefault("details", Map.of());
    if (!(detailsValue instanceof Map<?, ?>)) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "O campo details precisa ser um objeto JSON."));
    }
    try {
      @SuppressWarnings("unchecked")
      Map<String, Object> details = (Map<String, Object>) detailsValue;
      BigDecimal deliveryFee = decimalValue(details.get("delivery_fee"));
      if (deliveryFee != null && deliveryFee.signum() < 0) {
        return ResponseEntity.badRequest()
            .body(Map.of("message", "O valor do frete não pode ser negativo."));
      }
      BigDecimal totalAmount = decimalValue(details.get("total_amount"));
      if (totalAmount != null && totalAmount.signum() < 0) {
        return ResponseEntity.badRequest()
            .body(Map.of("message", "O valor total do pedido não pode ser negativo."));
      }
      String customerName = nullableText(details.get("customer_name"));
      Object rawLogisticsMode =
          details.getOrDefault("delivery_type", details.get("logistics_mode"));
      String logisticsMode =
          rawLogisticsMode == null
              ? null
              : String.valueOf(rawLogisticsMode).trim().toLowerCase(Locale.ROOT);
      if (logisticsMode != null
          && !logisticsMode.isBlank()
          && !Set.of("propria", "plataforma").contains(logisticsMode)) {
        return ResponseEntity.badRequest().body(Map.of("message", "Tipo de entrega inválido."));
      }
      if (logisticsMode != null && logisticsMode.isBlank()) logisticsMode = null;
      Timestamp confirmedAt = timestampValue(details.get("confirmed_at"));
      Timestamp estimatedDeliveryAt = timestampValue(details.get("estimated_delivery_at"));
      Timestamp deliveredAt = timestampValue(details.get("delivered_at"));
      Integer prepTimeMinutes = integerValue(details.get("prep_time_minutes"));
      String courierName = nullableText(details.get("courier_name"));
      String notes = nullableText(details.get("notes"));
      String storeNotes = nullableText(details.get("store_notes"));
      String purpose = "delivery-order:" + platform + ":" + platformOrderId;
      String ciphertext = tenants.encryptTenantData(purpose, details);
      String detailsJson = objectMapper.writeValueAsString(Map.of("ciphertext", ciphertext));
      jdbc.update(
          """
                    INSERT INTO tenant_delivery_orders
                      (tenant_id, platform, platform_order_id, status, details, delivery_fee,
                       total_amount, customer_name, logistics_mode, confirmed_at,
                       estimated_delivery_at, delivered_at, prep_time_minutes, courier_name, notes, archived_at, updated_at)
                    VALUES (?, ?, ?, ?, ?::jsonb, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT (tenant_id, platform, platform_order_id) DO UPDATE
                    SET status = EXCLUDED.status, details = EXCLUDED.details,
                        delivery_fee = EXCLUDED.delivery_fee, total_amount = EXCLUDED.total_amount,
                        customer_name = EXCLUDED.customer_name, logistics_mode = EXCLUDED.logistics_mode,
                        confirmed_at = COALESCE(EXCLUDED.confirmed_at, tenant_delivery_orders.confirmed_at),
                        estimated_delivery_at = EXCLUDED.estimated_delivery_at,
                        delivered_at = COALESCE(EXCLUDED.delivered_at, tenant_delivery_orders.delivered_at),
                        prep_time_minutes = EXCLUDED.prep_time_minutes, courier_name = EXCLUDED.courier_name,
                        notes = EXCLUDED.notes,
                        archived_at = CASE WHEN ? THEN EXCLUDED.archived_at ELSE tenant_delivery_orders.archived_at END,
                        updated_at = CURRENT_TIMESTAMP
                    """,
          tenant.tenantId(),
          platform,
          platformOrderId,
          status,
          detailsJson,
          deliveryFee,
          totalAmount,
          customerName,
          logisticsMode,
          confirmedAt,
          estimatedDeliveryAt,
          deliveredAt,
          prepTimeMinutes,
          courierName,
          notes == null ? storeNotes : storeNotes == null ? notes : notes + "\n" + storeNotes,
          archivedAt,
          order.containsKey("archived_at"));
      if (deliveryFee != null) {
        jdbc.update(
            """
                        INSERT INTO tenant_delivery_quote_history
                          (tenant_id, platform, platform_order_id, delivery_fee, source)
                        SELECT ?, ?, ?, ?, 'ORDER_EVENT'
                        WHERE NOT EXISTS (
                            SELECT 1 FROM tenant_delivery_quote_history
                            WHERE tenant_id = ? AND platform = ? AND platform_order_id = ?
                              AND delivery_fee = ?
                        )
                        """,
            tenant.tenantId(),
            platform,
            platformOrderId,
            deliveryFee,
            tenant.tenantId(),
            platform,
            platformOrderId,
            deliveryFee);
      }
    } catch (IllegalArgumentException exception) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Os dados do pedido são inválidos."));
    } catch (Exception e) {
      throw new IllegalStateException("Não foi possível proteger e persistir o pedido.", e);
    }
    return ResponseEntity.accepted()
        .body(
            Map.of(
                "tenant_id", tenant.tenantId(),
                "platform", platform,
                "platform_order_id", platformOrderId,
                "status", status));
  }

  @PostMapping("/platforms/publish-all")
  public ResponseEntity<?> publishAllPlatforms(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    return ResponseEntity.ok(syncAndRagService.publishToAllPlatforms(tenant.tenantId()));
  }

  @GetMapping("/carriers/quotes")
  public ResponseEntity<?> getCarrierQuotes(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestParam(defaultValue = "3.5") double distanceKm,
      @RequestParam(defaultValue = "0.0") BigDecimal orderTotal) {
    try {
      return ResponseEntity.ok(
          carrierService.calculateBestDelivery(tenant.tenantId(), distanceKm, orderTotal));
    } catch (IllegalArgumentException exception) {
      return ResponseEntity.badRequest().body(Map.of("message", exception.getMessage()));
    }
  }

  @GetMapping("/own-delivery/configuration")
  public ResponseEntity<?> getOwnDeliveryConfiguration(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    return ResponseEntity.ok(carrierService.getOwnDeliverySettings(tenant.tenantId()));
  }

  @PutMapping("/own-delivery/configuration")
  public ResponseEntity<?> saveOwnDeliveryConfiguration(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody DeliveryCarrierOptimizerService.OwnDeliverySettings settings) {
    try {
      return ResponseEntity.ok(carrierService.saveOwnDeliverySettings(tenant.tenantId(), settings));
    } catch (IllegalArgumentException exception) {
      return ResponseEntity.badRequest().body(Map.of("message", exception.getMessage()));
    }
  }

  @GetMapping("/market/trends")
  public ResponseEntity<?> getMarketTrends(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestParam(required = false) String segment) {
    return ResponseEntity.ok(marketTrendsService.getTrendsForSegment(segment));
  }

  @GetMapping("/orders")
  public ResponseEntity<?> listOrders(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestParam(required = false) String from,
      @RequestParam(required = false) String to,
      @RequestParam(required = false) String platform,
      @RequestParam(required = false) String status,
      @RequestParam(required = false) String delivery_type,
      @RequestParam(required = false) Boolean archived,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "500") int size) {
    if (page < 0 || size < 1 || size > 500) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Parâmetros de paginação inválidos."));
    }
    List<Object> args = new ArrayList<>();
    String where;
    try {
      where = orderHistoryWhere(tenant.tenantId(), from, to, platform, status, delivery_type, args);
      if (archived != null) {
        where += archived ? " AND archived_at IS NOT NULL" : " AND archived_at IS NULL";
      }
    } catch (DateTimeParseException exception) {
      return ResponseEntity.badRequest().body(Map.of("message", "O período informado é inválido."));
    }
    args.add(size);
    args.add((long) page * size);
    List<Map<String, Object>> orders =
        jdbc.query(
            """
                SELECT platform, platform_order_id, status, details::text, created_at,
                       delivery_fee, total_amount, customer_name, logistics_mode, confirmed_at,
                       estimated_delivery_at, delivered_at, prep_time_minutes, courier_name, notes, archived_at
                FROM tenant_delivery_orders
                """
                + where
                + " ORDER BY created_at DESC LIMIT ? OFFSET ?",
            (rs, row) -> {
              String orderPlatform = rs.getString("platform");
              String orderId = rs.getString("platform_order_id");
              Map<String, Object> stored;
              try {
                stored = objectMapper.readValue(rs.getString("details"), new TypeReference<>() {});
              } catch (Exception exception) {
                throw new IllegalStateException(
                    "Pedido armazenado contém JSON inválido.", exception);
              }
              Object encoded = stored.get("ciphertext");
              if (!(encoded instanceof String ciphertext)) {
                throw new IllegalStateException("Pedido armazenado não contém detalhes cifrados.");
              }
              Map<String, Object> result = new LinkedHashMap<>();
              result.put("platform", orderPlatform);
              result.put("platform_order_id", orderId);
              result.put("status", rs.getString("status"));
              result.put(
                  "details",
                  tenants.decryptTenantData(
                      "delivery-order:" + orderPlatform + ":" + orderId, ciphertext));
              result.put("created_at", rs.getTimestamp("created_at").toInstant().toEpochMilli());
              result.put("delivery_fee", rs.getBigDecimal("delivery_fee"));
              result.put("total_amount", rs.getBigDecimal("total_amount"));
              result.put("customer_name", rs.getString("customer_name"));
              result.put("logistics_mode", rs.getString("logistics_mode"));
              result.put("confirmed_at", epochMillis(rs.getTimestamp("confirmed_at")));
              result.put(
                  "estimated_delivery_at", epochMillis(rs.getTimestamp("estimated_delivery_at")));
              result.put("delivered_at", epochMillis(rs.getTimestamp("delivered_at")));
              result.put("prep_time_minutes", (Integer) rs.getObject("prep_time_minutes"));
              result.put("courier_name", rs.getString("courier_name"));
              result.put("notes", rs.getString("notes"));
              result.put("archived_at", epochMillis(rs.getTimestamp("archived_at")));
              return result;
            },
            args.toArray());
    return ResponseEntity.ok(orders);
  }

  @GetMapping("/orders/history/summary")
  public ResponseEntity<?> getOrderHistorySummary(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestParam(required = false) String from,
      @RequestParam(required = false) String to,
      @RequestParam(required = false) String platform,
      @RequestParam(required = false) String status,
      @RequestParam(required = false) String delivery_type) {
    List<Object> args = new ArrayList<>();
    String where;
    try {
      where = orderHistoryWhere(tenant.tenantId(), from, to, platform, status, delivery_type, args);
    } catch (DateTimeParseException exception) {
      return ResponseEntity.badRequest().body(Map.of("message", "O período informado é inválido."));
    }
    List<Map<String, Object>> platformSummary =
        jdbc.query(
            """
                SELECT platform, COUNT(*) AS order_count,
                       COUNT(*) FILTER (WHERE status = 'CANCELLED') AS cancelled_count,
                       AVG(total_amount) AS average_ticket,
                       SUM(delivery_fee) AS delivery_fee_total
                FROM tenant_delivery_orders
                """
                + where
                + " GROUP BY platform ORDER BY order_count DESC, platform",
            (rs, row) -> {
              Map<String, Object> summary = new LinkedHashMap<>();
              summary.put("platform", rs.getString("platform"));
              summary.put("order_count", rs.getLong("order_count"));
              summary.put("cancelled_count", rs.getLong("cancelled_count"));
              summary.put("average_ticket", rs.getBigDecimal("average_ticket"));
              summary.put("delivery_fee_total", rs.getBigDecimal("delivery_fee_total"));
              return summary;
            },
            args.toArray());
    List<Map<String, Object>> deliveryModes =
        jdbc.query(
            """
                SELECT COALESCE(logistics_mode, 'indefinido') AS delivery_type,
                       COUNT(*) AS order_count, SUM(delivery_fee) AS delivery_fee_total
                FROM tenant_delivery_orders
                """
                + where
                + " GROUP BY logistics_mode ORDER BY order_count DESC",
            (rs, row) -> {
              Map<String, Object> summary = new LinkedHashMap<>();
              summary.put("delivery_type", rs.getString("delivery_type"));
              summary.put("order_count", rs.getLong("order_count"));
              summary.put("delivery_fee_total", rs.getBigDecimal("delivery_fee_total"));
              return summary;
            },
            args.toArray());
    long totalOrders =
        platformSummary.stream()
            .mapToLong(item -> ((Number) item.get("order_count")).longValue())
            .sum();
    return ResponseEntity.ok(
        Map.of(
            "total_orders", totalOrders,
            "platforms", platformSummary,
            "delivery_modes", deliveryModes));
  }

  @GetMapping("/quotes/history")
  public ResponseEntity<?> getDeliveryQuoteHistory(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestParam(required = false) String from,
      @RequestParam(required = false) String to,
      @RequestParam(required = false) String platform,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "100") int size) {
    if (page < 0 || size < 1 || size > 500) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Parâmetros de paginação inválidos."));
    }
    StringBuilder where = new StringBuilder(" WHERE tenant_id = ?");
    List<Object> args = new ArrayList<>();
    args.add(tenant.tenantId());
    try {
      if (from != null && !from.isBlank()) {
        where.append(" AND recorded_at >= ?");
        args.add(Timestamp.from(Instant.parse(from)));
      }
      if (to != null && !to.isBlank()) {
        where.append(" AND recorded_at < ?");
        args.add(Timestamp.from(Instant.parse(to)));
      }
    } catch (DateTimeParseException exception) {
      return ResponseEntity.badRequest().body(Map.of("message", "O período informado é inválido."));
    }
    if (platform != null && !platform.isBlank()) {
      where.append(" AND platform = ?");
      args.add(platform.trim().toUpperCase());
    }
    args.add(size);
    args.add((long) page * size);
    List<Map<String, Object>> history =
        jdbc.query(
            """
                SELECT platform, platform_order_id, delivery_fee, currency,
                       estimated_minutes, source, recorded_at
                FROM tenant_delivery_quote_history
                """
                + where
                + " ORDER BY recorded_at DESC LIMIT ? OFFSET ?",
            (rs, row) -> {
              Map<String, Object> entry = new LinkedHashMap<>();
              entry.put("platform", rs.getString("platform"));
              entry.put("platform_order_id", rs.getString("platform_order_id"));
              entry.put("delivery_fee", rs.getBigDecimal("delivery_fee"));
              entry.put("currency", rs.getString("currency"));
              entry.put("estimated_minutes", (Integer) rs.getObject("estimated_minutes"));
              entry.put("source", rs.getString("source"));
              entry.put("recorded_at", rs.getTimestamp("recorded_at").toInstant().toString());
              return entry;
            },
            args.toArray());
    return ResponseEntity.ok(history);
  }

  private String orderHistoryWhere(
      String tenantId,
      String from,
      String to,
      String platform,
      String status,
      String deliveryType,
      List<Object> args) {
    StringBuilder where = new StringBuilder(" WHERE tenant_id = ?");
    args.add(tenantId);
    if (from != null && !from.isBlank()) {
      where.append(" AND created_at >= ?");
      args.add(Timestamp.from(Instant.parse(from)));
    }
    if (to != null && !to.isBlank()) {
      where.append(" AND created_at < ?");
      args.add(Timestamp.from(Instant.parse(to)));
    }
    if (platform != null && !platform.isBlank()) {
      where.append(" AND platform = ?");
      args.add(platform.trim().toUpperCase(Locale.ROOT));
    }
    if (status != null && !status.isBlank()) {
      where.append(" AND status = ?");
      args.add(status.trim().toUpperCase(Locale.ROOT));
    }
    if (deliveryType != null && !deliveryType.isBlank()) {
      where.append(" AND LOWER(logistics_mode) = ?");
      args.add(deliveryType.trim().toLowerCase(Locale.ROOT));
    }
    return where.toString();
  }

  private BigDecimal decimalValue(Object value) {
    if (value == null || String.valueOf(value).isBlank()) return null;
    try {
      BigDecimal decimal = new BigDecimal(String.valueOf(value));
      if (decimal.scale() > 2 || decimal.precision() > 10) {
        throw new IllegalArgumentException("Valor monetário inválido.");
      }

      return decimal;
    } catch (NumberFormatException exception) {
      throw new IllegalArgumentException("Valor monetário inválido.", exception);
    }
  }

  private String textValue(Object value) {
    return value == null ? "" : String.valueOf(value).trim();
  }

  private String writeJson(Object value) {
    try {
      return objectMapper.writeValueAsString(value);
    } catch (com.fasterxml.jackson.core.JsonProcessingException exception) {
      throw new IllegalStateException(
          "Não foi possível serializar os dados do catálogo.", exception);
    }
  }

  // ────────────────────────────────────────────────────────────────────────────
  // PLATFORM-LEVEL DELIVERY INTEGRATION (Conta Única do Parceiro)
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/platforms/{platform}/master-config")
  public ResponseEntity<?> configureMasterPlatformIntegration(
      @PathVariable String platform,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    String p = platform.trim().toUpperCase(Locale.ROOT);
    Set<String> validPlatforms = Set.of("IFOOD", "UBER_EATS", "99FOOD", "RAPPI", "KEETA");
    if (!validPlatforms.contains(p)) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Plataforma inválida. Use: " + validPlatforms));
    }

    String masterAccountName = String.valueOf(body.getOrDefault("master_account_name", "")).trim();
    String accountType =
        String.valueOf(body.getOrDefault("account_type", "CENTRALIZED"))
            .trim()
            .toUpperCase(Locale.ROOT);
    String logisticsMode =
        String.valueOf(body.getOrDefault("logistics_mode", "PLATFORM"))
            .trim()
            .toUpperCase(Locale.ROOT);

    @SuppressWarnings("unchecked")
    Map<String, Object> credentials =
        body.get("credentials") instanceof Map
            ? (Map<String, Object>) body.get("credentials")
            : Map.of();
    if (credentials.isEmpty()) {
      return ResponseEntity.badRequest()
          .body(
              Map.of(
                  "message",
                  "Credenciais da conta mestra são obrigatórias (client_id, client_secret, etc.)."));
    }

    try {
      var integration =
          platformIntegrationService.configurePlatformIntegration(
              tenant.tenantId(), p, credentials, masterAccountName, accountType, logisticsMode);
      return ResponseEntity.ok(
          Map.of(
              "status",
              "CONFIGURED",
              "platform",
              p,
              "master_account_name",
              integration.masterAccountName(),
              "account_type",
              integration.accountType(),
              "logistics_mode",
              integration.logisticsMode(),
              "message",
              "Conta mestra da plataforma configurada com sucesso."));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (Exception e) {
      return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
          .body(Map.of("message", "Erro ao configurar conta mestra: " + e.getMessage()));
    }
  }

  @GetMapping("/platforms/master")
  public ResponseEntity<?> listMasterPlatformIntegrations(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    return ResponseEntity.ok(
        platformIntegrationService.listPlatformIntegrations(tenant.tenantId()));
  }

  @GetMapping("/platforms/{platform}/master")
  public ResponseEntity<?> getMasterPlatformIntegration(
      @PathVariable String platform,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    String p = platform.trim().toUpperCase(Locale.ROOT);
    return platformIntegrationService
        .findByTenantAndPlatform(tenant.tenantId(), p)
        .<ResponseEntity<?>>map(ResponseEntity::ok)
        .orElseGet(
            () ->
                ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Integração da plataforma não configurada.")));
  }

  // ────────────────────────────────────────────────────────────────────────────
  // BRANCH MERCHANT MAPPING (Merchant ID por Filial)
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/platforms/{platform}/branch-merchants")
  public ResponseEntity<?> linkBranchMerchant(
      @PathVariable String platform,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    String p = platform.trim().toUpperCase(Locale.ROOT);
    Set<String> validPlatforms = Set.of("IFOOD", "UBER_EATS", "99FOOD", "RAPPI", "KEETA");
    if (!validPlatforms.contains(p)) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Plataforma inválida. Use: " + validPlatforms));
    }

    UUID branchId;
    try {
      branchId = UUID.fromString(String.valueOf(body.get("branch_id")).trim());
    } catch (Exception e) {
      return ResponseEntity.badRequest().body(Map.of("message", "branch_id inválido."));
    }

    String merchantId = String.valueOf(body.getOrDefault("merchant_id", "")).trim();
    String merchantName = String.valueOf(body.getOrDefault("merchant_name", "")).trim();
    BigDecimal deliveryRadius =
        new BigDecimal(String.valueOf(body.getOrDefault("delivery_radius_km", "7.0")));
    BigDecimal minOrderValue =
        new BigDecimal(String.valueOf(body.getOrDefault("min_order_value", "0.00")));
    int prepTime =
        Integer.parseInt(String.valueOf(body.getOrDefault("estimated_prep_time_min", "30")));

    if (merchantId.isBlank()) {
      return ResponseEntity.badRequest().body(Map.of("message", "merchant_id é obrigatório."));
    }

    try {
      var bm =
          platformIntegrationService.linkBranchMerchant(
              tenant.tenantId(),
              branchId,
              p,
              merchantId,
              merchantName,
              deliveryRadius,
              minOrderValue,
              prepTime);
      return ResponseEntity.status(HttpStatus.CREATED)
          .body(
              Map.of(
                  "id", bm.id().toString(),
                  "branch_id", bm.branchId().toString(),
                  "branch_name", bm.branchName(),
                  "platform", bm.platform(),
                  "merchant_id", bm.merchantId(),
                  "merchant_name", bm.merchantName(),
                  "message", "Merchant ID associado à filial com sucesso."));
    } catch (IllegalArgumentException | IllegalStateException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (Exception e) {
      return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
          .body(Map.of("message", "Erro ao associar merchant ID: " + e.getMessage()));
    }
  }

  @GetMapping("/platforms/{platform}/branch-merchants")
  public ResponseEntity<?> listBranchMerchants(
      @PathVariable String platform,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    String p = platform.trim().toUpperCase(Locale.ROOT);
    return ResponseEntity.ok(platformIntegrationService.listBranchMerchants(tenant.tenantId(), p));
  }

  @GetMapping("/branch-merchants")
  public ResponseEntity<?> listAllBranchMerchants(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    return ResponseEntity.ok(platformIntegrationService.listAllBranchMerchants(tenant.tenantId()));
  }

  @DeleteMapping("/branch-merchants/{id}")
  public ResponseEntity<?> unlinkBranchMerchant(
      @PathVariable UUID id,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    platformIntegrationService.unlinkBranchMerchant(tenant.tenantId(), id);
    return ResponseEntity.noContent().build();
  }

  // ────────────────────────────────────────────────────────────────────────────
  // DRIVER POOL (Pool Compartilhado de Entregadores)
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/drivers")
  public ResponseEntity<?> createDriver(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    try {
      var driver = driverPoolService.createDriver(tenant.tenantId(), body);
      return ResponseEntity.status(HttpStatus.CREATED)
          .body(
              Map.of(
                  "driver_id", driver.driverId().toString(),
                  "name", driver.name(),
                  "status", driver.status(),
                  "message", "Entregador cadastrado no pool compartilhado."));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    } catch (Exception e) {
      return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
          .body(Map.of("message", "Erro ao cadastrar entregador: " + e.getMessage()));
    }
  }

  @GetMapping("/drivers")
  public ResponseEntity<?> listDrivers(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestParam(required = false) String status) {
    return ResponseEntity.ok(driverPoolService.listDrivers(tenant.tenantId(), status));
  }

  @GetMapping("/drivers/{driverId}")
  public ResponseEntity<?> getDriver(
      @PathVariable UUID driverId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    return driverPoolService
        .findDriverById(tenant.tenantId(), driverId)
        .<ResponseEntity<?>>map(ResponseEntity::ok)
        .orElseGet(
            () ->
                ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Entregador não encontrado.")));
  }

  @PutMapping("/drivers/{driverId}/status")
  public ResponseEntity<?> updateDriverStatus(
      @PathVariable UUID driverId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    String status = String.valueOf(body.getOrDefault("status", "")).trim();
    if (status.isBlank()) {
      return ResponseEntity.badRequest().body(Map.of("message", "Status é obrigatório."));
    }
    try {
      var driver = driverPoolService.updateDriverStatus(tenant.tenantId(), driverId, status);
      return ResponseEntity.ok(
          Map.of(
              "driver_id", driver.driverId().toString(),
              "status", driver.status(),
              "message", "Status do entregador atualizado."));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    }
  }

  @PutMapping("/drivers/{driverId}/location")
  public ResponseEntity<?> updateDriverLocation(
      @PathVariable UUID driverId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    UUID branchId;
    try {
      branchId = UUID.fromString(String.valueOf(body.get("branch_id")).trim());
    } catch (Exception e) {
      return ResponseEntity.badRequest().body(Map.of("message", "branch_id inválido."));
    }
    try {
      var driver = driverPoolService.updateDriverLocation(tenant.tenantId(), driverId, branchId);
      return ResponseEntity.ok(
          Map.of(
              "driver_id", driver.driverId().toString(),
              "current_branch_id", driver.currentBranchId().toString(),
              "message", "Localização do entregador atualizada."));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    }
  }

  @DeleteMapping("/drivers/{driverId}")
  public ResponseEntity<?> deleteDriver(
      @PathVariable UUID driverId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    driverPoolService.deleteDriver(tenant.tenantId(), driverId);
    return ResponseEntity.noContent().build();
  }

  // ────────────────────────────────────────────────────────────────────────────
  // DRIVER ALLOCATION TO BRANCHES
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/branches/{branchId}/drivers")
  public ResponseEntity<?> allocateDriverToBranch(
      @PathVariable UUID branchId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    UUID driverId;
    try {
      driverId = UUID.fromString(String.valueOf(body.get("driver_id")).trim());
    } catch (Exception e) {
      return ResponseEntity.badRequest().body(Map.of("message", "driver_id inválido."));
    }
    boolean isPrimary = Boolean.TRUE.equals(body.get("is_primary"));
    int priority = Integer.parseInt(String.valueOf(body.getOrDefault("priority", "100")));
    int maxConcurrent =
        Integer.parseInt(String.valueOf(body.getOrDefault("max_concurrent_orders", "3")));

    try {
      var allocation =
          driverPoolService.allocateDriverToBranch(
              tenant.tenantId(), branchId, driverId, isPrimary, priority, maxConcurrent);
      return ResponseEntity.status(HttpStatus.CREATED)
          .body(
              Map.of(
                  "id", allocation.id().toString(),
                  "branch_id", allocation.branchId().toString(),
                  "branch_name", allocation.branchName(),
                  "driver_id", allocation.driverId().toString(),
                  "driver_name", allocation.driverName(),
                  "message", "Entregador alocado à filial."));
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    }
  }

  @GetMapping("/branches/{branchId}/drivers")
  public ResponseEntity<?> listBranchDrivers(
      @PathVariable UUID branchId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    return ResponseEntity.ok(driverPoolService.listBranchDrivers(tenant.tenantId(), branchId));
  }

  @GetMapping("/drivers/{driverId}/branches")
  public ResponseEntity<?> listDriverBranches(
      @PathVariable UUID driverId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    return ResponseEntity.ok(driverPoolService.listDriverBranches(tenant.tenantId(), driverId));
  }

  @DeleteMapping("/branches/{branchId}/drivers/{driverId}")
  public ResponseEntity<?> removeDriverFromBranch(
      @PathVariable UUID branchId,
      @PathVariable UUID driverId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    driverPoolService.removeDriverFromBranch(tenant.tenantId(), branchId, driverId);
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/branches/{branchId}/drivers/available")
  public ResponseEntity<?> getAvailableDriversForBranch(
      @PathVariable UUID branchId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    return ResponseEntity.ok(
        driverPoolService.getAvailableDriversForBranch(tenant.tenantId(), branchId));
  }

  // ────────────────────────────────────────────────────────────────────────────
  // ORDER ROUTING (Roteamento de Pedidos por Merchant ID)
  // ────────────────────────────────────────────────────────────────────────────
  @PostMapping("/orders/{orderId}/route")
  public ResponseEntity<?> routeOrder(
      @PathVariable UUID orderId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    String platform =
        String.valueOf(body.getOrDefault("platform", "")).trim().toUpperCase(Locale.ROOT);
    String merchantId = String.valueOf(body.getOrDefault("merchant_id", "")).trim();

    if (platform.isBlank() || merchantId.isBlank()) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "platform e merchant_id são obrigatórios."));
    }

    var result =
        driverPoolService.routeOrderByMerchantId(tenant.tenantId(), platform, merchantId, orderId);
    return ResponseEntity.ok(
        Map.of(
            "success", result.success(),
            "branch_id", result.branchId() == null ? null : result.branchId().toString(),
            "branch_name", result.branchName(),
            "driver_id", result.driverId() == null ? null : result.driverId().toString(),
            "driver_name", result.driverName(),
            "message", result.message()));
  }

  @PostMapping("/orders/{orderId}/release-driver")
  public ResponseEntity<?> releaseDriver(
      @PathVariable UUID orderId,
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    UUID driverId;
    try {
      driverId = UUID.fromString(String.valueOf(body.get("driver_id")).trim());
    } catch (Exception e) {
      return ResponseEntity.badRequest().body(Map.of("message", "driver_id inválido."));
    }
    driverPoolService.releaseDriver(tenant.tenantId(), driverId);
    return ResponseEntity.ok(Map.of("message", "Entregador liberado e disponível novamente."));
  }

  private String nullableText(Object value) {
    String text = textValue(value);
    return text.isBlank() ? null : text;
  }

  private Integer integerValue(Object value) {
    if (value == null || String.valueOf(value).isBlank()) return null;
    try {
      int parsed = Integer.parseInt(String.valueOf(value));
      if (parsed < 0) throw new IllegalArgumentException("Tempo de preparo inválido.");
      return parsed;
    } catch (NumberFormatException exception) {
      throw new IllegalArgumentException("Tempo de preparo inválido.", exception);
    }
  }

  private Timestamp timestampValue(Object value) {
    if (value == null || String.valueOf(value).isBlank()) return null;
    try {
      return Timestamp.from(Instant.parse(String.valueOf(value)));
    } catch (DateTimeParseException exception) {
      throw new IllegalArgumentException("Data do pedido inválida.", exception);
    }
  }

  private Long epochMillis(Timestamp value) {
    return value == null ? null : value.toInstant().toEpochMilli();
  }
}
