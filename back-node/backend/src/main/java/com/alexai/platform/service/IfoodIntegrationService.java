/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

@Service
public class IfoodIntegrationService {

  private static final String PLATFORM = "IFOOD";
  private static final String AUTH_BASE =
      "https://merchant-api.ifood.com.br/authentication/v1.0/oauth";
  private static final String API_BASE = "https://merchant-api.ifood.com.br";
  private static final String CREDENTIAL_PURPOSE = "delivery:IFOOD";
  private static final Logger logger = LoggerFactory.getLogger(IfoodIntegrationService.class);

  private final JdbcTemplate jdbc;
  private final ObjectMapper mapper;
  private final TenantProvisioningService tenants;
  private final PlatformDeliveryIntegrationService platformIntegrationService;
  private final RestClient restClient;

  public IfoodIntegrationService(
      JdbcTemplate jdbc,
      ObjectMapper mapper,
      TenantProvisioningService tenants,
      PlatformDeliveryIntegrationService platformIntegrationService) {
    this.jdbc = jdbc;
    this.mapper = mapper;
    this.tenants = tenants;
    this.platformIntegrationService = platformIntegrationService;

    SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
    requestFactory.setConnectTimeout(Duration.ofSeconds(5));
    requestFactory.setReadTimeout(Duration.ofSeconds(20));
    this.restClient = RestClient.builder().requestFactory(requestFactory).build();
  }

  private String responseErrorDetail(RestClientResponseException exception) {
    String responseBody = exception.getResponseBodyAsString();
    if (responseBody == null || responseBody.isBlank())
      return "A API não informou detalhes adicionais.";
    try {
      JsonNode error = mapper.readTree(responseBody);
      for (String field : List.of("message", "error", "description", "detail", "title")) {
        Optional<String> value = firstText(error, field);
        if (value.isPresent()) return safeErrorText(value.get());
      }
      JsonNode errors = error.path("errors");
      if (errors.isArray() && !errors.isEmpty()) {
        return safeErrorText(errors.toString());
      }
      return safeErrorText(error.toString());
    } catch (com.fasterxml.jackson.core.JsonProcessingException ignored) {
      return safeErrorText(responseBody);
    }
  }

  private String safeErrorText(String value) {
    String sanitized = value.replaceAll("[\\r\\n\\t]", " ").trim();
    if (sanitized.length() > 500) sanitized = sanitized.substring(0, 500) + "…";
    return sanitized;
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
      throw new IllegalStateException(
          "O iFood retornou uma validade de código temporário inválida.");
    }
    String verificationUrl =
        trustedVerificationUrl(
            optionalText(response, "verificationUrlComplete")
                .orElseGet(
                    () ->
                        optionalText(response, "verificationUrl")
                            .orElse("https://portal.ifood.com.br/apps/code")),
            userCode);

    Map<String, Object> updated = new LinkedHashMap<>(integration.credentials());
    updated.put("authorization_code_verifier", verifier);
    updated.put(
        "authorization_code_verifier_expires_at",
        Instant.now().plusSeconds(expiresIn).getEpochSecond());
    saveCredentials(tenantId, updated);
    jdbc.update(
        """
                UPDATE tenant_delivery_integrations
                SET status = 'PENDING_AUTHORIZATION', updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """,
        tenantId,
        PLATFORM);

