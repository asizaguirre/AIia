package com.alexai.platform.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.alexai.platform.security.ApiAuthenticationFilter;
import com.alexai.platform.service.DeliveryCarrierOptimizerService;
import com.alexai.platform.service.DeliverySyncAndRagService;
import com.alexai.platform.service.IfoodIntegrationService;
import com.alexai.platform.service.MarketTrendsService;
import com.alexai.platform.service.TenantProvisioningService;
import com.alexai.platform.service.UberEatsIntegrationService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.*;

@RestController
@RequestMapping("/api/tenant/delivery")
public class DeliveryInteroperabilityController {

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;
    private final TenantProvisioningService tenants;
    private final IfoodIntegrationService ifood;
    private final UberEatsIntegrationService uberEats;
    private final DeliverySyncAndRagService syncAndRagService;
    private final DeliveryCarrierOptimizerService carrierService;
    private final MarketTrendsService marketTrendsService;

    public DeliveryInteroperabilityController(JdbcTemplate jdbc, ObjectMapper objectMapper,
                                              TenantProvisioningService tenants,
                                              IfoodIntegrationService ifood,
                                              UberEatsIntegrationService uberEats,
                                              DeliverySyncAndRagService syncAndRagService,
                                              DeliveryCarrierOptimizerService carrierService,
                                              MarketTrendsService marketTrendsService) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.tenants = tenants;
        this.ifood = ifood;
        this.uberEats = uberEats;
        this.syncAndRagService = syncAndRagService;
        this.carrierService = carrierService;
        this.marketTrendsService = marketTrendsService;
    }

    // ────────────────────────────────────────────────────────────────────────────
    // 1. CHECKLIST E ORIENTAÇÕES PARA CADASTRO DE PARCEIRO
    // ────────────────────────────────────────────────────────────────────────────
    @GetMapping("/checklist/{platform}")
    public ResponseEntity<?> getPlatformChecklist(@PathVariable String platform) {
        String p = platform.toUpperCase().trim();
        Map<String, Object> guide = new LinkedHashMap<>();
        guide.put("platform", p);

        switch (p) {
            case "IFOOD" -> {
                guide.put("platform_name", "iFood para Restaurantes, Mercados e Farmácias");
                guide.put("partner_portal_url", "https://parceiros.ifood.com.br");
                guide.put("api_docs_url", "https://developer.ifood.com.br");
                guide.put("cnae_required", "CNAE 5611-2 (Restaurantes), 5620-1 (Serviços de Catering/Alimentação), 4711-3 (Supermercados), 4771-7 (Farmácias)");
                guide.put("logistics_options", List.of("Entrega Própria (iFood Básico)", "Entrega iFood (Plano Entrega)"));
                guide.put("required_documents", List.of(
                        "CNPJ ativo na Receita Federal",
                        "Conta Bancária PJ (mesmo CNPJ)",
                        "Contrato Social ou CCMEI",
                        "Documento de Identidade do Responsável Legal (RG ou CNH com foto)",
                        "Cardápio com preços, descrições e fotos de alta resolução"
                ));
            }
            case "RAPPI" -> {
                guide.put("platform_name", "Rappi Partners (Restaurantes, Lojas e Turbo)");
                guide.put("partner_portal_url", "https://restaurantes.rappi.com.br");
                guide.put("api_docs_url", "https://developer.rappi.com");
                guide.put("cnae_required", "CNAE compatível com comércio varejista ou alimentício");
                guide.put("logistics_options", List.of("Logística Rappi", "Logística Própria"));
                guide.put("required_documents", List.of(
                        "CNPJ ativo",
                        "Conta Bancária PJ",
                        "Fotos dos pratos/produtos com fundo limpo (mínimo 1080x1080px)",
                        "Documento dos sócios com CPF e RG"
                ));
            }
            case "99FOOD", "NOVENTA_NOVE_FOOD" -> {
                guide.put("platform_name", "99Food para Estabelecimentos");
                guide.put("partner_portal_url", "https://food.99app.com/pt-BR/store");
                guide.put("api_docs_url", "https://open.99app.com");
                guide.put("cnae_required", "CNAE alimentício ou comércio");
                guide.put("logistics_options", List.of("Entregadores Parceiros 99", "Entrega Própria"));
                guide.put("required_documents", List.of(
                        "CNPJ ativo e comprovante de inscrição",
                        "Dados bancários vinculados ao CNPJ",
                        "Horários de atendimento e raio de cobertura de entrega"
                ));
            }
            case "UBER_EATS" -> {
                guide.put("platform_name", "Uber Eats / Uber Direct");
                guide.put("partner_portal_url", "https://www.uber.com/br/pt-br/business/direct/");
                guide.put("api_docs_url", "https://developer.uber.com/docs/eats");
                guide.put("cnae_required", "Compatível com a vertical de entrega");
                guide.put("logistics_options", List.of("Uber Direct (Logística sob demanda API)", "Frota própria"));
                guide.put("required_documents", List.of(
                        "CNPJ e Razão Social",
                        "Conta bancária para repasses",
                        "Catálogo de itens padronizado"
                ));
            }
            case "KEETA" -> {
                guide.put("platform_name", "Keeta Delivery Platform");
                guide.put("partner_portal_url", "https://www.keeta.com/merchant");
                guide.put("api_docs_url", "https://developer.keeta.com");
                guide.put("cnae_required", "CNAE compatível com food ou retail delivery");
                guide.put("logistics_options", List.of("Logística Keeta", "Logística da Loja"));
                guide.put("required_documents", List.of(
                        "CNPJ válido",
                        "Registro Comercial e Conta Corrente",
                        "Tabela de produtos com alíquotas fiscais e pesos"
                ));
            }
            default -> {
                guide.put("platform_name", "Plataforma Genérica de Entrega");
                guide.put("partner_portal_url", "Consulte o portal do fornecedor");
                guide.put("cnae_required", "CNAE compatível");
                guide.put("logistics_options", List.of("Entrega Própria", "Parceiros Terceirizados"));
                guide.put("required_documents", List.of("CNPJ", "Conta Bancária", "Catálogo"));
            }
        }

        String automationStatus = switch (p) {
            case "IFOOD" -> "O Grid implementa OAuth e catálogo iFood, mas está configurado para endpoints de produção; sandbox não está configurado.";
            case "99FOOD", "NOVENTA_NOVE_FOOD" -> "A Open Platform documenta contas de desenvolvimento e testes, mas o acesso restrito requer autorização. Adaptador não implementado.";
            case "UBER_EATS" -> "O adaptador de sandbox valida OAuth, consulta uma loja de teste e publica cardápios com horários configurados. Acesso depende de escopo e aprovação Uber; pedidos e webhooks ainda não estão implementados.";
            case "RAPPI" -> "Adaptador Rappi não implementado. Confirme com a equipe de parceiros se há sandbox disponível para sua integração.";
            case "KEETA" -> "Portal de desenvolvedor e sandbox não confirmados para o Brasil. Adaptador não implementado; consulte a Keeta.";
            default -> "Guia disponível. A operação exige credenciais válidas e adaptador oficial configurado.";
        };
        guide.put("system_automation_status", automationStatus);
        return ResponseEntity.ok(guide);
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
        List<String> requiredFields = List.of(
                "cnpj", "cnae", "razao_social", "nome_fantasia",
                "banco_codigo", "banco_agencia", "banco_conta",
                "cep", "logradouro", "numero", "bairro", "cidade", "estado",
                "responsavel_nome", "responsavel_cpf"
        );

        for (String field : requiredFields) {
            if (!body.containsKey(field) || String.valueOf(body.get(field)).isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("message", "Campo obrigatório ausente: " + field));
            }
        }

        try {
            String encryptedDetails = tenants.encryptTenantData("delivery-onboarding", body);
            String storedDetails = objectMapper.writeValueAsString(Map.of("ciphertext", encryptedDetails));
            jdbc.update("""
                    INSERT INTO tenant_delivery_onboarding (tenant_id, details, updated_at)
                    VALUES (?, ?::jsonb, CURRENT_TIMESTAMP)
                    ON CONFLICT (tenant_id) DO UPDATE
                    SET details = EXCLUDED.details, updated_at = CURRENT_TIMESTAMP
                    """, tenantId, storedDetails);
        } catch (Exception e) {
            throw new IllegalStateException("Falha ao proteger e salvar os dados de onboarding.", e);
        }

        return ResponseEntity.ok(Map.of(
                "status", "SUCCESS",
                "tenant_id", tenantId,
                "message", "Dados de onboarding empresarial salvos com sucesso e vinculados ao Token do Negócio!"
        ));
    }

    @GetMapping("/onboarding")
    public ResponseEntity<?> getOnboarding(
            @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
                    TenantProvisioningService.TenantAuthentication tenant) {
        List<String> rows = jdbc.query("""
                SELECT details::text FROM tenant_delivery_onboarding WHERE tenant_id = ?
                """, (rs, row) -> rs.getString(1), tenant.tenantId());
        if (rows.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Onboarding ainda não preenchido para este negócio."));
        }
        try {
            Map<String, Object> stored = objectMapper.readValue(rows.getFirst(), new TypeReference<>() {});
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

        String p = platform.toUpperCase().trim();
        String merchantId = String.valueOf(body.getOrDefault("merchant_id", "")).trim();
        String n8nAgentId = String.valueOf(body.getOrDefault("n8n_order_agent_id", "")).trim();
        String logisticsMode = String.valueOf(body.getOrDefault("logistics_mode", "propria")).trim();
        if (!n8nAgentId.isBlank()) {
            Boolean agentBelongsToTenant = jdbc.queryForObject("""
                    SELECT EXISTS (
                        SELECT 1 FROM tenant_n8n_agents WHERE tenant_id = ? AND agent_id = ?
                    )
                    """, Boolean.class, tenantId, n8nAgentId);
            if (!Boolean.TRUE.equals(agentBelongsToTenant)) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("message", "Agente n8n não encontrado para este negócio."));
            }
        }

        // Cifragem das credenciais e configurações privadas da integração.
        Map<String, Object> sensitiveCreds = new HashMap<>();
        List<String> protectedFields = List.of(
                "client_id", "client_secret", "api_key", "merchant_secret", "oauth_token",
                "service_availability");
        List<String> previousCredentials = jdbc.query("""
                SELECT encrypted_credentials::text
                FROM tenant_delivery_integrations
                WHERE tenant_id = ? AND platform = ?
                """, (rs, row) -> rs.getString(1), tenantId, p);
        if (!previousCredentials.isEmpty()) {
            try {
                JsonNode credentialEnvelope = objectMapper.readTree(previousCredentials.getFirst());
                String previousCiphertext = credentialEnvelope.path("ciphertext").asText("");
                if (!previousCiphertext.isBlank()) {
                    sensitiveCreds.putAll(tenants.decryptTenantData("delivery:" + p, previousCiphertext));
                }
            } catch (Exception e) {
                return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                        .body(Map.of("message", "Falha ao recuperar as credenciais criptografadas existentes."));
            }
        }
        String previousClientId = String.valueOf(sensitiveCreds.getOrDefault("client_id", ""));
        String previousClientSecret = String.valueOf(sensitiveCreds.getOrDefault("client_secret", ""));
        boolean uberCredentialsChanged = "UBER_EATS".equals(p)
                && ((body.containsKey("client_id")
                        && !previousClientId.equals(String.valueOf(body.get("client_id"))))
                    || (body.containsKey("client_secret")
                        && !previousClientSecret.equals(String.valueOf(body.get("client_secret")))));
        for (String k : protectedFields) {
            if (body.containsKey(k)) sensitiveCreds.put(k, body.get(k));
        }

        if (uberCredentialsChanged) {
            merchantId = "";
        }
        if ("UBER_EATS".equals(p)) {
            if (String.valueOf(sensitiveCreds.getOrDefault("client_id", "")).isBlank()
                    || String.valueOf(sensitiveCreds.getOrDefault("client_secret", "")).isBlank()) {
                return ResponseEntity.badRequest().body(Map.of(
                        "message", "Informe o Client ID e o Client Secret da aplicação Uber Eats."));
            }
            if (uberCredentialsChanged) {
                sensitiveCreds.remove("access_token");
                sensitiveCreds.remove("access_token_expires_at");
                sensitiveCreds.remove("authorization_access_token");
                sensitiveCreds.remove("authorization_access_token_expires_at");
                sensitiveCreds.remove("authorized_test_stores");
                sensitiveCreds.remove("authorization_state");
                sensitiveCreds.remove("authorization_state_expires_at");
                sensitiveCreds.remove("authorization_redirect_uri");
            }
            if (sensitiveCreds.containsKey("service_availability")) {
                try {
                    sensitiveCreds.put(
                            "service_availability",
                            uberEats.parseServiceAvailability(sensitiveCreds.get("service_availability")));
                } catch (IllegalArgumentException | IllegalStateException e) {
                    return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
                }
            }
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
            jdbc.update("""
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
                    """, tenantId, p, merchantId,
                    List.of("IFOOD", "UBER_EATS").contains(p) ? "PENDING_AUTHORIZATION"
                            : merchantId.isBlank() ? "PENDING_PARTNER_REGISTRATION" : "ACTIVE",
                    logisticsMode, encryptedCredentials,
                    n8nAgentId.isBlank() ? null : n8nAgentId);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("message", "Erro ao salvar integração da plataforma."));
        }

        return ResponseEntity.ok(Map.of(
                "status", "CONFIGURED",
                "platform", p,
                "merchant_id", merchantId,
                "n8n_order_agent_id", n8nAgentId,
                "message", "Integração configurada e credenciais criptografadas com sucesso sob o Token do Negócio!"
        ));
    }

    @GetMapping("/platforms")
    public ResponseEntity<?> listPlatforms(
            @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
                    TenantProvisioningService.TenantAuthentication tenant) {
        List<Map<String, Object>> result = jdbc.query("""
                SELECT platform, merchant_id, status, logistics_mode, n8n_order_agent_id,
                       catalog_sync_status, last_catalog_sync_at, updated_at
                FROM tenant_delivery_integrations
                WHERE tenant_id = ?
                ORDER BY platform
                """, (rs, row) -> {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("platform", rs.getString("platform"));
            item.put("merchant_id", rs.getString("merchant_id"));
            item.put("status", rs.getString("status"));
            item.put("logistics_mode", rs.getString("logistics_mode"));
            item.put("n8n_order_agent_id", rs.getString("n8n_order_agent_id"));
            item.put("catalog_synced", "SYNCED".equals(rs.getString("catalog_sync_status")));
            item.put("catalog_imported", "IMPORTED".equals(rs.getString("catalog_sync_status")));
            item.put("last_catalog_sync_at", rs.getTimestamp("last_catalog_sync_at"));
            item.put("updated_at", rs.getTimestamp("updated_at"));
            item.put("credentials_secured", true);
            return item;
        }, tenant.tenantId());
        result.stream()
                .filter(item -> "UBER_EATS".equals(item.get("platform")))
                .forEach(item -> item.put("service_availability", uberEats.getServiceAvailability(tenant.tenantId())));
        return ResponseEntity.ok(result);
    }

    @GetMapping("/catalog")
    public ResponseEntity<?> listCatalog(
            @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
                    TenantProvisioningService.TenantAuthentication tenant) {
        List<Map<String, Object>> items = jdbc.query("""
                SELECT item_id, name, description, category, price, available, image_media_id, created_at, updated_at
                FROM tenant_delivery_catalog_items
                WHERE tenant_id = ?
                ORDER BY category, name
                """, (rs, row) -> {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", rs.getObject("item_id", UUID.class).toString());
            item.put("name", rs.getString("name"));
            item.put("description", rs.getString("description"));
            item.put("category", rs.getString("category"));
            item.put("price", rs.getBigDecimal("price"));
            item.put("available", rs.getBoolean("available"));
            UUID imageId = rs.getObject("image_media_id", UUID.class);
            item.put("image_media_id", imageId == null ? null : imageId.toString());
            item.put("created_at", rs.getTimestamp("created_at").toInstant().toEpochMilli());
            item.put("updated_at", rs.getTimestamp("updated_at").toInstant().toEpochMilli());
            return item;
        }, tenant.tenantId());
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
        if (name.isBlank() || name.length() > 160 || description.length() > 1000
                || category.isBlank() || category.length() > 80) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Nome e categoria são obrigatórios; nome (até 160), categoria (até 80) e descrição opcional (até 1000) têm limites de tamanho."));
        }

        BigDecimal price;
        try {
            price = new BigDecimal(String.valueOf(body.get("price")));
            if (price.scale() > 2 || price.signum() <= 0 || price.compareTo(new BigDecimal("99999999.99")) > 0) {
                throw new NumberFormatException("Preço fora do intervalo.");
            }
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Preço inválido. Informe um valor maior que zero e até 99.999.999,99 com no máximo duas casas decimais."));
        }
        if (!(body.get("available") instanceof Boolean available)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Disponibilidade precisa ser booleana."));
        }
        UUID imageMediaId = null;
        Object rawImageId = body.get("image_media_id");
        if (rawImageId instanceof String imageId && !imageId.isBlank()) {
            try {
                imageMediaId = UUID.fromString(imageId);
            } catch (IllegalArgumentException e) {
                return ResponseEntity.badRequest().body(Map.of("message", "Imagem do produto inválida."));
            }
            Boolean imageBelongsToTenant = jdbc.queryForObject("""
                    SELECT EXISTS (SELECT 1 FROM tenant_delivery_menu_media WHERE tenant_id = ? AND media_id = ?)
                    """, Boolean.class, tenant.tenantId(), imageMediaId);
            if (!Boolean.TRUE.equals(imageBelongsToTenant)) {
                return ResponseEntity.badRequest().body(Map.of("message", "A imagem não pertence a este negócio."));
            }
        }

        UUID itemId;
        try {
            Object rawId = body.get("id");
            itemId = rawId == null || String.valueOf(rawId).isBlank()
                    ? UUID.randomUUID()
                    : UUID.fromString(String.valueOf(rawId));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", "Identificador de item inválido."));
        }

        jdbc.update("""
                INSERT INTO tenant_delivery_catalog_items
                    (tenant_id, item_id, name, description, category, price, available, image_media_id, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT (tenant_id, item_id) DO UPDATE SET
                    name = EXCLUDED.name,
                    description = EXCLUDED.description,
                    category = EXCLUDED.category,
                    price = EXCLUDED.price,
                    available = EXCLUDED.available,
                    image_media_id = EXCLUDED.image_media_id,
                    updated_at = CURRENT_TIMESTAMP
                """, tenant.tenantId(), itemId, name, description, category, price, available, imageMediaId);

        // Replicação automática para o RAG no Banco e Elasticsearch
        syncAndRagService.replicateProductToRag(tenant.tenantId(), itemId, name, description, category, price, available);

        // A gravação local é independente; o resultado remoto é exposto sem sucesso fictício.
        String syncNotice = "Produto salvo no catálogo local; nenhuma integração está configurada para sincronização.";
        try {
            Map<String, Object> publishRes =
                    syncAndRagService.publishCatalogAfterLocalEdit(tenant.tenantId());
            int total = ((Number) publishRes.getOrDefault("total_platforms", 0)).intValue();
            int synced = ((Number) publishRes.getOrDefault("synced_platforms", 0)).intValue();
            if (total == 0) {
                syncNotice = "Produto salvo no catálogo local; configure uma plataforma para publicar externamente.";
            } else if (synced == total) {
                syncNotice = "Produto salvo e sincronizado em todas as integrações configuradas.";
            } else {
                Map<?, ?> details = (Map<?, ?>) publishRes.getOrDefault("platform_details", Map.of());
                List<String> incompletePlatforms = details.entrySet().stream()
                        .filter(entry -> !"SUCCESS".equals(
                                String.valueOf(((Map<?, ?>) entry.getValue()).get("status"))))
                        .map(Map.Entry::getKey)
                        .map(String::valueOf)
                        .toList();
                syncNotice = "Produto salvo localmente; sincronização parcial (" + synced + "/" + total + "). "
                        + "Verifique: " + String.join(", ", incompletePlatforms) + ".";
            }
        } catch (RuntimeException exception) {
            syncNotice = "Produto salvo localmente, mas a sincronização automática falhou: "
                    + exception.getMessage();
        }
        return ResponseEntity.ok(Map.of(
                "id", itemId.toString(),
                "name", name,
                "description", description,
                "category", category,
                "price", price,
                "available", available,
                "image_media_id", imageMediaId == null ? "" : imageMediaId.toString(),
                "sync_notice", syncNotice));
    }

    @DeleteMapping("/catalog/{itemId}")
    public ResponseEntity<?> deleteCatalogItem(
            @PathVariable UUID itemId,
            @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
                    TenantProvisioningService.TenantAuthentication tenant) {
        int deleted = jdbc.update("""
                DELETE FROM tenant_delivery_catalog_items
                WHERE tenant_id = ? AND item_id = ?
                """, tenant.tenantId(), itemId);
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
        String tenantId = tenant.tenantId();

        String p = platform.toUpperCase().trim();
        Boolean configured = jdbc.queryForObject("""
                SELECT EXISTS (
                    SELECT 1 FROM tenant_delivery_integrations WHERE tenant_id = ? AND platform = ?
                )
                """, Boolean.class, tenantId, p);
        if (!Boolean.TRUE.equals(configured)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Plataforma " + p + " não configurada para este negócio."));
        }
        if ("IFOOD".equals(p)) {
            try {
                return ResponseEntity.ok(ifood.syncCatalog(tenantId));
            } catch (IllegalArgumentException e) {
                return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
            } catch (IfoodIntegrationService.IfoodApiException e) {
                return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
            } catch (IllegalStateException e) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
            }
        }
        if ("UBER_EATS".equals(p)) {
            try {
                return ResponseEntity.ok(uberEats.syncCatalog(tenantId));
            } catch (IllegalArgumentException e) {
                return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
            } catch (UberEatsIntegrationService.UberEatsApiException e) {
                return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
            } catch (IllegalStateException e) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
            }
        }
        return ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED).body(Map.of(
                "status", "ADAPTER_NOT_CONFIGURED",
                "platform", p,
                "tenant_id", tenantId,
                "message", "A integração foi armazenada. A sincronização exige um adaptador oficial ainda não configurado."));
    }

    @PostMapping("/uber-eats/test")
    public ResponseEntity<?> testUberEatsConnection(
            @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
                    TenantProvisioningService.TenantAuthentication tenant) {
        try {
            return ResponseEntity.ok(uberEats.testConnection(tenant.tenantId()));
        } catch (UberEatsIntegrationService.UberEatsApiException e) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
        }
    }

    @PostMapping("/uber-eats/authorization/start")
    public ResponseEntity<?> startUberEatsAuthorization(
            @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
                    TenantProvisioningService.TenantAuthentication tenant,
            @RequestHeader("Origin") String frontendOrigin,
            @RequestBody Map<String, Object> body) {
        try {
            return ResponseEntity.ok(uberEats.startAuthorization(
                    tenant.tenantId(),
                    String.valueOf(body.getOrDefault("redirect_uri", "")),
                    frontendOrigin));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (UberEatsIntegrationService.UberEatsApiException e) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
        }
    }

    @PostMapping("/uber-eats/authorization/complete")
    public ResponseEntity<?> completeUberEatsAuthorization(
            @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
                    TenantProvisioningService.TenantAuthentication tenant,
            @RequestBody Map<String, Object> body) {
        try {
            return ResponseEntity.ok(uberEats.completeAuthorization(
                    tenant.tenantId(),
                    String.valueOf(body.getOrDefault("authorization_code", "")),
                    String.valueOf(body.getOrDefault("state", ""))));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (UberEatsIntegrationService.UberEatsApiException e) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
        }
    }

    @GetMapping("/uber-eats/authorization/stores")
    public ResponseEntity<?> listUberEatsAuthorizedStores(
            @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
                    TenantProvisioningService.TenantAuthentication tenant) {
        try {
            return ResponseEntity.ok(uberEats.listAuthorizedStores(tenant.tenantId()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
        }
    }

    @PostMapping("/uber-eats/authorization/store")
    public ResponseEntity<?> selectUberEatsAuthorizedStore(
            @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
                    TenantProvisioningService.TenantAuthentication tenant,
            @RequestBody Map<String, Object> body) {
        try {
            uberEats.selectAuthorizedStore(
                    tenant.tenantId(), String.valueOf(body.getOrDefault("store_id", "")));
            return ResponseEntity.ok(Map.of(
                    "status", "STORE_SELECTED",
                    "message", "Loja autorizada vinculada. Valide o acesso antes de publicar o cardápio."));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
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
            return ResponseEntity.ok(ifood.completeAuthorization(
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

    @PostMapping("/orders")
    public ResponseEntity<?> storeOrder(
            @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
                    TenantProvisioningService.TenantAuthentication tenant,
            @RequestBody Map<String, Object> order) {
        String platform = String.valueOf(order.getOrDefault("platform", "")).trim().toUpperCase();
        String platformOrderId = String.valueOf(order.getOrDefault("platform_order_id", "")).trim();
        String status = String.valueOf(order.getOrDefault("status", "RECEIVED")).trim().toUpperCase();
        if (platform.isBlank() || platform.length() > 50
                || platformOrderId.isBlank() || platformOrderId.length() > 100) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Plataforma e identificador do pedido são obrigatórios."));
        }
        if (!Set.of("RECEIVED", "ACCEPTED", "PREPARING", "READY", "DISPATCHED", "DELIVERED", "CANCELLED")
                .contains(status)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Status de pedido inválido."));
        }
        Boolean configured = "PUBLIC_MENU".equals(platform) || Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (
                    SELECT 1 FROM tenant_delivery_integrations
                    WHERE tenant_id = ? AND platform = ?
                )
                """, Boolean.class, tenant.tenantId(), platform));
        if (!configured) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Integração de entrega não configurada para este negócio."));
        }
        Object detailsValue = order.getOrDefault("details", Map.of());
        if (!(detailsValue instanceof Map<?, ?>)) {
            return ResponseEntity.badRequest().body(Map.of("message", "O campo details precisa ser um objeto JSON."));
        }
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> details = (Map<String, Object>) detailsValue;
            String purpose = "delivery-order:" + platform + ":" + platformOrderId;
            String ciphertext = tenants.encryptTenantData(purpose, details);
            String detailsJson = objectMapper.writeValueAsString(Map.of("ciphertext", ciphertext));
            jdbc.update("""
                    INSERT INTO tenant_delivery_orders
                      (tenant_id, platform, platform_order_id, status, details, updated_at)
                    VALUES (?, ?, ?, ?, ?::jsonb, CURRENT_TIMESTAMP)
                    ON CONFLICT (tenant_id, platform, platform_order_id) DO UPDATE
                    SET status = EXCLUDED.status, details = EXCLUDED.details, updated_at = CURRENT_TIMESTAMP
                    """, tenant.tenantId(), platform, platformOrderId, status, detailsJson);
        } catch (Exception e) {
            throw new IllegalStateException("Não foi possível proteger e persistir o pedido.", e);
        }
        return ResponseEntity.accepted().body(Map.of(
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
            return ResponseEntity.ok(carrierService.calculateBestDelivery(tenant.tenantId(), distanceKm, orderTotal));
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
                    TenantProvisioningService.TenantAuthentication tenant) {
        List<Map<String, Object>> orders = jdbc.query("""
                SELECT platform, platform_order_id, status, details::text, created_at, updated_at
                FROM tenant_delivery_orders
                WHERE tenant_id = ?
                ORDER BY created_at DESC
                LIMIT 200
                """, (rs, row) -> {
            String platform = rs.getString("platform");
            String orderId = rs.getString("platform_order_id");
            Map<String, Object> stored;
            try {
                stored = objectMapper.readValue(rs.getString("details"), new TypeReference<>() {});
            } catch (Exception e) {
                throw new IllegalStateException("Pedido armazenado contém JSON inválido.", e);
            }
            Object encoded = stored.get("ciphertext");
            if (!(encoded instanceof String ciphertext)) {
                throw new IllegalStateException("Pedido armazenado não contém detalhes cifrados.");
            }
            String purpose = "delivery-order:" + platform + ":" + orderId;
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("platform", platform);
            result.put("platform_order_id", orderId);
            result.put("status", rs.getString("status"));
            result.put("details", tenants.decryptTenantData(purpose, ciphertext));
            result.put("created_at", rs.getTimestamp("created_at").toInstant().toEpochMilli());
            result.put("updated_at", rs.getTimestamp("updated_at").toInstant().toEpochMilli());
            return result;
        }, tenant.tenantId());
        return ResponseEntity.ok(orders);
    }

}
