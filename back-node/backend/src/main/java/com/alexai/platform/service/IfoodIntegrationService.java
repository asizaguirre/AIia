package com.alexai.platform.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.math.BigDecimal;
import java.util.*;

@Service
public class IfoodIntegrationService {

    private static final String PLATFORM = "IFOOD";
    private static final String AUTH_BASE = "https://merchant-api.ifood.com.br/authentication/v1.0/oauth";
    private static final String API_BASE = "https://merchant-api.ifood.com.br";
    private static final String CREDENTIAL_PURPOSE = "delivery:IFOOD";
    private static final Logger logger = LoggerFactory.getLogger(IfoodIntegrationService.class);

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final TenantProvisioningService tenants;
    private final RestClient restClient;

    public IfoodIntegrationService(JdbcTemplate jdbc, ObjectMapper mapper, TenantProvisioningService tenants) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.tenants = tenants;

        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(5));
        requestFactory.setReadTimeout(Duration.ofSeconds(20));
        this.restClient = RestClient.builder().requestFactory(requestFactory).build();
    }

    public Map<String, Object> startAuthorization(String tenantId) {
        Integration integration = loadIntegration(tenantId);
        requireCredentials(integration.credentials());

        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("clientId", text(integration.credentials(), "client_id"));
        JsonNode response = postForm(AUTH_BASE + "/userCode", form, "gerar o código de autorização");

        String userCode = requiredText(response, "userCode");
        String verifier = requiredText(response, "authorizationCodeVerifier");
        long expiresIn = response.path("expiresIn").asLong(600);
        if (expiresIn <= 0 || expiresIn > 3600) {
            throw new IllegalStateException("O iFood retornou uma validade de código temporário inválida.");
        }
        String verificationUrl = trustedVerificationUrl(
                optionalText(response, "verificationUrlComplete")
                        .orElseGet(() -> optionalText(response, "verificationUrl")
                                .orElse("https://portal.ifood.com.br/apps/code")),
                userCode);

        Map<String, Object> updated = new LinkedHashMap<>(integration.credentials());
        updated.put("authorization_code_verifier", verifier);
        updated.put("authorization_code_verifier_expires_at", Instant.now().plusSeconds(expiresIn).getEpochSecond());
        saveCredentials(tenantId, updated);
        jdbc.update("""
                UPDATE tenant_delivery_integrations
                SET status = 'PENDING_AUTHORIZATION', updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """, tenantId, PLATFORM);

        return Map.of(
                "status", "PENDING_AUTHORIZATION",
                "user_code", userCode,
                "verification_url", verificationUrl,
                "expires_in", expiresIn);
    }

    public Map<String, Object> completeAuthorization(String tenantId, String authorizationCode) {
        String code = authorizationCode == null ? "" : authorizationCode.trim();
        if (code.isBlank() || code.length() > 2048) {
            throw new IllegalArgumentException("Informe um código de autorização válido do Portal do Parceiro.");
        }

        Integration integration = loadIntegration(tenantId);
        Map<String, Object> credentials = new LinkedHashMap<>(integration.credentials());
        requireCredentials(credentials);
        String verifier = text(credentials, "authorization_code_verifier");
        if (verifier.isBlank()) {
            throw new IllegalStateException("Gere um novo código temporário antes de concluir a autorização.");
        }
        if (number(credentials, "authorization_code_verifier_expires_at") <= Instant.now().getEpochSecond()) {
            credentials.remove("authorization_code_verifier");
            credentials.remove("authorization_code_verifier_expires_at");
            saveCredentials(tenantId, credentials);
            throw new IllegalStateException("O código temporário expirou. Gere um novo antes de concluir a autorização.");
        }

        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grantType", "authorization_code");
        form.add("clientId", text(credentials, "client_id"));
        form.add("clientSecret", text(credentials, "client_secret"));
        form.add("authorizationCode", code);
        form.add("authorizationCodeVerifier", verifier);
        JsonNode token = postForm(AUTH_BASE + "/token", form, "trocar o código por tokens");

        storeTokenResponse(credentials, token);
        credentials.remove("authorization_code_verifier");
        credentials.remove("authorization_code_verifier_expires_at");
        saveCredentials(tenantId, credentials);
        jdbc.update("""
                UPDATE tenant_delivery_integrations
                SET status = 'AUTHORIZED', updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """, tenantId, PLATFORM);
        return Map.of("status", "AUTHORIZED", "message", "Loja de teste autorizada. Valide a conexão para listar catálogos.");
    }

    public Map<String, Object> testConnection(String tenantId) {
        Integration integration = loadIntegration(tenantId);
        String merchantId = validateMerchantId(integration.merchantId());
        Map<String, Object> credentials = validAccessCredentials(tenantId, integration.credentials());
        JsonNode catalogs = getJson(apiUrl("/catalog/v2.0/merchants/" + merchantId + "/catalogs"),
                text(credentials, "access_token"), "consultar os catálogos da loja");
        if (!catalogs.isArray()) {
            throw new IllegalStateException("O iFood retornou um formato inesperado ao consultar catálogos.");
        }

        List<Map<String, Object>> summaries = new ArrayList<>();
        for (JsonNode catalog : catalogs) {
            Map<String, Object> summary = new LinkedHashMap<>();
            summary.put("catalog_id", optionalText(catalog, "catalogId")
                    .or(() -> optionalText(catalog, "id"))
                    .orElse(""));
            summary.put("status", optionalText(catalog, "status").orElse(""));
            summary.put("contexts", catalog.path("context").isArray()
                    ? mapper.convertValue(catalog.path("context"), List.class)
                    : List.of());
            summaries.add(summary);
        }
        jdbc.update("""
                UPDATE tenant_delivery_integrations
                SET status = 'ACTIVE', updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """, tenantId, PLATFORM);
        return Map.of(
                "status", "CONNECTED",
                "merchant_id", merchantId,
                "catalog_count", summaries.size(),
                "catalogs", summaries);
    }

    public List<Map<String, String>> listAuthorizedMerchants(String tenantId) {
        Map<String, Object> credentials = validAccessCredentials(tenantId, loadIntegration(tenantId).credentials());
        List<Map<String, String>> merchants = new ArrayList<>();
        for (int page = 1; page <= 100; page++) {
            JsonNode response = getJson(API_BASE + "/merchant/v1.0/merchants?page=" + page + "&size=100",
                    text(credentials, "access_token"), "listar as lojas autorizadas");
            JsonNode merchantList = response.isArray() ? response : response.path("merchants");
            if (!merchantList.isArray()) {
                throw new IllegalStateException("O iFood retornou um formato inesperado ao listar as lojas autorizadas.");
            }
            for (JsonNode merchant : merchantList) {
                String id = optionalText(merchant, "id")
                        .or(() -> optionalText(merchant, "merchantId"))
                        .orElse("");
                if (id.isBlank()) continue;
                String name = optionalText(merchant, "name")
                        .or(() -> optionalText(merchant, "tradingName"))
                        .or(() -> optionalText(merchant, "corporateName"))
                        .orElse("Loja iFood");
                merchants.add(Map.of("merchant_id", id, "name", name));
            }
            if (merchantList.size() < 100) return merchants;
        }
        throw new IllegalStateException("A lista de lojas iFood excede o limite de páginas suportado.");
    }

    public void selectMerchant(String tenantId, String merchantId) {
        String selected = validateMerchantId(merchantId);
        List<Map<String, String>> merchants = listAuthorizedMerchants(tenantId);
        boolean belongsToAuthorizedApp = merchants.stream()
                .anyMatch(merchant -> selected.equals(merchant.get("merchant_id")));
        if (!belongsToAuthorizedApp) {
            throw new IllegalArgumentException(
                    "Esse Merchant ID não está entre as lojas autorizadas para esta aplicação iFood.");
        }
        jdbc.update("""
                UPDATE tenant_delivery_integrations
                SET merchant_id = ?, status = 'AUTHORIZED', updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """, selected, tenantId, PLATFORM);
    }

    public Map<String, Object> syncCatalog(String tenantId) {
        Integration integration = loadIntegration(tenantId);
        String merchantId = validateMerchantId(integration.merchantId());
        Map<String, Object> credentials = validAccessCredentials(tenantId, integration.credentials());
        String accessToken = text(credentials, "access_token");

        List<CatalogItem> items = jdbc.query("""
                SELECT item_id, name, description, category, price, available
                FROM tenant_delivery_catalog_items
                WHERE tenant_id = ?
                ORDER BY category, name
                """, (rs, row) -> new CatalogItem(
                rs.getObject("item_id", UUID.class),
                rs.getString("name"),
                rs.getString("description"),
                rs.getString("category"),
                rs.getBigDecimal("price"),
                rs.getBoolean("available")), tenantId);
        if (items.isEmpty()) {
            throw new IllegalStateException("Cadastre ao menos um item no cardápio do negócio antes de publicar.");
        }

        try {
            String catalogId = loadAvailableCatalogId(merchantId, accessToken);
            Map<String, String> categories = loadCategories(merchantId, catalogId, accessToken);
            int createdCategories = 0;
            int publishedItems = 0;
            for (CatalogItem item : items) {
                String categoryId = categories.get(item.category().toLowerCase(Locale.ROOT));
                if (categoryId == null) {
                    categoryId = createCategory(merchantId, catalogId, accessToken, item.category());
                    categories.put(item.category().toLowerCase(Locale.ROOT), categoryId);
                    createdCategories++;
                }
                publishItem(merchantId, accessToken, item, categoryId, tenantId);
                publishedItems++;
            }
            jdbc.update("""
                    UPDATE tenant_delivery_integrations
                    SET catalog_sync_status = 'SYNCED',
                        last_catalog_sync_at = CURRENT_TIMESTAMP,
                        status = 'ACTIVE',
                        updated_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND platform = ?
                    """, tenantId, PLATFORM);
            return Map.of(
                    "status", "PUBLISHED",
                    "merchant_id", merchantId,
                    "items_published", publishedItems,
                    "categories_created", createdCategories,
                    "message", "O iFood aceitou as solicitações de publicação do catálogo.");
        } catch (RuntimeException exception) {
            jdbc.update("""
                    UPDATE tenant_delivery_integrations
                    SET catalog_sync_status = 'FAILED', updated_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND platform = ?
                    """, tenantId, PLATFORM);
            throw exception;
        }
    }

    public List<Map<String, String>> listCategories(String tenantId) {
        Integration integration = loadIntegration(tenantId);
        String merchantId = validateMerchantId(integration.merchantId());
        Map<String, Object> credentials = validAccessCredentials(tenantId, integration.credentials());
        String catalogId = loadAvailableCatalogId(merchantId, text(credentials, "access_token"));
        JsonNode categories = getCatalogCategories(merchantId, catalogId, text(credentials, "access_token"));
        List<Map<String, String>> result = new ArrayList<>();
        for (JsonNode category : categories) {
            String name = optionalText(category, "name").orElse("");
            String id = optionalText(category, "id").orElse("");
            if (!name.isBlank() && !id.isBlank()) result.add(Map.of("id", id, "name", name));
        }
        return result;
    }

    public Map<String, Object> importCatalog(String tenantId) {
        Integration integration = loadIntegration(tenantId);
        String merchantId = validateMerchantId(integration.merchantId());
        Map<String, Object> credentials = validAccessCredentials(tenantId, integration.credentials());
        String accessToken = text(credentials, "access_token");
        String catalogId = loadAvailableCatalogId(merchantId, accessToken);
        JsonNode categories = getCatalogCategories(merchantId, catalogId, accessToken);
        Map<String, ImportedCatalogItem> itemsByExternalId = new LinkedHashMap<>();
        int skippedItems = 0;
        int categoriesRead = 0;

        for (JsonNode category : categories) {
            String categoryId = optionalText(category, "id").orElse("");
            String categoryName = optionalText(category, "name").orElse("");
            if (categoryId.isBlank() || categoryName.isBlank()) continue;
            categoriesRead++;

            String encodedCategoryId = java.net.URLEncoder.encode(categoryId, StandardCharsets.UTF_8)
                    .replace("+", "%20");
            JsonNode response = getJson(apiUrl("/catalog/v2.0/merchants/" + merchantId
                            + "/categories/" + encodedCategoryId + "/items"),
                    accessToken, "importar os itens da categoria " + categoryName);
            JsonNode categoryItems = response.isArray() ? response : response.path("items");
            if (!categoryItems.isArray()) {
                throw new IllegalStateException("O iFood retornou um formato inesperado ao importar itens.");
            }
            for (JsonNode entry : categoryItems) {
                Optional<ImportedCatalogItem> importedItem = parseCatalogItem(tenantId, categoryName, entry);
                if (importedItem.isEmpty()) {
                    skippedItems++;
                    continue;
                }
                itemsByExternalId.putIfAbsent(importedItem.get().externalId(), importedItem.get());
            }
        }

        for (ImportedCatalogItem item : itemsByExternalId.values()) {
            jdbc.update("""
                    INSERT INTO tenant_delivery_catalog_items
                      (tenant_id, item_id, name, description, category, price, available, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT (tenant_id, item_id) DO UPDATE SET
                      name = EXCLUDED.name,
                      description = EXCLUDED.description,
                      category = EXCLUDED.category,
                      price = EXCLUDED.price,
                      available = EXCLUDED.available,
                      updated_at = CURRENT_TIMESTAMP
                    """, tenantId, item.id(), item.name(), item.description(), item.category(),
                    item.price(), item.available());
        }
        jdbc.update("""
                UPDATE tenant_delivery_integrations
                SET catalog_sync_status = 'IMPORTED',
                    last_catalog_sync_at = CURRENT_TIMESTAMP,
                    updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """, tenantId, PLATFORM);

        return Map.of(
                "status", itemsByExternalId.isEmpty() ? "NO_IMPORTABLE_ITEMS" : "IMPORTED",
                "categories_read", categoriesRead,
                "items_imported", itemsByExternalId.size(),
                "items_skipped", skippedItems,
                "message", itemsByExternalId.isEmpty()
                        ? "Nenhum item simples e compatível foi encontrado para importar. Itens com opções ou dados incompletos foram ignorados."
                        : "Catálogo iFood importado para Produtos no Grid. A importação pode ser repetida sem duplicar os mesmos itens.");
    }

    Optional<ImportedCatalogItem> parseCatalogItem(String tenantId, String categoryName, JsonNode entry) {
        JsonNode item = entry.path("item").isObject() ? entry.path("item") : entry;
        JsonNode products = entry.path("products").isArray()
                ? entry.path("products")
                : item.path("products");
        JsonNode product;
        if (products.isArray() && products.size() == 1) {
            product = products.get(0);
        } else if (products.isMissingNode() || products.isNull() || products.isEmpty()) {
            product = item;
        } else {
            return Optional.empty();
        }
        JsonNode optionGroups = entry.path("optionGroups").isArray()
                ? entry.path("optionGroups")
                : item.path("optionGroups");
        JsonNode options = entry.path("options").isArray()
                ? entry.path("options")
                : item.path("options");
        String externalId = optionalText(item, "id")
                .or(() -> optionalText(entry, "itemId")).orElse("");
        String status = optionalText(item, "status")
                .or(() -> optionalText(entry, "status")).orElse("");
        BigDecimal price = catalogPrice(item.path("price"));
        if (externalId.isBlank()
                || !optionGroups.isMissingNode() && !optionGroups.isEmpty()
                || !options.isMissingNode() && !options.isEmpty()
                || !Set.of("AVAILABLE", "UNAVAILABLE").contains(status.toUpperCase(Locale.ROOT))
                || price == null || price.signum() < 0
                || price.compareTo(new BigDecimal("99999999.99")) > 0) {
            return Optional.empty();
        }

        String name = optionalText(product, "name").orElse("");
        String description = optionalText(product, "description").orElse("");
        if (name.isBlank() || name.length() > 160 || description.length() > 1000
                || categoryName.isBlank() || categoryName.length() > 80) {
            return Optional.empty();
        }
        UUID localId = UUID.nameUUIDFromBytes((tenantId + ":ifood:" + externalId)
                .getBytes(StandardCharsets.UTF_8));
        return Optional.of(new ImportedCatalogItem(
                externalId, localId, name, description, categoryName, price,
                "AVAILABLE".equalsIgnoreCase(status)));
    }

    private String loadAvailableCatalogId(String merchantId, String accessToken) {
        JsonNode catalogs = getJson(apiUrl("/catalog/v2.0/merchants/" + merchantId + "/catalogs"),
                accessToken, "listar os catálogos da loja");
        if (!catalogs.isArray()) {
            throw new IllegalStateException("O iFood retornou um formato inesperado ao listar catálogos.");
        }
        for (JsonNode catalog : catalogs) {
            String status = optionalText(catalog, "status").orElse("");
            String catalogId = optionalText(catalog, "catalogId")
                    .or(() -> optionalText(catalog, "id"))
                    .orElse("");
            if (!catalogId.isBlank() && "AVAILABLE".equalsIgnoreCase(status)) return catalogId;
        }
        throw new IllegalStateException("A loja autorizada não possui um catálogo AVAILABLE para publicação.");
    }

    private Map<String, String> loadCategories(String merchantId, String catalogId, String accessToken) {
        JsonNode response = getCatalogCategories(merchantId, catalogId, accessToken);
        Map<String, String> categories = new HashMap<>();
        for (JsonNode category : response) {
            String name = optionalText(category, "name").orElse("");
            String id = optionalText(category, "id").orElse("");
            if (!name.isBlank() && !id.isBlank()) categories.put(name.toLowerCase(Locale.ROOT), id);
        }
        return categories;
    }

    private JsonNode getCatalogCategories(String merchantId, String catalogId, String accessToken) {
        JsonNode response = getJson(apiUrl("/catalog/v2.0/merchants/" + merchantId
                        + "/catalogs/" + catalogId + "/categories"),
                accessToken, "listar as categorias");
        if (!response.isArray()) {
            throw new IllegalStateException("O iFood retornou um formato inesperado ao listar categorias.");
        }
        return response;
    }

    private BigDecimal catalogPrice(JsonNode price) {
        JsonNode value = price != null && price.isObject() ? price.get("value") : price;
        if (value == null || value.isNull()) return null;
        if (value.isNumber()) return value.decimalValue();
        if (value.isTextual()) {
            try {
                return new BigDecimal(value.asText());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private String createCategory(String merchantId, String catalogId, String accessToken, String name) {
        JsonNode body = mapper.createObjectNode()
                .put("name", name)
                .put("status", "AVAILABLE")
                .put("template", "DEFAULT");
        JsonNode response = requestJson(
                "POST", apiUrl("/catalog/v2.0/merchants/" + merchantId
                        + "/catalogs/" + catalogId + "/categories"),
                accessToken, body, "criar uma categoria");
        return requiredText(response, "id");
    }

    private void publishItem(String merchantId, String accessToken, CatalogItem catalogItem,
                             String categoryId, String tenantId) {
        UUID productId = UUID.nameUUIDFromBytes(
                (tenantId + ":" + catalogItem.id() + ":ifood-product").getBytes(StandardCharsets.UTF_8));
        String externalCode = "alex-" + catalogItem.id();
        ObjectNode item = mapper.createObjectNode()
                .put("id", catalogItem.id().toString())
                .put("type", "DEFAULT")
                .put("categoryId", categoryId)
                .put("status", catalogItem.available() ? "AVAILABLE" : "UNAVAILABLE");
        item.set("price", mapper.createObjectNode().put("value", catalogItem.price()));
        item.put("externalCode", externalCode);

        ObjectNode product = mapper.createObjectNode()
                .put("id", productId.toString())
                .put("name", catalogItem.name())
                .put("description", catalogItem.description())
                .put("externalCode", externalCode);
        ObjectNode payload = mapper.createObjectNode();
        payload.set("item", item);
        payload.set("products", mapper.createArrayNode().add(product));
        payload.set("optionGroups", mapper.createArrayNode());
        payload.set("options", mapper.createArrayNode());
        requestJson(
                "PUT", apiUrl("/catalog/v2.0/merchants/" + merchantId + "/items"),
                accessToken, payload, "publicar um item");
    }

    private Map<String, Object> validAccessCredentials(String tenantId, Map<String, Object> source) {
        Map<String, Object> credentials = new LinkedHashMap<>(source);
        if (text(credentials, "access_token").isBlank()) {
            throw new IllegalStateException("Autorize a loja de teste do iFood antes de continuar.");
        }
        long expiresAt = number(credentials, "access_token_expires_at");
        if (expiresAt > Instant.now().plusSeconds(120).getEpochSecond()) return credentials;

        String refreshToken = text(credentials, "refresh_token");
        if (refreshToken.isBlank()) {
            throw new IllegalStateException("O token expirou. Refaça a autorização distribuída do iFood.");
        }
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grantType", "refresh_token");
        form.add("clientId", text(credentials, "client_id"));
        form.add("clientSecret", text(credentials, "client_secret"));
        form.add("refreshToken", refreshToken);
        JsonNode token = postForm(AUTH_BASE + "/token", form, "renovar o token");
        storeTokenResponse(credentials, token);
        saveCredentials(tenantId, credentials);
        return credentials;
    }

    private void storeTokenResponse(Map<String, Object> credentials, JsonNode token) {
        String accessToken = requiredText(token, "accessToken");
        long expiresIn = token.path("expiresIn").asLong(0);
        if (expiresIn <= 0) throw new IllegalStateException("O iFood retornou um prazo de token inválido.");
        credentials.put("access_token", accessToken);
        tokenText(token, "refreshToken").ifPresent(value -> credentials.put("refresh_token", value));
        credentials.put("access_token_expires_at", Instant.now().plusSeconds(expiresIn).getEpochSecond());
    }

    private Integration loadIntegration(String tenantId) {
        List<Integration> rows = jdbc.query("""
                SELECT merchant_id, encrypted_credentials
                FROM tenant_delivery_integrations
                WHERE tenant_id = ? AND platform = ?
                """, (rs, row) -> {
            try {
                String storedValue = rs.getString("encrypted_credentials");
                String ciphertext;
                if (storedValue != null && storedValue.stripLeading().startsWith("{")) {
                    Map<String, Object> stored = mapper.readValue(
                            storedValue, new com.fasterxml.jackson.core.type.TypeReference<>() {});
                    Object encoded = stored.get("ciphertext");
                    if (!(encoded instanceof String value)) {
                        throw new IllegalStateException("Credenciais da integração iFood estão em formato inválido.");
                    }
                    ciphertext = value;
                } else {
                    // Earlier versions stored the encrypted Base64 value directly instead of wrapping it in JSON.
                    ciphertext = storedValue;
                }
                if (ciphertext == null || ciphertext.isBlank()) {
                    throw new IllegalStateException("Credenciais da integração iFood estão em formato inválido.");
                }
                return new Integration(rs.getString("merchant_id"),
                        tenants.decryptTenantData(CREDENTIAL_PURPOSE, ciphertext));
            } catch (Exception exception) {
                if (exception instanceof IllegalStateException stateException) throw stateException;
                throw new IllegalStateException("Não foi possível ler com segurança a configuração iFood.", exception);
            }
        }, tenantId, PLATFORM);
        if (rows.isEmpty()) {
            throw new IllegalStateException("Configure primeiro as credenciais da aplicação iFood no Hub de Delivery.");
        }
        return rows.getFirst();
    }

    private void saveCredentials(String tenantId, Map<String, Object> credentials) {
        try {
            String ciphertext = tenants.encryptTenantData(CREDENTIAL_PURPOSE, credentials);
            String json = mapper.writeValueAsString(Map.of("ciphertext", ciphertext));
            jdbc.update("""
                    UPDATE tenant_delivery_integrations
                    SET encrypted_credentials = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND platform = ?
                    """, json, tenantId, PLATFORM);
        } catch (Exception exception) {
            throw new IllegalStateException("Não foi possível proteger as credenciais iFood.");
        }
    }

    private void requireCredentials(Map<String, Object> credentials) {
        if (text(credentials, "client_id").isBlank() || text(credentials, "client_secret").isBlank()) {
            throw new IllegalStateException("Informe Client ID e Client Secret da aplicação distribuída iFood.");
        }
    }

    private String validateMerchantId(String merchantId) {
        if (merchantId == null || !merchantId.matches("[A-Za-z0-9._-]{1,100}")) {
            throw new IllegalStateException("Informe um Merchant ID válido para a loja de teste iFood.");
        }
        return merchantId;
    }

    private String trustedVerificationUrl(String rawUrl, String userCode) {
        try {
            java.net.URI uri = java.net.URI.create(rawUrl);
            if (!"https".equalsIgnoreCase(uri.getScheme())
                    || !"portal.ifood.com.br".equalsIgnoreCase(uri.getHost())
                    || uri.getUserInfo() != null
                    || (uri.getPort() != -1 && uri.getPort() != 443)) {
                throw new IllegalStateException("O iFood retornou um endereço de autorização inesperado.");
            }
            return rawUrl;
        } catch (IllegalArgumentException exception) {
            return "https://portal.ifood.com.br/apps/code?c=" + java.net.URLEncoder.encode(userCode, StandardCharsets.UTF_8);
        }
    }

    private JsonNode postForm(String url, MultiValueMap<String, String> form, String operation) {
        try {
            JsonNode body = restClient.post().uri(url).contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form).retrieve().body(JsonNode.class);
            if (body == null) throw new IllegalStateException("Resposta vazia ao " + operation + " no iFood.");
            return body;
        } catch (RestClientResponseException exception) {
            logUpstreamFailure("POST", url, operation, exception);
            throw new IfoodApiException("iFood recusou " + operation + " (HTTP "
                    + exception.getStatusCode().value() + ").");
        } catch (org.springframework.web.client.RestClientException exception) {
            throw new IfoodApiException("Não foi possível alcançar o iFood para " + operation + ".");
        }
    }

    private JsonNode getJson(String url, String accessToken, String operation) {
        try {
            JsonNode body = restClient.get().uri(url).headers(headers -> headers.setBearerAuth(accessToken))
                    .retrieve().body(JsonNode.class);
            if (body == null) throw new IllegalStateException("Resposta vazia ao " + operation + " no iFood.");
            return body;
        } catch (RestClientResponseException exception) {
            String route = url.startsWith(API_BASE) ? url.substring(API_BASE.length()) : "<endpoint>";
            logUpstreamFailure("GET", url, operation, exception);
            throw new IfoodApiException("iFood recusou " + operation + " (HTTP "
                    + exception.getStatusCode().value() + ", rota " + route + ").");
        } catch (org.springframework.web.client.RestClientException exception) {
            throw new IfoodApiException("Não foi possível alcançar o iFood para " + operation + ".");
        }
    }

    private JsonNode requestJson(String method, String url, String accessToken, JsonNode body, String operation) {
        try {
            RestClient.RequestBodySpec request = restClient.method(org.springframework.http.HttpMethod.valueOf(method))
                    .uri(url)
                    .headers(headers -> headers.setBearerAuth(accessToken))
                    .contentType(MediaType.APPLICATION_JSON);
            JsonNode response = request.body(body).retrieve().body(JsonNode.class);
            return response == null ? mapper.createObjectNode() : response;
        } catch (RestClientResponseException exception) {
            logUpstreamFailure(method, url, operation, exception);
            throw new IfoodApiException("iFood recusou " + operation + " (HTTP "
                    + exception.getStatusCode().value() + ").");
        } catch (org.springframework.web.client.RestClientException exception) {
            throw new IfoodApiException("Não foi possível alcançar o iFood para " + operation + ".");
        }
    }

    private void logUpstreamFailure(String method, String url, String operation,
                                    RestClientResponseException exception) {
        String route = url.startsWith(API_BASE) ? url.substring(API_BASE.length()) : "<endpoint>";
        org.springframework.http.HttpHeaders headers = exception.getResponseHeaders();
        String requestId = headers == null ? null : headers.getFirst("X-Request-ID");
        if (requestId == null && headers != null) requestId = headers.getFirst("X-Correlation-ID");
        if (requestId == null && headers != null) requestId = headers.getFirst("X-iFood-Request-ID");
        if (requestId != null) {
            requestId = requestId.replaceAll("[^A-Za-z0-9._:-]", "");
            if (requestId.length() > 128) requestId = requestId.substring(0, 128);
        }
        String safeOperation = operation.replaceAll("[\\r\\n\\t]", " ");
        if (safeOperation.length() > 160) safeOperation = safeOperation.substring(0, 160);
        logger.warn("IFOOD_UPSTREAM_FAILURE method={} route={} operation={} status={} requestId={}",
                method, route, safeOperation, exception.getStatusCode().value(),
                requestId == null || requestId.isBlank() ? "unavailable" : requestId);
    }

    private String apiUrl(String path) {
        return API_BASE + path;
    }

    private String requiredText(JsonNode node, String field) {
        String value = optionalText(node, field).orElse("");
        if (value.isBlank()) throw new IllegalStateException("Resposta do iFood sem o campo obrigatório " + field + ".");
        return value;
    }

    private Optional<String> optionalText(JsonNode node, String field) {
        JsonNode value = node == null ? null : node.get(field);
        return value != null && value.isTextual() ? Optional.of(value.asText()) : Optional.empty();
    }

    private Optional<String> tokenText(JsonNode node, String field) {
        return optionalText(node, field).filter(value -> !value.isBlank());
    }

    private String text(Map<String, Object> values, String key) {
        Object value = values.get(key);
        return value instanceof String string ? string.trim() : "";
    }

    private long number(Map<String, Object> values, String key) {
        Object value = values.get(key);
        return value instanceof Number number ? number.longValue() : 0L;
    }

    public static class IfoodApiException extends RuntimeException {
        public IfoodApiException(String message) {
            super(message);
        }
    }

    private record Integration(String merchantId, Map<String, Object> credentials) {}

    record ImportedCatalogItem(String externalId, UUID id, String name, String description,
                               String category, BigDecimal price, boolean available) {}

    private record CatalogItem(UUID id, String name, String description, String category,
                               java.math.BigDecimal price, boolean available) {}
}