    return Map.of(
        "status", "PENDING_AUTHORIZATION",
        "user_code", userCode,
        "verification_url", verificationUrl,
        "expires_in", expiresIn);
  }

  public Map<String, Object> completeAuthorization(String tenantId, String authorizationCode) {
    String code = authorizationCode == null ? "" : authorizationCode.trim();
    if (code.isBlank() || code.length() > 2048) {
      throw new IllegalArgumentException(
          "Informe um código de autorização válido do Portal do Parceiro.");
    }

    Integration integration = loadIntegration(tenantId);
    Map<String, Object> credentials = new LinkedHashMap<>(integration.credentials());
    requireCredentials(credentials);
    String verifier = text(credentials, "authorization_code_verifier");
    if (verifier.isBlank()) {
      throw new IllegalStateException(
          "Gere um novo código temporário antes de concluir a autorização.");
    }
    if (number(credentials, "authorization_code_verifier_expires_at")
        <= Instant.now().getEpochSecond()) {
      credentials.remove("authorization_code_verifier");
      credentials.remove("authorization_code_verifier_expires_at");
      saveCredentials(tenantId, credentials);
      throw new IllegalStateException(
          "O código temporário expirou. Gere um novo antes de concluir a autorização.");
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
    jdbc.update(
        """
                UPDATE tenant_delivery_integrations
                SET status = 'AUTHORIZED', updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """,
        tenantId,
        PLATFORM);
    return Map.of(
        "status",
        "AUTHORIZED",
        "message",
        "Loja de teste autorizada. Valide a conexão para listar catálogos.");
  }

  public Map<String, Object> authenticateCentralized(String tenantId) {
    Integration integration = loadIntegration(tenantId);
    requireCredentials(integration.credentials());
    Map<String, Object> credentials = new LinkedHashMap<>(integration.credentials());

    MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
    form.add("grantType", "client_credentials");
    form.add("clientId", text(credentials, "client_id"));
    form.add("clientSecret", text(credentials, "client_secret"));

    JsonNode token = postForm(AUTH_BASE + "/token", form, "autenticar aplicação centralizada");
    storeTokenResponse(credentials, token);
    credentials.remove("authorization_code_verifier");
    credentials.remove("authorization_code_verifier_expires_at");
    saveCredentials(tenantId, credentials);

    jdbc.update(
        """
                UPDATE tenant_delivery_integrations
                SET status = 'AUTHORIZED', updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """,
        tenantId,
        PLATFORM);

    return Map.of(
        "status", "AUTHORIZED",
        "mode", "CENTRALIZED",
        "message",
            "Aplicação centralizada autenticada com sucesso! Token gerado diretamente via Client ID e Secret.");
  }

  public Map<String, Object> testConnection(String tenantId) {
    Integration integration = loadIntegration(tenantId);
    String merchantId = validateMerchantId(integration.merchantId());
    Map<String, Object> credentials = validAccessCredentials(tenantId, integration.credentials());
    JsonNode catalogs =
        getJson(
            apiUrl("/catalog/v2.0/merchants/" + merchantId + "/catalogs"),
            text(credentials, "access_token"),
            "consultar os catálogos da loja");
    if (!catalogs.isArray()) {
      throw new IllegalStateException(
          "O iFood retornou um formato inesperado ao consultar catálogos.");
    }

    List<Map<String, Object>> summaries = new ArrayList<>();
    for (JsonNode catalog : catalogs) {
      Map<String, Object> summary = new LinkedHashMap<>();
      summary.put(
          "catalog_id",
          optionalText(catalog, "catalogId").or(() -> optionalText(catalog, "id")).orElse(""));
      summary.put("status", optionalText(catalog, "status").orElse(""));
      summary.put(
          "contexts",
          catalog.path("context").isArray()
              ? mapper.convertValue(catalog.path("context"), List.class)
              : List.of());
      summaries.add(summary);
    }
    jdbc.update(
        """
                UPDATE tenant_delivery_integrations
                SET status = 'ACTIVE', updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """,
        tenantId,
        PLATFORM);
    return Map.of(
        "status",
        "CONNECTED",
        "merchant_id",
        merchantId,
        "catalog_count",
        summaries.size(),
        "catalogs",
        summaries);
  }

  public List<Map<String, String>> listAuthorizedMerchants(String tenantId) {
    Map<String, Object> credentials =
        validAccessCredentials(tenantId, loadIntegration(tenantId).credentials());
    List<Map<String, String>> merchants = new ArrayList<>();
    for (int page = 1; page <= 100; page++) {
      JsonNode response =
          getJson(
              API_BASE + "/merchant/v1.0/merchants?page=" + page + "&size=100",
              text(credentials, "access_token"),
              "listar as lojas autorizadas");
      JsonNode merchantList = response.isArray() ? response : response.path("merchants");
      if (!merchantList.isArray()) {
        throw new IllegalStateException(
            "O iFood retornou um formato inesperado ao listar as lojas autorizadas.");
      }
      for (JsonNode merchant : merchantList) {
        String id =
            optionalText(merchant, "id").or(() -> optionalText(merchant, "merchantId")).orElse("");
        if (id.isBlank()) continue;
        String name =
            optionalText(merchant, "name")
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
    boolean belongsToAuthorizedApp =
        merchants.stream().anyMatch(merchant -> selected.equals(merchant.get("merchant_id")));
    if (!belongsToAuthorizedApp) {
      throw new IllegalArgumentException(
          "Esse Merchant ID não está entre as lojas autorizadas para esta aplicação iFood.");
    }
    jdbc.update(
        """
                UPDATE tenant_delivery_integrations
                SET merchant_id = ?, status = 'AUTHORIZED', updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """,
        selected,
        tenantId,
        PLATFORM);
  }

  public Map<String, Object> syncCatalog(String tenantId) {
    Integration integration = loadIntegration(tenantId);
    String merchantId = validateMerchantId(integration.merchantId());
    Map<String, Object> credentials = validAccessCredentials(tenantId, integration.credentials());
    String accessToken = text(credentials, "access_token");

    List<CatalogItem> items =
        jdbc.query(
            """
                SELECT item_id, name, description, category, price, available,
                       ifood_item_id, ifood_product_id
                FROM tenant_delivery_catalog_items
                WHERE tenant_id = ? AND target_platforms @> '["IFOOD"]'::jsonb
                ORDER BY category, name
                """,
            (rs, row) ->
                new CatalogItem(
                    rs.getObject("item_id", UUID.class),
                    rs.getString("name"),
                    rs.getString("description"),
                    rs.getString("category"),
                    rs.getBigDecimal("price"),
                    rs.getBoolean("available"),
                    rs.getString("ifood_item_id"),
                    rs.getString("ifood_product_id")),
            tenantId);
    if (items.isEmpty()) {
      throw new IllegalStateException(
          "Cadastre ao menos um item no cardápio do negócio antes de publicar.");
    }
    Optional<CatalogItem> zeroPriceItem =
        items.stream()
            .filter(item -> item.price() == null || item.price().signum() <= 0)
            .findFirst();
    if (zeroPriceItem.isPresent()) {
      throw new IllegalStateException(
          "O produto \""
              + zeroPriceItem.get().name()
              + "\" está sem preço válido. Corrija o preço para um valor maior que zero antes de publicar.");
    }

    try {
      String catalogId = loadAvailableCatalogId(merchantId, accessToken);
      Map<String, IfoodCategoryRef> categories = loadCategories(merchantId, catalogId, accessToken);
      int createdCategories = 0;
      int publishedItems = 0;
      for (CatalogItem item : items) {
        String categoryKey = item.category().toLowerCase(Locale.ROOT);
        IfoodCategoryRef category = categories.get(categoryKey);
        if (category == null) {
          category = createCategory(merchantId, catalogId, accessToken, item.category());
          categories.put(categoryKey, category);
          createdCategories++;
        }
        publishItem(merchantId, accessToken, item, category, tenantId);
        publishedItems++;
      }
      jdbc.update(
          """
                    UPDATE tenant_delivery_integrations
                    SET catalog_sync_status = 'SYNCED',
                        last_catalog_sync_at = CURRENT_TIMESTAMP,
                        status = 'ACTIVE',
                        updated_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND platform = ?
                    """,
          tenantId,
          PLATFORM);
      return Map.of(
          "status", "PUBLISHED",
          "merchant_id", merchantId,
          "items_published", publishedItems,
          "categories_created", createdCategories,
          "message", "O iFood aceitou as solicitações de publicação do catálogo.");
    } catch (RuntimeException exception) {
      jdbc.update(
          """
                    UPDATE tenant_delivery_integrations
                    SET catalog_sync_status = 'FAILED', updated_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND platform = ?
                    """,
          tenantId,
          PLATFORM);
      throw exception;
    }
  }

  public List<Map<String, String>> listCategories(String tenantId) {
    Integration integration = loadIntegration(tenantId);
    String merchantId = validateMerchantId(integration.merchantId());
    Map<String, Object> credentials = validAccessCredentials(tenantId, integration.credentials());
    String catalogId = loadAvailableCatalogId(merchantId, text(credentials, "access_token"));
    JsonNode categories =
        getCatalogCategories(merchantId, catalogId, text(credentials, "access_token"));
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
    List<Map<String, String>> skippedItems = new ArrayList<>();
    int categoriesRead = 0;

    for (JsonNode category : categories) {
      String categoryId = optionalText(category, "id").orElse("");
      String categoryName = optionalText(category, "name").orElse("");
      if (categoryId.isBlank() || categoryName.isBlank()) continue;
      categoriesRead++;

      String encodedCategoryId =
          java.net.URLEncoder.encode(categoryId, StandardCharsets.UTF_8).replace("+", "%20");
      JsonNode response =
          getJson(
              apiUrl(
                  "/catalog/v2.0/merchants/"
                      + merchantId
                      + "/categories/"
                      + encodedCategoryId
                      + "/items"),
              accessToken,
              "importar os itens da categoria " + categoryName);
      JsonNode categoryItems = response.isArray() ? response : response.path("items");
      if (!categoryItems.isArray()) {
        throw new IllegalStateException(
            "O iFood retornou um formato inesperado ao importar itens.");
      }
      for (JsonNode entry : categoryItems) {
        String externalId = itemId(entry);
        JsonNode fullItem =
            externalId.isBlank()
                ? entry
                : getJson(
                    apiUrl(
                        "/catalog/v2.0/merchants/"
                            + merchantId
                            + "/items/"
                            + java.net.URLEncoder.encode(externalId, StandardCharsets.UTF_8)
                            + "/flat"),
                    accessToken,
                    "ler os detalhes do item " + externalId);
        CatalogParseResult parsed = parseCatalogItem(tenantId, categoryName, fullItem);
        parsed.items().forEach(item -> itemsByExternalId.putIfAbsent(item.externalId(), item));
        skippedItems.addAll(parsed.skipped());
      }
    }

    for (ImportedCatalogItem item : itemsByExternalId.values()) {
      UUID previousId =
          UUID.nameUUIDFromBytes(
              (tenantId + ":ifood:" + item.externalId()).getBytes(StandardCharsets.UTF_8));
      if (!previousId.equals(item.id())) {
        jdbc.update(
            """
                        UPDATE tenant_delivery_catalog_items legacy
                        SET item_id = ?
                        WHERE legacy.tenant_id = ? AND legacy.item_id = ?
                          AND NOT EXISTS (
                              SELECT 1 FROM tenant_delivery_catalog_items current
                              WHERE current.tenant_id = legacy.tenant_id AND current.item_id = ?
                          )
                        """,
            item.id(),
            tenantId,
            previousId,
            item.id());
      }
      jdbc.update(
          """
                    INSERT INTO tenant_delivery_catalog_items
                      (tenant_id, item_id, name, description, category, price, available,
                       ifood_item_id, ifood_product_id, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT (tenant_id, item_id) DO UPDATE SET
                      name = EXCLUDED.name,
                      description = EXCLUDED.description,
                      category = EXCLUDED.category,
                      price = EXCLUDED.price,
                      available = EXCLUDED.available,
                      ifood_item_id = COALESCE(EXCLUDED.ifood_item_id, tenant_delivery_catalog_items.ifood_item_id),
                      ifood_product_id = COALESCE(EXCLUDED.ifood_product_id, tenant_delivery_catalog_items.ifood_product_id),
                      updated_at = CURRENT_TIMESTAMP
                    """,
          tenantId,
          item.id(),
          item.name(),
          item.description(),
          item.category(),
          item.price(),
          item.available(),
          item.ifoodItemId(),
          item.ifoodProductId());
    }
    List<String> generatedNames =
        itemsByExternalId.values().stream()
            .filter(item -> item != null && item.nameGenerated())
            .map(item -> item.name())
            .toList();
    jdbc.update(
        """
                UPDATE tenant_delivery_integrations
                SET catalog_sync_status = 'IMPORTED',
                    last_catalog_sync_at = CURRENT_TIMESTAMP,
                    updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """,
        tenantId,
        PLATFORM);

    return Map.of(
        "status",
        itemsByExternalId.isEmpty() ? "NO_IMPORTABLE_ITEMS" : "IMPORTED",
        "categories_read",
        categoriesRead,
        "items_imported",
        itemsByExternalId.size(),
        "items_skipped",
        skippedItems.size(),
        "items_skipped_details",
        skippedItems,
        "items_with_generated_name",
        generatedNames,
        "message",
        itemsByExternalId.isEmpty()
            ? "Nenhum item pôde ser importado. Consulte o motivo e a ação sugerida em cada item."
            : "Catálogo iFood importado para Produtos no Grid. Variações reconhecíveis foram separadas em produtos; consulte os avisos e itens ignorados para ver o que precisa de revisão.");
  }

  CatalogParseResult parseCatalogItem(String tenantId, String categoryName, JsonNode entry) {
    JsonNode item = entry.path("item").isObject() ? entry.path("item") : entry;
    JsonNode products =
        entry.path("products").isArray() ? entry.path("products") : item.path("products");
    JsonNode optionGroups =
        entry.path("optionGroups").isArray()
            ? entry.path("optionGroups")
            : item.path("optionGroups");
    JsonNode options =
        entry.path("options").isArray() ? entry.path("options") : item.path("options");
    String externalId = optionalText(item, "id").or(() -> optionalText(entry, "itemId")).orElse("");
    String status = optionalText(item, "status").or(() -> optionalText(entry, "status")).orElse("");
    String itemLabel =
        firstText(item, "name", "itemName", "productName", "title")
            .or(() -> firstText(entry, "name", "itemName", "productName", "title"))
            .or(
                () ->
                    products.isArray() && !products.isEmpty()
                        ? firstText(products.get(0), "name", "itemName", "productName", "title")
                        : Optional.empty())
            .or(() -> firstText(item, "externalCode"))
            .orElse(externalId.isBlank() ? "Item sem identificador" : externalId);
    if (externalId.isBlank()) {
      return CatalogParseResult.skipped(
          itemLabel,
          "O item não contém identificador no catálogo iFood.",
          "Confira o item no Portal do Parceiro; ele precisa de um ID retornado pela API.");
    }
    if (!Set.of("AVAILABLE", "UNAVAILABLE").contains(status.toUpperCase(Locale.ROOT))) {
      return CatalogParseResult.skipped(
          itemLabel,
          "Status ausente ou não reconhecido: " + (status.isBlank() ? "(vazio)" : status) + ".",
          "Revise a disponibilidade do item no Portal do Parceiro e importe novamente.");
    }
    if (categoryName.isBlank() || categoryName.length() > 80) {
      return CatalogParseResult.skipped(
          itemLabel,
          "O nome da categoria está vazio ou excede 80 caracteres.",
          "Ajuste o nome da categoria no Portal do Parceiro.");
    }
    if (optionGroups.isArray()
        && !optionGroups.isEmpty()
        && products.isArray()
        && products.size() > 1) {
      return CatalogParseResult.skipped(
          itemLabel,
          "O item combina vários grupos de opções/produtos; o Grid não representa combinações de opções.",
          "No Portal do Parceiro, crie itens separados para cada combinação vendável ou mantenha essa configuração apenas no iFood.");
    }
    if ((!optionGroups.isArray() || optionGroups.isEmpty())
        && options.isArray()
        && !options.isEmpty()) {
      return CatalogParseResult.skipped(
          itemLabel,
          "O item contém opções, mas não informa os grupos necessários para identificar cada variação.",
          "Revise a estrutura de opções no Portal do Parceiro ou crie itens separados.");
    }
    if ((!optionGroups.isArray() || optionGroups.isEmpty())
        && products.isArray()
        && products.size() > 1) {
      List<ImportedCatalogItem> imported = new ArrayList<>();
      List<Map<String, String>> skipped = new ArrayList<>();
      for (int index = 0; index < products.size(); index++) {
        JsonNode variant = products.get(index);
        String name =
            firstText(variant, "name", "productName", "itemName", "title")
                .or(() -> firstText(item, "name", "itemName", "productName", "title"))
                .or(() -> firstText(entry, "name", "itemName", "productName", "title"))
                .orElse("");
        boolean nameGenerated = name.isBlank();
        if (nameGenerated) name = generatedProductName(categoryName, externalId, index);
        BigDecimal price =
            bestCatalogPrice(
                variant.path("price"),
                variant.path("unitPrice"),
                item.path("price"),
                entry.path("price"),
                variant,
                item,
                entry);
        if (price == null) {
          skipped.add(
              skippedItem(
                  itemLabel + " — " + name,
                  "A variação não informa um preço próprio; usar o preço-base poderia atribuir o valor errado ao tamanho/opção.",
                  "Defina um preço em cada variação no Portal do Parceiro ou crie itens separados com preço explícito."));
          continue;
        }
        addImportedItem(
            imported,
            skipped,
            tenantId,
            externalId + ":" + optionalText(variant, "id").orElse("product-" + index),
            name,
            firstText(variant, "description")
                .or(() -> firstText(item, "description"))
                .or(() -> firstText(entry, "description"))
                .orElse(""),
            categoryName,
            price,
            "AVAILABLE".equalsIgnoreCase(status),
            itemLabel,
            nameGenerated,
            null,
            null);
      }
      return new CatalogParseResult(imported, skipped);
    }

    JsonNode product;
    if (products.isArray() && products.size() == 1) {
      product = products.get(0);
    } else {
      product = item;
    }
    String baseName =
        firstText(product, "name", "productName", "itemName", "title")
            .or(() -> firstText(item, "name", "itemName", "productName", "title"))
            .or(() -> firstText(entry, "name", "itemName", "productName", "title"))
            .or(() -> firstText(product, "description"))
            .or(() -> firstText(item, "description"))
            .orElse("");
    boolean nameGenerated = baseName.isBlank();
    if (nameGenerated) baseName = generatedProductName(categoryName, externalId, 0);
    String description =
        firstText(product, "description")
            .or(() -> firstText(item, "description"))
            .or(() -> firstText(entry, "description"))
            .orElse("");
    if (description.length() > 1000) {
      return CatalogParseResult.skipped(
          itemLabel,
          "A descrição excede o limite de 1.000 caracteres do Grid.",
          "Encurte a descrição no Portal do Parceiro.");
    }

    BigDecimal itemPrice =
        bestCatalogPrice(
            product.path("price"),
            product.path("unitPrice"),
            item.path("price"),
            entry.path("price"),
            product,
            item,
            entry);
    if (itemPrice == null || itemPrice.signum() <= 0) {
      return CatalogParseResult.skipped(
          itemLabel,
          "O iFood não retornou um preço positivo para o item; o preço-base recebido foi zero ou está ausente.",
          "O Grid consultou os detalhes completos do item. Confira preço e contexto no Portal do Parceiro; ajuste o preço manualmente no Grid se o item continuar sem preço na API.");
    }
    boolean available = "AVAILABLE".equalsIgnoreCase(status);
    List<ImportedCatalogItem> imported = new ArrayList<>();
    List<Map<String, String>> skipped = new ArrayList<>();
    if (optionGroups.isArray() && !optionGroups.isEmpty()) {
      if (optionGroups.size() != 1 || products.isArray() && products.size() > 1) {
        return CatalogParseResult.skipped(
            itemLabel,
            "O item combina vários grupos de opções/produtos; o Grid não representa combinações de opções.",
            "No Portal do Parceiro, crie itens separados para cada combinação vendável ou mantenha essa configuração apenas no iFood.");
      }
      JsonNode group = optionGroups.get(0);
      JsonNode choices = group.path("options").isArray() ? group.path("options") : options;
      String groupName = optionalText(group, "name").orElse("Opção");
      if (!choices.isArray() || choices.isEmpty()) {
        return CatalogParseResult.skipped(
            itemLabel,
            "O grupo de opções não contém escolhas que possam ser importadas.",
            "Revise as opções no Portal do Parceiro; se forem combinações, crie itens separados.");
      }
      int minimumChoices = group.path("min").asInt(group.path("minQuantity").asInt(-1));
      int maximumChoices = group.path("max").asInt(group.path("maxQuantity").asInt(-1));
      if (minimumChoices != 1 || maximumChoices != 1) {
        return CatalogParseResult.skipped(
            itemLabel,
            "O grupo não declara exatamente uma escolha obrigatória; suas opções podem ser adicionais ou combináveis.",
            "No Portal do Parceiro, configure cada tamanho como item separado ou confirme min=1 e max=1 para uma variação única.");
      }
      for (int index = 0; index < choices.size(); index++) {
        JsonNode choice = choices.get(index);
        String choiceName =
            optionalText(choice, "name").or(() -> optionalText(choice, "description")).orElse("");
        String variantLabel =
            groupName + ": " + (choiceName.isBlank() ? "opção " + (index + 1) : choiceName);
        BigDecimal choicePrice = catalogPrice(choice.path("price"));
        if (choicePrice == null) choicePrice = catalogPrice(choice.path("unitPrice"));
        if (choicePrice == null) {
          skipped.add(
              skippedItem(
                  itemLabel + " — " + variantLabel,
                  "A opção não informa um preço próprio; o preço-base do item não identifica o preço dessa variação.",
                  "Defina o preço da opção no Portal do Parceiro ou crie um item separado com preço explícito."));
          continue;
        }
        String variantName = baseName + " — " + variantLabel;
        String variantId = optionalText(choice, "id").orElse("choice-" + index);
        addImportedItem(
            imported,
            skipped,
            tenantId,
            externalId + ":" + variantId,
            variantName,
            description,
            categoryName,
            choicePrice,
            available,
            itemLabel,
            nameGenerated,
            null,
            null);
      }
      return new CatalogParseResult(imported, skipped);
    }
    addImportedItem(
        imported,
        skipped,
        tenantId,
        externalId,
        baseName,
        description,
        categoryName,
        itemPrice,
        available,
        itemLabel,
        nameGenerated,
        optionalText(item, "id").orElse(externalId),
        products.isArray() && products.size() == 1
            ? optionalText(product, "id").or(() -> optionalText(item, "productId")).orElse(null)
            : optionalText(item, "productId").orElse(null));
    return new CatalogParseResult(imported, skipped);
  }

  private String itemId(JsonNode entry) {
    JsonNode item = entry.path("item").isObject() ? entry.path("item") : entry;
    return firstText(item, "id").or(() -> firstText(entry, "itemId")).orElse("");
  }

  private void addImportedItem(
      List<ImportedCatalogItem> imported,
      List<Map<String, String>> skipped,
      String tenantId,
      String externalId,
      String name,
      String description,
      String categoryName,
      BigDecimal price,
      boolean available,
      String itemLabel,
      boolean nameGenerated,
      String ifoodItemId,
      String ifoodProductId) {
    if (name.isBlank() || name.length() > 160) {
      skipped.add(
          skippedItem(
              itemLabel + " — " + name,
              "O nome da variação está vazio ou excede 160 caracteres.",
              "Encurte o nome no Portal do Parceiro."));
      return;
    }
    if (description.length() > 1000) {
      skipped.add(
          skippedItem(
              itemLabel + " — " + name,
              "A descrição excede o limite de 1.000 caracteres do Grid.",
              "Encurte a descrição da variação no Portal do Parceiro."));
      return;
    }
    if (price == null
        || price.signum() <= 0
        || price.compareTo(new BigDecimal("99999999.99")) > 0
        || price.scale() > 2) {
      skipped.add(
          skippedItem(
              itemLabel + " — " + name,
              "A variação não tem um preço positivo válido para o Grid (máximo de duas casas decimais).",
              "Defina um preço positivo no Portal do Parceiro."));
      return;
    }
    UUID localId = catalogItemUuid(tenantId, externalId);
    imported.add(
        new ImportedCatalogItem(
            externalId,
            localId,
            name,
            description,
            categoryName,
            price,
            available,
            nameGenerated,
            uuidOrNull(ifoodItemId),
            uuidOrNull(ifoodProductId)));
  }

  private String uuidOrNull(String value) {
    if (value == null || value.isBlank()) return null;
    try {
      return UUID.fromString(value).toString();
    } catch (IllegalArgumentException ignored) {
      return null;
    }
  }

  private UUID catalogItemUuid(String tenantId, String externalId) {
    try {
      UUID externalUuid = UUID.fromString(externalId);
      return externalUuid.version() == 4
          ? externalUuid
          : stableUuidV4("ifood:" + tenantId + ":" + externalId);
    } catch (IllegalArgumentException ignored) {
      return stableUuidV4("ifood:" + tenantId + ":" + externalId);
    }
  }

  private UUID stableUuidV4(String value) {
    try {
      byte[] bytes =
          MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
      ByteBuffer buffer = ByteBuffer.wrap(bytes);
      long mostSignificantBits = buffer.getLong();
      long leastSignificantBits = buffer.getLong();
      mostSignificantBits = (mostSignificantBits & 0xffffffffffff0fffL) | 0x0000000000004000L;
      leastSignificantBits = (leastSignificantBits & 0x3fffffffffffffffL) | 0x8000000000000000L;
      return new UUID(mostSignificantBits, leastSignificantBits);
    } catch (NoSuchAlgorithmException exception) {
      throw new IllegalStateException(
          "SHA-256 não está disponível para gerar identificadores do catálogo.", exception);
    }
  }

  private String generatedProductName(String categoryName, String externalId, int index) {
    String shortId = externalId.length() > 8 ? externalId.substring(0, 8) : externalId;
    String suffix = index > 0 ? " " + (index + 1) : "";
    return (categoryName.isBlank() ? "Produto" : categoryName) + " " + shortId + suffix;
  }

  private Optional<String> firstText(JsonNode node, String... fields) {
    for (String field : fields) {
      Optional<String> value =
          optionalText(node, field).map(text -> text.trim()).filter(text -> !text.isBlank());
      if (value.isPresent()) return value;
    }
    return Optional.empty();
  }

  private Map<String, String> skippedItem(String item, String reason, String action) {
    return Map.of("item", item, "reason", reason, "action", action);
  }

  private String loadAvailableCatalogId(String merchantId, String accessToken) {
    JsonNode catalogs =
        getJson(
            apiUrl("/catalog/v2.0/merchants/" + merchantId + "/catalogs"),
            accessToken,
            "listar os catálogos da loja");
    if (!catalogs.isArray()) {
      throw new IllegalStateException(
          "O iFood retornou um formato inesperado ao listar catálogos.");
    }
    for (JsonNode catalog : catalogs) {
      String status = optionalText(catalog, "status").orElse("");
      String catalogId =
          optionalText(catalog, "catalogId").or(() -> optionalText(catalog, "id")).orElse("");
      if (!catalogId.isBlank() && "AVAILABLE".equalsIgnoreCase(status)) return catalogId;
    }
    throw new IllegalStateException(
        "A loja autorizada não possui um catálogo AVAILABLE para publicação.");
  }

  private Map<String, IfoodCategoryRef> loadCategories(
      String merchantId, String catalogId, String accessToken) {
    JsonNode response = getCatalogCategories(merchantId, catalogId, accessToken);
    Map<String, IfoodCategoryRef> categories = new HashMap<>();
    for (JsonNode category : response) {
      String name = optionalText(category, "name").orElse("");
      String id = optionalText(category, "id").orElse("");
      String type = categoryTemplate(category);
      if (!name.isBlank() && !id.isBlank()) {
        JsonNode pizzaConfiguration = null;
        if ("PIZZA".equalsIgnoreCase(type)) {
          pizzaConfiguration = category.path("pizza");
          if (!hasRequiredPizzaOptions(pizzaConfiguration)) {
            String encodedCategoryId =
                java.net.URLEncoder.encode(id, StandardCharsets.UTF_8).replace("+", "%20");
            JsonNode details =
                getJson(
                    apiUrl(
                        "/catalog/v2.0/merchants/"
                            + merchantId
                            + "/catalogs/"
                            + catalogId
                            + "/categories/"
                            + encodedCategoryId),
                    accessToken,
                    "ler as configurações de pizza da categoria " + name);
            JsonNode detailedPizza = details.path("pizza");
            pizzaConfiguration = hasRequiredPizzaOptions(detailedPizza) ? detailedPizza : details;
          }
        }
        categories.put(
            name.toLowerCase(Locale.ROOT), new IfoodCategoryRef(id, type, pizzaConfiguration));
      }
    }
    return categories;
  }

  private boolean hasRequiredPizzaOptions(JsonNode pizzaConfiguration) {
    return hasPizzaOptions(pizzaConfiguration, "sizes")
        && hasPizzaOptions(pizzaConfiguration, "crusts")
        && hasPizzaOptions(pizzaConfiguration, "edges");
  }

  private boolean hasPizzaOptions(JsonNode pizzaConfiguration, String field) {
    JsonNode options = pizzaConfiguration == null ? null : pizzaConfiguration.path(field);
    return options != null && options.isArray() && !options.isEmpty();
  }

  private JsonNode getCatalogCategories(String merchantId, String catalogId, String accessToken) {
    JsonNode response =
        getJson(
            apiUrl(
                "/catalog/v2.0/merchants/" + merchantId + "/catalogs/" + catalogId + "/categories"),
            accessToken,
            "listar as categorias");
    if (!response.isArray()) {
      throw new IllegalStateException(
          "O iFood retornou um formato inesperado ao listar categorias.");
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

  private BigDecimal bestCatalogPrice(JsonNode... candidates) {
    BigDecimal firstAvailable = null;
    for (JsonNode candidate : candidates) {
      BigDecimal price = catalogPrice(candidate);
      if (price != null) {
        if (price.signum() > 0) return price;
        if (firstAvailable == null) firstAvailable = price;
      }
    }
    for (JsonNode candidate : candidates) {
      BigDecimal price = firstPositiveCatalogPrice(candidate);
      if (price != null) return price;
    }
    return firstAvailable;
  }

  private BigDecimal firstPositiveCatalogPrice(JsonNode node) {
    if (node == null || node.isMissingNode() || node.isNull()) return null;
    if (node.isObject()) {
      BigDecimal directPrice = catalogPrice(node.get("price"));
      if (directPrice != null && directPrice.signum() > 0) return directPrice;
      for (JsonNode child : node) {
        BigDecimal nestedPrice = firstPositiveCatalogPrice(child);
        if (nestedPrice != null) return nestedPrice;
      }
    } else if (node.isArray()) {
      for (JsonNode child : node) {
        BigDecimal nestedPrice = firstPositiveCatalogPrice(child);
        if (nestedPrice != null) return nestedPrice;
      }
    }
    return null;
  }

  private IfoodCategoryRef createCategory(
      String merchantId, String catalogId, String accessToken, String name) {
    JsonNode body =
        mapper
            .createObjectNode()
            .put("name", name)
            .put("status", "AVAILABLE")
            .put("template", "DEFAULT");
    JsonNode response =
        requestJson(
            "POST",
            apiUrl(
                "/catalog/v2.0/merchants/" + merchantId + "/catalogs/" + catalogId + "/categories"),
            accessToken,
            body,
            "criar uma categoria");
    String type = categoryTemplate(response);
    return new IfoodCategoryRef(requiredText(response, "id"), type, null);
  }

  private String categoryTemplate(JsonNode category) {
    return firstText(category, "template", "type")
        .map(value -> value.toUpperCase(Locale.ROOT))
        .orElse("DEFAULT");
  }

  ObjectNode buildItemPayload(
      CatalogItem catalogItem, String categoryId, String categoryType, String tenantId) {
    return buildItemPayload(catalogItem, categoryId, categoryType, tenantId, null);
  }

  ObjectNode buildItemPayload(
      CatalogItem catalogItem,
      String categoryId,
      String categoryType,
      String tenantId,
      JsonNode pizzaConfiguration) {
    String itemType =
        categoryType == null || categoryType.isBlank()
            ? "DEFAULT"
            : categoryType.toUpperCase(Locale.ROOT);
    if (!Set.of("DEFAULT", "PIZZA").contains(itemType)) {
      throw new IllegalStateException(
          "O template iFood \""
              + itemType
              + "\" não é suportado pelo publicador. Use uma categoria DEFAULT ou PIZZA.");
    }
    if ("PIZZA".equals(itemType) && !hasRequiredPizzaOptions(pizzaConfiguration)) {
      throw new IllegalStateException(
          "A categoria iFood de Pizza precisa ter ao menos um tamanho, uma massa e uma borda "
              + "disponíveis. Configure essas opções no Portal do Parceiro e publique novamente.");
    }
    UUID itemId =
        parseUuid(catalogItem.ifoodItemId())
            .orElseGet(
                () ->
                    catalogItem.id().version() == 4
                        ? catalogItem.id()
                        : stableUuidV4("ifood-item:" + tenantId + ":" + catalogItem.id()));
    UUID productId =
        parseUuid(catalogItem.ifoodProductId())
            .orElseGet(() -> stableUuidV4("ifood-product:" + tenantId + ":" + itemId));
    String externalCode = "grid-" + itemId.toString().replace("-", "").substring(0, 24);
    ObjectNode item =
        mapper
            .createObjectNode()
            .put("id", itemId.toString())
            .put("productId", productId.toString())
            .put("type", itemType)
            .put("categoryId", categoryId)
            .put("status", catalogItem.available() ? "AVAILABLE" : "UNAVAILABLE");
    item.set("price", mapper.createObjectNode().put("value", catalogItem.price()));
    item.put("externalCode", externalCode);
    if ("PIZZA".equals(itemType)) {
      for (String field : List.of("sizes", "crusts", "edges")) {
        item.set(field, pizzaConfiguration.path(field).deepCopy());
      }
    }

    ObjectNode product =
        mapper
            .createObjectNode()
            .put("id", productId.toString())
            .put("name", catalogItem.name())
            .put("description", catalogItem.description())
            .put("externalCode", externalCode);
    ObjectNode payload = mapper.createObjectNode();
    payload.set("item", item);
    payload.set("products", mapper.createArrayNode().add(product));
    payload.set("optionGroups", mapper.createArrayNode());
    payload.set("options", mapper.createArrayNode());
    return payload;
  }

  private void publishItem(
      String merchantId,
      String accessToken,
      CatalogItem catalogItem,
      IfoodCategoryRef category,
      String tenantId) {
    requestJson(
        "PUT",
        apiUrl("/catalog/v2.0/merchants/" + merchantId + "/items"),
        accessToken,
        buildItemPayload(
            catalogItem, category.id(), category.type(), tenantId, category.pizzaConfiguration()),
        "publicar um item");
  }

  private Optional<UUID> parseUuid(String value) {
    if (value == null || value.isBlank()) return Optional.empty();
    try {
      return Optional.of(UUID.fromString(value));
    } catch (IllegalArgumentException ignored) {
      return Optional.empty();
    }
  }

  private Map<String, Object> validAccessCredentials(String tenantId, Map<String, Object> source) {
    Map<String, Object> credentials = new LinkedHashMap<>(source);
    String accessToken = text(credentials, "access_token");
    long expiresAt = number(credentials, "access_token_expires_at");

    // Se já tem token e ele ainda não expirou
    if (!accessToken.isBlank() && expiresAt > Instant.now().plusSeconds(60).getEpochSecond()) {
      return credentials;
    }

    // Se tem refresh token (modo distribuído)
    String refreshToken = text(credentials, "refresh_token");
    if (!refreshToken.isBlank()) {
      try {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grantType", "refresh_token");
        form.add("clientId", text(credentials, "client_id"));
        form.add("clientSecret", text(credentials, "client_secret"));
        form.add("refreshToken", refreshToken);
        JsonNode token = postForm(AUTH_BASE + "/token", form, "renovar o token");
        storeTokenResponse(credentials, token);
        saveCredentials(tenantId, credentials);
        return credentials;
      } catch (Exception ignored) {
        // Tenta fallback para client_credentials abaixo
      }
    }

    // Auto-autenticação transparente com client_credentials se houver client_id e client_secret
    String clientId = text(credentials, "client_id");
    String clientSecret = text(credentials, "client_secret");
    if (!clientId.isBlank() && !clientSecret.isBlank()) {
      MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
      form.add("grantType", "client_credentials");
      form.add("clientId", clientId);
      form.add("clientSecret", clientSecret);
      JsonNode token = postForm(AUTH_BASE + "/token", form, "obter token de acesso do iFood");
      storeTokenResponse(credentials, token);
      saveCredentials(tenantId, credentials);
      jdbc.update(
          """
                    UPDATE tenant_delivery_integrations
                    SET status = 'AUTHORIZED', updated_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND platform = ?
                    """,
          tenantId,
          PLATFORM);
      return credentials;
    }

    throw new IllegalStateException(
        "Autorize a loja do iFood ou informe Client ID e Secret válidos antes de continuar.");
  }

  private void storeTokenResponse(Map<String, Object> credentials, JsonNode token) {
    String accessToken = requiredText(token, "accessToken");
    long expiresIn = token.path("expiresIn").asLong(0);
    if (expiresIn <= 0)
      throw new IllegalStateException("O iFood retornou um prazo de token inválido.");
    credentials.put("access_token", accessToken);
    tokenText(token, "refreshToken").ifPresent(value -> credentials.put("refresh_token", value));
    credentials.put(
        "access_token_expires_at", Instant.now().plusSeconds(expiresIn).getEpochSecond());
  }

  private Integration loadIntegration(String tenantId) {
    List<Integration> rows =
        jdbc.query(
            """
                SELECT merchant_id, encrypted_credentials
                FROM tenant_delivery_integrations
                WHERE tenant_id = ? AND platform = ?
                """,
            (rs, row) -> {
              try {
                String storedValue = rs.getString("encrypted_credentials");
                String ciphertext;
                if (storedValue != null && storedValue.stripLeading().startsWith("{")) {
                  Map<String, Object> stored =
                      mapper.readValue(
                          storedValue, new com.fasterxml.jackson.core.type.TypeReference<>() {});
                  Object encoded = stored.get("ciphertext");
                  if (!(encoded instanceof String value)) {
                    throw new IllegalStateException(
                        "Credenciais da integração iFood estão em formato inválido.");
                  }
                  ciphertext = value;
                } else {
                  // Earlier versions stored the encrypted Base64 value directly instead of wrapping
                  // it in JSON.
                  ciphertext = storedValue;
                }
                if (ciphertext == null || ciphertext.isBlank()) {
                  throw new IllegalStateException(
                      "Credenciais da integração iFood estão em formato inválido.");
                }
                return new Integration(
                    rs.getString("merchant_id"),
                    tenants.decryptTenantData(CREDENTIAL_PURPOSE, ciphertext));
              } catch (Exception exception) {
                if (exception instanceof IllegalStateException stateException) throw stateException;
                throw new IllegalStateException(
                    "Não foi possível ler com segurança a configuração iFood.", exception);
              }
            },
            tenantId,
            PLATFORM);
    if (rows.isEmpty()) {
      throw new IllegalStateException(
          "Configure primeiro as credenciais da aplicação iFood no Hub de Delivery.");
    }
    return rows.getFirst();
  }

  private void saveCredentials(String tenantId, Map<String, Object> credentials) {
    try {
      String ciphertext = tenants.encryptTenantData(CREDENTIAL_PURPOSE, credentials);
      String json = mapper.writeValueAsString(Map.of("ciphertext", ciphertext));
      jdbc.update(
          """
                    UPDATE tenant_delivery_integrations
                    SET encrypted_credentials = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND platform = ?
                    """,
          json,
          tenantId,
          PLATFORM);
    } catch (Exception exception) {
      throw new IllegalStateException("Não foi possível proteger as credenciais iFood.");
    }
  }

  private void requireCredentials(Map<String, Object> credentials) {
    if (text(credentials, "client_id").isBlank() || text(credentials, "client_secret").isBlank()) {
      throw new IllegalStateException(
          "Informe Client ID e Client Secret da aplicação distribuída iFood.");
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
      return "https://portal.ifood.com.br/apps/code?c="
          + java.net.URLEncoder.encode(userCode, StandardCharsets.UTF_8);
    }
  }

  private JsonNode postForm(String url, MultiValueMap<String, String> form, String operation) {
    try {
      JsonNode body =
          restClient
              .post()
              .uri(url)
              .contentType(MediaType.APPLICATION_FORM_URLENCODED)
              .body(form)
              .retrieve()
              .body(JsonNode.class);
      if (body == null)
        throw new IllegalStateException("Resposta vazia ao " + operation + " no iFood.");
      return body;
    } catch (RestClientResponseException exception) {
      String detail = responseErrorDetail(exception);
      logUpstreamFailure("POST", url, operation, exception);
      throw new IfoodApiException(
          "iFood recusou "
              + operation
              + " (HTTP "
              + exception.getStatusCode().value()
              + "): "
              + detail,
          exception.getStatusCode().value());
    } catch (org.springframework.web.client.RestClientException exception) {
      logUpstreamFailure("POST", url, operation, "unavailable", "unavailable");
      throw new IfoodApiException("Não foi possível alcançar o iFood para " + operation + ".", 0);
    }
  }

  private JsonNode getJson(String url, String accessToken, String operation) {
    try {
      JsonNode body =
          restClient
              .get()
              .uri(url)
              .headers(headers -> headers.setBearerAuth(accessToken))
              .retrieve()
              .body(JsonNode.class);
      if (body == null)
        throw new IllegalStateException("Resposta vazia ao " + operation + " no iFood.");
      return body;
    } catch (RestClientResponseException exception) {
      String route = url.startsWith(API_BASE) ? url.substring(API_BASE.length()) : "<endpoint>";
      logUpstreamFailure("GET", url, operation, exception);
      throw new IfoodApiException(
          "iFood recusou "
              + operation
              + " (HTTP "
              + exception.getStatusCode().value()
              + ", rota "
              + route
              + ").",
          exception.getStatusCode().value());
    } catch (org.springframework.web.client.RestClientException exception) {
      logUpstreamFailure("GET", url, operation, "unavailable", "unavailable");
      throw new IfoodApiException("Não foi possível alcançar o iFood para " + operation + ".", 0);
    }
  }

  private JsonNode requestJson(
      String method, String url, String accessToken, JsonNode body, String operation) {
    try {
      RestClient.RequestBodySpec request =
          restClient
              .method(org.springframework.http.HttpMethod.valueOf(method))
              .uri(url)
              .headers(headers -> headers.setBearerAuth(accessToken))
              .contentType(MediaType.APPLICATION_JSON);
      JsonNode response = request.body(body).retrieve().body(JsonNode.class);
      return response == null ? mapper.createObjectNode() : response;
    } catch (RestClientResponseException exception) {
      logUpstreamFailure(method, url, operation, exception);
      throw new IfoodApiException(
          "iFood recusou "
              + operation
              + " (HTTP "
              + exception.getStatusCode().value()
              + "). "
              + responseErrorDetail(exception),
          exception.getStatusCode().value());
    } catch (org.springframework.web.client.RestClientException exception) {
      logUpstreamFailure(method, url, operation, "unavailable", "unavailable");
      throw new IfoodApiException("Não foi possível alcançar o iFood para " + operation + ".", 0);
    }
  }

  private void logUpstreamFailure(
      String method, String url, String operation, RestClientResponseException exception) {
    org.springframework.http.HttpHeaders headers = exception.getResponseHeaders();
    String requestId = headers == null ? null : headers.getFirst("X-Request-ID");
    if (requestId == null && headers != null) requestId = headers.getFirst("X-Correlation-ID");
    if (requestId == null && headers != null) requestId = headers.getFirst("X-iFood-Request-ID");
    String detail = responseErrorDetail(exception);
    logUpstreamFailure(
        method,
        url,
        operation,
        String.valueOf(exception.getStatusCode().value()),
        requestId,
        detail);
  }

  private void logUpstreamFailure(
      String method, String url, String operation, String status, String requestId) {
    logUpstreamFailure(method, url, operation, status, requestId, "unavailable");
  }

  private void logUpstreamFailure(
      String method, String url, String operation, String status, String requestId, String detail) {
    String route = url.startsWith(API_BASE) ? url.substring(API_BASE.length()) : "<endpoint>";
    if (requestId != null) {
      requestId = requestId.replaceAll("[^A-Za-z0-9._:-]", "");
      if (requestId.length() > 128) requestId = requestId.substring(0, 128);
    }
    String safeOperation = operation.replaceAll("[\\r\\n\\t]", " ");
    if (safeOperation.length() > 160) safeOperation = safeOperation.substring(0, 160);
    String safeDetail = safeErrorText(detail == null || detail.isBlank() ? "unavailable" : detail);
    logger.warn(
        "IFOOD_UPSTREAM_FAILURE method={} route={} operation={} status={} requestId={} detail={}",
        method,
        route,
        safeOperation,
        status,
        requestId == null || requestId.isBlank() ? "unavailable" : requestId,
        safeDetail);
  }

  private String apiUrl(String path) {
    return API_BASE + path;
  }

  private String requiredText(JsonNode node, String field) {
    String value = optionalText(node, field).orElse("");
    if (value.isBlank())
      throw new IllegalStateException("Resposta do iFood sem o campo obrigatório " + field + ".");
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

  // ────────────────────────────────────────────────────────────────────────────
  // WEBHOOK HANDLING COM IDEMPOTENCY
  // ────────────────────────────────────────────────────────────────────────────

  public record WebhookEvent(
      String eventType, String orderId, String merchantId, JsonNode payload, Instant receivedAt) {}

  public record WebhookProcessingResult(boolean success, String message, String idempotencyKey) {}

  /**
   * Processa webhook do iFood com validação de idempotency-key. O iFood envia o header
   * "x-idempotency-key" ou "Idempotency-Key". Retorna sucesso se processado, ou "DUPLICATE" se já
   * processado.
   */
  @Transactional
  public WebhookProcessingResult processWebhook(
      String tenantId, String idempotencyKey, String eventType, JsonNode payload) {

    if (idempotencyKey == null || idempotencyKey.isBlank()) {
      throw new IllegalArgumentException("Idempotency-Key é obrigatória no header do webhook.");
    }

    // Verifica duplicação (janela de 24h)
    Integer existing =
        jdbc.queryForObject(
            """
                SELECT 1 FROM tenant_delivery_webhook_events
                WHERE tenant_id = ? AND idempotency_key = ?
                  AND received_at > CURRENT_TIMESTAMP - INTERVAL '24 hours'
                """,
            Integer.class,
            tenantId,
            idempotencyKey);

    if (existing != null) {
      return new WebhookProcessingResult(false, "DUPLICATE: Webhook já processado", idempotencyKey);
    }

    // Registra evento recebido
    jdbc.update(
        """
                INSERT INTO tenant_delivery_webhook_events
                  (tenant_id, idempotency_key, event_type, payload, received_at)
                VALUES (?, ?, ?, ?::jsonb, CURRENT_TIMESTAMP)
                """,
        tenantId,
        idempotencyKey,
        eventType,
        payload.toString());

    try {
      // Extrai informações do pedido
      String orderId = extractOrderId(payload);
      String merchantId = extractMerchantId(payload);

      // Roteia para a filial correta baseada no merchant_id
      if (merchantId != null && !merchantId.isBlank()) {
        var branchMerchant =
            platformIntegrationService.findBranchByMerchantId(tenantId, "IFOOD", merchantId);
        if (branchMerchant.isPresent()) {
          // Atualiza/cria o pedido na base local
          processOrderEvent(
              tenantId, orderId, merchantId, branchMerchant.get().branchId(), eventType, payload);
        }
      }

      // Marca como processado com sucesso
      jdbc.update(
          """
                    UPDATE tenant_delivery_webhook_events
                    SET processed_at = CURRENT_TIMESTAMP, success = TRUE
                    WHERE tenant_id = ? AND idempotency_key = ?
                    """,
          tenantId,
          idempotencyKey);

      return new WebhookProcessingResult(true, "Webhook processado com sucesso", idempotencyKey);

    } catch (Exception e) {
      // Marca como falha
      jdbc.update(
          """
                    UPDATE tenant_delivery_webhook_events
                    SET processed_at = CURRENT_TIMESTAMP, success = FALSE, error_message = ?
                    WHERE tenant_id = ? AND idempotency_key = ?
                    """,
          e.getMessage(),
          tenantId,
          idempotencyKey);
      throw new IfoodApiException("Falha ao processar webhook: " + e.getMessage());
    }
  }

  private String extractOrderId(JsonNode payload) {
    // iFood pode enviar em diferentes formatos
    return optionalText(payload, "orderId")
        .or(() -> optionalText(payload.path("order"), "id"))
        .or(() -> optionalText(payload, "id"))
        .orElse("");
  }

  private String extractMerchantId(JsonNode payload) {
    return optionalText(payload, "merchantId")
        .or(() -> optionalText(payload.path("merchant"), "id"))
        .or(() -> optionalText(payload, "merchant_id"))
        .orElse("");
  }

  private void processOrderEvent(
      String tenantId,
      String orderId,
      String merchantId,
      UUID branchId,
      String eventType,
      JsonNode payload) {

    // Mapeia eventos iFood para status interno
    String status = mapIfoodEventToStatus(eventType);

    // Prepara detalhes criptografados
    String purpose = "delivery-order:IFOOD:" + orderId;
    String ciphertext =
        tenants.encryptTenantData(
            purpose,
            Map.of(
                "event_type",
                eventType,
                "merchant_id",
                merchantId,
                "branch_id",
                branchId.toString(),
                "raw_payload",
                payload.toString()));
    String detailsJson = safeWriteJson(Map.of("ciphertext", ciphertext));

    jdbc.update(
        """
                INSERT INTO tenant_delivery_orders
                  (tenant_id, platform, platform_order_id, status, details, merchant_id, branch_id, created_at)
                VALUES (?, 'IFOOD', ?, ?, ?::jsonb, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT (tenant_id, platform, platform_order_id) DO UPDATE SET
                  status = EXCLUDED.status,
                  details = EXCLUDED.details,
                  merchant_id = EXCLUDED.merchant_id,
                  branch_id = EXCLUDED.branch_id,
                  updated_at = CURRENT_TIMESTAMP
                """,
        tenantId,
        orderId,
        status,
        detailsJson,
        merchantId,
        branchId);
  }

  private String mapIfoodEventToStatus(String eventType) {
    return switch (eventType.toUpperCase(Locale.ROOT)) {
      case "ORDER_PLACED", "ORDER_CREATED" -> "RECEIVED";
      case "ORDER_CONFIRMED", "ORDER_ACCEPTED" -> "ACCEPTED";
      case "ORDER_PREPARING", "PREPARING" -> "PREPARING";
      case "ORDER_READY", "READY_FOR_PICKUP" -> "READY";
      case "ORDER_DISPATCHED", "DRIVER_ASSIGNED", "OUT_FOR_DELIVERY" -> "DISPATCHED";
      case "ORDER_DELIVERED", "DELIVERED" -> "DELIVERED";
      case "ORDER_CANCELLED", "CANCELLED" -> "CANCELLED";
      default -> "RECEIVED";
    };
  }

  private String safeWriteJson(Object value) {
    try {
      return mapper.writeValueAsString(value);
    } catch (Exception e) {
      throw new IllegalStateException("Falha ao serializar JSON", e);
    }
  }

  // Tabela para armazenar eventos de webhook (idempotency)
  // CREATE TABLE IF NOT EXISTS tenant_delivery_webhook_events (
  //     id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  //     tenant_id VARCHAR(32) NOT NULL REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
  //     idempotency_key VARCHAR(255) NOT NULL,
  //     event_type VARCHAR(100) NOT NULL,
  //     payload JSONB NOT NULL,
  //     received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  //     processed_at TIMESTAMPTZ,
  //     success BOOLEAN,
  //     error_message TEXT,
  //     UNIQUE (tenant_id, idempotency_key)
  // );
  //
  // CREATE INDEX IF NOT EXISTS idx_webhook_events_tenant ON tenant_delivery_webhook_events
  // (tenant_id);
  // CREATE INDEX IF NOT EXISTS idx_webhook_events_received ON tenant_delivery_webhook_events
  // (received_at);

  public static class IfoodApiException extends DeliveryPlatformApiException {
    public IfoodApiException(String message) {
      this(message, 0);
    }

    public IfoodApiException(String message, int statusCode) {
      super(statusCode, message);
    }
  }

  private record Integration(String merchantId, Map<String, Object> credentials) {}

  record ImportedCatalogItem(
      String externalId,
      UUID id,
      String name,
      String description,
      String category,
      BigDecimal price,
      boolean available,
      boolean nameGenerated,
      String ifoodItemId,
      String ifoodProductId) {}

  record CatalogParseResult(List<ImportedCatalogItem> items, List<Map<String, String>> skipped) {
    static CatalogParseResult skipped(String item, String reason, String action) {
      return new CatalogParseResult(
          List.of(), List.of(Map.of("item", item, "reason", reason, "action", action)));
    }
  }

  record CatalogItem(
      UUID id,
      String name,
      String description,
      String category,
      BigDecimal price,
      boolean available,
      String ifoodItemId,
      String ifoodProductId) {}

  private record IfoodCategoryRef(String id, String type, JsonNode pizzaConfiguration) {}
}
