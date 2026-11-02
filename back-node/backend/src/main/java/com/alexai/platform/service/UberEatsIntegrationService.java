/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.util.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;
import org.springframework.web.util.UriUtils;

@Service
public class UberEatsIntegrationService {

  private static final String PLATFORM = "UBER_EATS";
  private static final String CREDENTIAL_PURPOSE = "delivery:UBER_EATS";
  private static final String SANDBOX_AUTH_BASE = "https://sandbox-auth.uber.com/oauth/v2";
  private static final String SANDBOX_API_BASE = "https://test-api.uber.com";
  private static final String PROD_AUTH_BASE = "https://auth.uber.com/oauth/v2";
  private static final String PROD_API_BASE = "https://api.uber.com";
  private static final long AUTHORIZATION_STATE_TTL_SECONDS = 600;
  private static final List<String> WEEKDAYS =
      List.of("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday");

  private final JdbcTemplate jdbc;
  private final ObjectMapper mapper;
  private final TenantProvisioningService tenants;
  private final DeliveryDriverPoolService driverPoolService;
  private final RestClient restClient;
  private final java.security.SecureRandom secureRandom = new java.security.SecureRandom();

  @Autowired
  public UberEatsIntegrationService(
      JdbcTemplate jdbc,
      ObjectMapper mapper,
      TenantProvisioningService tenants,
      DeliveryDriverPoolService driverPoolService) {
    this(jdbc, mapper, tenants, driverPoolService, createRestClient());
  }

  UberEatsIntegrationService(
      JdbcTemplate jdbc,
      ObjectMapper mapper,
      TenantProvisioningService tenants,
      DeliveryDriverPoolService driverPoolService,
      RestClient restClient) {
    this.jdbc = jdbc;
    this.mapper = mapper;
    this.tenants = tenants;
    this.driverPoolService = driverPoolService;
    this.restClient = restClient;
  }

  // Environment configuration methods
  private String getAuthBase() {
    return "production".equalsIgnoreCase(getEnvironment()) ? PROD_AUTH_BASE : SANDBOX_AUTH_BASE;
  }

  private String getApiBase() {
    return "production".equalsIgnoreCase(getEnvironment()) ? PROD_API_BASE : SANDBOX_API_BASE;
  }

  private String getEnvironment() {
    // Read from credentials or default to sandbox
    try {
      Integration integration = loadIntegration("");
      String env = text(integration.credentials(), "environment");
      return env.isBlank() ? "sandbox" : env;
    } catch (Exception e) {
      return "sandbox";
    }
  }

  public Map<String, Object> startAuthorization(
      String tenantId, String redirectUri, String frontendOrigin) {
    Integration integration = loadIntegration(tenantId);
    String clientId = text(integration.credentials(), "client_id");
    if (clientId.isBlank()) {
      throw new IllegalStateException(
          "Configure o Application ID Uber Eats antes de iniciar a autorização.");
    }
    String validatedRedirectUri = validateRedirectUri(redirectUri, frontendOrigin);
    byte[] randomState = new byte[32];
    secureRandom.nextBytes(randomState);
    String state = Base64.getUrlEncoder().withoutPadding().encodeToString(randomState);
    Map<String, Object> credentials = new HashMap<>(integration.credentials());
    credentials.put("authorization_state", state);
    credentials.put(
        "authorization_state_expires_at",
        Instant.now().plusSeconds(AUTHORIZATION_STATE_TTL_SECONDS).getEpochSecond());
    credentials.put("authorization_redirect_uri", validatedRedirectUri);
    credentials.remove("authorization_access_token");
    credentials.remove("authorization_access_token_expires_at");
    saveCredentials(tenantId, credentials);

    String authorizationUrl =
        UriComponentsBuilder.fromUriString(getAuthBase() + "/authorize")
            .queryParam("client_id", clientId)
            .queryParam("response_type", "code")
            .queryParam("redirect_uri", validatedRedirectUri)
            .queryParam("scope", "eats.pos_provisioning")
            .queryParam("state", state)
            .build()
            .encode()
            .toUriString();
    return Map.of(
        "status", "PENDING_AUTHORIZATION",
        "authorization_url", authorizationUrl,
        "state", state,
        "expires_in", AUTHORIZATION_STATE_TTL_SECONDS,
        "redirect_uri", validatedRedirectUri);
  }

  public List<Map<String, String>> completeAuthorization(
      String tenantId, String code, String state) {
    if (code == null
        || code.isBlank()
        || code.length() > 2048
        || state == null
        || state.isBlank()
        || state.length() > 256) {
      throw new IllegalArgumentException("O código e o state OAuth Uber Eats são obrigatórios.");
    }
    Integration integration = loadIntegration(tenantId);
    Map<String, Object> credentials = new HashMap<>(integration.credentials());
    String expectedState = text(credentials, "authorization_state");
    long stateExpiresAt = longValue(credentials.get("authorization_state_expires_at"));
    String redirectUri = text(credentials, "authorization_redirect_uri");
    if (expectedState.isBlank()
        || !MessageDigest.isEqual(
            expectedState.getBytes(StandardCharsets.UTF_8),
            state.getBytes(StandardCharsets.UTF_8))) {
      throw new IllegalArgumentException("O state OAuth é inválido ou já foi utilizado.");
    }
    if (stateExpiresAt <= Instant.now().getEpochSecond()) {
      clearAuthorizationState(credentials);
      saveCredentials(tenantId, credentials);
      throw new IllegalArgumentException(
          "A autorização Uber Eats expirou. Inicie o fluxo novamente.");
    }
    if (redirectUri.isBlank()) {
      throw new IllegalStateException(
          "A URL de retorno OAuth não foi registrada para esta autorização.");
    }

    clearAuthorizationState(credentials);
    saveCredentials(tenantId, credentials);

    MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
    form.add("client_id", text(credentials, "client_id"));
    form.add("client_secret", text(credentials, "client_secret"));
    form.add("grant_type", "authorization_code");
    form.add("redirect_uri", redirectUri);
    form.add("code", code.trim());
    JsonNode token =
        restClient
            .post()
            .uri(getAuthBase() + "/token")
            .contentType(MediaType.MULTIPART_FORM_DATA)
            .body(form)
            .retrieve()
            .onStatus(
                status -> status.isError(),
                (request, response) -> {
                  throw new UberEatsApiException(
                      response.getStatusCode().value(),
                      "A Uber Eats recusou o código de autorização.");
                })
            .body(JsonNode.class);
    String accessToken = token == null ? "" : token.path("access_token").asText("");
    long expiresIn = token == null ? 0 : token.path("expires_in").asLong(0);
    if (accessToken.isBlank() || expiresIn <= 0 || expiresIn > 2_592_000) {
      throw new IllegalStateException("A resposta OAuth Uber Eats não contém um token válido.");
    }

    credentials.put("authorization_access_token", accessToken);
    credentials.put(
        "authorization_access_token_expires_at",
        Instant.now().plusSeconds(expiresIn).getEpochSecond());
    List<Map<String, String>> stores = loadAuthorizedStores(accessToken);
    if (stores.isEmpty()) {
      throw new IllegalStateException(
          "A autorização foi concluída, mas a Uber não retornou lojas acessíveis.");
    }
    credentials.put("authorized_test_stores", stores);
    saveCredentials(tenantId, credentials);
    return stores;
  }

  public void selectAuthorizedStore(String tenantId, String storeId) {
    if (storeId == null || storeId.isBlank() || storeId.length() > 200) {
      throw new IllegalArgumentException("Selecione uma loja Uber Eats válida.");
    }
    Integration integration = loadIntegration(tenantId);
    if (longValue(integration.credentials().get("authorization_access_token_expires_at"))
        <= Instant.now().getEpochSecond()) {
      throw new IllegalStateException(
          "A autorização de lojas expirou. Autorize o usuário Uber novamente.");
    }
    List<Map<String, String>> stores = authorizedStores(integration.credentials());
    Optional<Map<String, String>> selected =
        stores.stream().filter(store -> storeId.trim().equals(store.get("store_id"))).findFirst();
    if (selected.isEmpty()) {
      throw new IllegalArgumentException(
          "A loja selecionada não foi autorizada para esta aplicação.");
    }
    jdbc.update(
        """
                UPDATE tenant_delivery_integrations
                SET merchant_id = ?, status = 'PENDING_AUTHORIZATION',
                    catalog_sync_status = 'NOT_SYNCED', updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """,
        storeId.trim(),
        tenantId,
        PLATFORM);
  }

  public List<Map<String, String>> listAuthorizedStores(String tenantId) {
    return authorizedStores(loadIntegration(tenantId).credentials());
  }

  public Map<String, Object> testConnection(String tenantId) {
    Integration integration = loadIntegration(tenantId);
    String storeId = requiredStoreId(integration.merchantId());
    String accessToken = accessToken(tenantId, integration.credentials());
    JsonNode store =
        getJson(
            getApiBase()
                + "/v1/eats/stores/"
                + UriUtils.encodePathSegment(storeId, StandardCharsets.UTF_8),
            accessToken,
            "consultar a loja de teste");

    String storeName = firstText(store, "name", "store_name").orElse("Loja de teste Uber Eats");
    jdbc.update(
        """
                UPDATE tenant_delivery_integrations
                SET status = 'ACTIVE', updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """,
        tenantId,
        PLATFORM);
    return Map.of(
        "status", "CONNECTED",
        "merchant_id", storeId,
        "store_name", storeName,
        "environment", "SANDBOX",
        "message", "A autenticação e o acesso à loja de teste foram validados.");
  }

  private List<Map<String, String>> loadAuthorizedStores(String accessToken) {
    JsonNode response =
        getJson(getApiBase() + "/v1/eats/stores", accessToken, "listar lojas autorizadas");
    JsonNode stores = response.isArray() ? response : response.path("stores");
    if (!stores.isArray()) {
      throw new IllegalStateException(
          "A Uber Eats retornou um formato inválido ao listar as lojas.");
    }
    List<Map<String, String>> result = new ArrayList<>();
    for (JsonNode store : stores) {
      String id = firstText(store, "store_id", "id").orElse("");
      if (id.isBlank()) continue;
      result.add(
          Map.of(
              "store_id",
              id,
              "name",
              firstText(store, "name", "store_name").orElse("Loja Uber Eats")));
    }
    return List.copyOf(result);
  }

  private List<Map<String, String>> authorizedStores(Map<String, Object> credentials) {
    if (longValue(credentials.get("authorization_access_token_expires_at"))
        <= Instant.now().getEpochSecond()) {
      return List.of();
    }
    Object rawStores = credentials.get("authorized_test_stores");
    if (rawStores == null) return List.of();
    JsonNode stores = mapper.valueToTree(rawStores);
    if (!stores.isArray()) {
      throw new IllegalStateException("A lista de lojas autorizadas Uber Eats está inválida.");
    }
    List<Map<String, String>> result = new ArrayList<>();
    for (JsonNode store : stores) {
      String id = store.path("store_id").asText("");
      if (!id.isBlank()) {
        result.add(Map.of("store_id", id, "name", store.path("name").asText("Loja Uber Eats")));
      }
    }
    return List.copyOf(result);
  }

  private String validateRedirectUri(String redirectUri, String frontendOrigin) {
    try {
      java.net.URI redirect = java.net.URI.create(redirectUri);
      java.net.URI origin = java.net.URI.create(frontendOrigin);
      boolean localHttp =
          "http".equals(origin.getScheme())
              && List.of("localhost", "127.0.0.1").contains(origin.getHost());
      if (!List.of("http", "https").contains(origin.getScheme())
          || !(origin.getScheme().equals("https") || localHttp)
          || redirect.getUserInfo() != null
          || redirect.getQuery() == null
          || !"uber_eats_callback=1".equals(redirect.getQuery())
          || redirect.getFragment() != null
          || !"/".equals(redirect.getPath())
          || !Objects.equals(redirect.getScheme(), origin.getScheme())
          || !Objects.equals(redirect.getAuthority(), origin.getAuthority())) {
        throw new IllegalArgumentException(
            "A URL de retorno precisa ser a origem atual com `/?uber_eats_callback=1`.");
      }
      return redirect.toASCIIString();
    } catch (IllegalArgumentException exception) {
      throw new IllegalArgumentException(
          "A URL de retorno OAuth é inválida. Use a URL HTTPS atual do frontend ou localhost.");
    }
  }

  private void clearAuthorizationState(Map<String, Object> credentials) {
    credentials.remove("authorization_state");
    credentials.remove("authorization_state_expires_at");
    credentials.remove("authorization_redirect_uri");
  }

  public List<Map<String, Object>> getServiceAvailability(String tenantId) {
    Object availability = loadIntegration(tenantId).credentials().get("service_availability");
    return availability == null ? List.of() : parseServiceAvailability(availability);
  }

  public Map<String, Object> syncCatalog(String tenantId) {
    Integration integration = loadIntegration(tenantId);
    if (!"ACTIVE".equals(integration.status())) {
      throw new IllegalStateException(
          "Valide o acesso à loja de teste Uber Eats antes de publicar o cardápio.");
    }
    String storeId = requiredStoreId(integration.merchantId());
    List<Map<String, Object>> availability =
        parseServiceAvailability(integration.credentials().get("service_availability"));
    List<CatalogItem> items =
        jdbc.query(
            """
                SELECT item_id, name, description, category, price, available
                FROM tenant_delivery_catalog_items
                WHERE tenant_id = ? AND target_platforms @> '["UBER_EATS"]'::jsonb
                ORDER BY category, name
                """,
            (rs, row) ->
                new CatalogItem(
                    rs.getObject("item_id", UUID.class),
                    rs.getString("name"),
                    rs.getString("description"),
                    rs.getString("category"),
                    rs.getBigDecimal("price"),
                    rs.getBoolean("available")),
            tenantId);

    if (items.isEmpty()) {
      throw new IllegalStateException(
          "Cadastre ao menos um item antes de publicar o cardápio Uber Eats.");
    }
    List<CatalogItem> availableItems =
        items.stream().filter(item -> item != null && item.available()).toList();
    if (availableItems.isEmpty()) {
      throw new IllegalStateException(
          "Não há itens disponíveis para publicar. Marque ao menos um produto como disponível.");
    }
    for (CatalogItem item : availableItems) {
      if (item.price() == null || item.price().signum() <= 0) {
        throw new IllegalStateException(
            "O produto \"" + item.name() + "\" está sem um preço maior que zero.");
      }
    }

    try {
      String accessToken = accessToken(tenantId, integration.credentials());
      Map<String, Object> menu = buildMenuPayload(availableItems, availability);
      restClient
          .put()
          .uri(
              getApiBase()
                  + "/v2/eats/stores/"
                  + UriUtils.encodePathSegment(storeId, StandardCharsets.UTF_8)
                  + "/menus")
          .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken)
          .contentType(MediaType.APPLICATION_JSON)
          .body(menu)
          .retrieve()
          .onStatus(
              status -> status.isError(),
              (request, response) -> {
                throw new UberEatsApiException(
                    response.getStatusCode().value(),
                    "A Uber Eats recusou a publicação do cardápio.");
              })
          .toBodilessEntity();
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

    jdbc.update(
        """
                UPDATE tenant_delivery_integrations
                SET status = 'ACTIVE', catalog_sync_status = 'SYNCED',
                    last_catalog_sync_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = ?
                """,
        tenantId,
        PLATFORM);
    return Map.of(
        "status",
        "PUBLISHED",
        "merchant_id",
        storeId,
        "items_published",
        availableItems.size(),
        "items_omitted_unavailable",
        items.size() - availableItems.size(),
        "message",
        "A Uber Eats aceitou a substituição do cardápio no ambiente de testes.");
  }

  public List<Map<String, Object>> parseServiceAvailability(Object rawAvailability) {
    if (rawAvailability == null) {
      throw new IllegalStateException(
          "Configure os horários de funcionamento do cardápio Uber Eats antes de publicar.");
    }
    JsonNode availability = mapper.valueToTree(rawAvailability);
    if (!availability.isArray() || availability.isEmpty()) {
      throw new IllegalStateException(
          "Configure ao menos um dia e horário de funcionamento antes de publicar o cardápio.");
    }

    Set<String> seenDays = new HashSet<>();
    List<Map<String, Object>> normalized = new ArrayList<>();
    for (JsonNode day : availability) {
      String weekday = day.path("day_of_week").asText("").toLowerCase(Locale.ROOT);
      if (!WEEKDAYS.contains(weekday) || !seenDays.add(weekday)) {
        throw new IllegalArgumentException(
            "Os horários Uber Eats contêm um dia inválido ou duplicado.");
      }
      JsonNode periods = day.path("time_periods");
      if (!periods.isArray() || periods.size() != 1) {
        throw new IllegalArgumentException(
            "Informe exatamente um intervalo de funcionamento para cada dia aberto.");
      }
      String start = periods.get(0).path("start_time").asText("");
      String end = periods.get(0).path("end_time").asText("");
      LocalTime startTime;
      LocalTime endTime;
      try {
        if (!start.matches("(?:[01]\\d|2[0-3]):[0-5]\\d")
            || !end.matches("(?:[01]\\d|2[0-3]):[0-5]\\d")) {
          throw new IllegalArgumentException("Invalid time format");
        }
        startTime = LocalTime.parse(start);
        endTime = LocalTime.parse(end);
      } catch (RuntimeException exception) {
        throw new IllegalArgumentException("Informe horários válidos no formato HH:mm.");
      }
      if (!startTime.isBefore(endTime)) {
        throw new IllegalArgumentException(
            "O horário de encerramento deve ser posterior ao horário de abertura no mesmo dia.");
      }
      normalized.add(
          Map.of(
              "day_of_week",
              weekday,
              "time_periods",
              List.of(Map.of("start_time", start, "end_time", end))));
    }
    return List.copyOf(normalized);
  }

  Map<String, Object> buildMenuPayload(
      List<CatalogItem> items, List<Map<String, Object>> serviceAvailability) {
    Map<String, List<CatalogItem>> itemsByCategory = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    for (CatalogItem item : items) {
      itemsByCategory.computeIfAbsent(item.category(), unused -> new ArrayList<>()).add(item);
    }

    List<Map<String, Object>> uberItems = new ArrayList<>();
    List<Map<String, Object>> categories = new ArrayList<>();
    List<String> categoryIds = new ArrayList<>();
    for (Map.Entry<String, List<CatalogItem>> entry : itemsByCategory.entrySet()) {
      String categoryId = stableCategoryId(entry.getKey());
      categoryIds.add(categoryId);
      List<Map<String, String>> entities = new ArrayList<>();
      for (CatalogItem item : entry.getValue()) {
        int priceInMinorUnits;
        try {
          priceInMinorUnits = item.price().movePointRight(2).intValueExact();
        } catch (ArithmeticException exception) {
          throw new IllegalStateException(
              "O preço de \"" + item.name() + "\" excede o limite aceito pela API Uber Eats.");
        }

        Map<String, Object> uberItem = new LinkedHashMap<>();
        uberItem.put("id", item.id().toString());
        uberItem.put("title", translations(item.name()));
        if (item.description() != null && !item.description().isBlank()) {
          uberItem.put("description", translations(item.description()));
        }
        uberItem.put("quantity_info", Map.of());
        uberItem.put("price_info", Map.of("price", priceInMinorUnits));
        uberItems.add(uberItem);
        entities.add(Map.of("type", "ITEM", "id", item.id().toString()));
      }
      categories.add(
          Map.of(
              "id", categoryId,
              "title", translations(entry.getKey()),
              "entities", entities));
    }

    Map<String, Object> menu = new LinkedHashMap<>();
    menu.put("id", "alex-grid-main-menu");
    menu.put("title", translations("Cardápio"));
    menu.put("service_availability", serviceAvailability);
    menu.put("category_ids", categoryIds);

    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("items", uberItems);
    payload.put("modifier_groups", List.of());
    payload.put("categories", categories);
    payload.put("menus", List.of(menu));
    payload.put("display_options", Map.of());
    return payload;
  }

  private Map<String, Object> translations(String value) {
    return Map.of("translations", Map.of("pt_br", value));
  }

  private String stableCategoryId(String category) {
    return "cat-"
        + UUID.nameUUIDFromBytes(
            category.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8));
  }

  private synchronized String accessToken(String tenantId, Map<String, Object> credentials) {
    String cachedToken = text(credentials, "access_token");
    long cachedExpiry = longValue(credentials.get("access_token_expires_at"));
    if (!cachedToken.isBlank() && cachedExpiry > Instant.now().plusSeconds(300).getEpochSecond()) {
      return cachedToken;
    }

    String clientId = text(credentials, "client_id");
    String clientSecret = text(credentials, "client_secret");
    if (clientId.isBlank() || clientSecret.isBlank()) {
      throw new IllegalStateException("Configure o Client ID e o Client Secret Uber Eats.");
    }

    MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
    form.add("client_id", clientId);
    form.add("client_secret", clientSecret);
    form.add("grant_type", "client_credentials");
    form.add("scope", "eats.store");
    JsonNode token =
        restClient
            .post()
            .uri(getAuthBase() + "/token")
            .contentType(MediaType.MULTIPART_FORM_DATA)
            .body(form)
            .retrieve()
            .onStatus(
                status -> status.isError(),
                (request, response) -> {
                  throw new UberEatsApiException(
                      response.getStatusCode().value(),
                      "A Uber Eats recusou a autenticação OAuth.");
                })
            .body(JsonNode.class);
    String accessToken = token == null ? "" : token.path("access_token").asText("");
    if (accessToken.isBlank()) {
      throw new IllegalStateException("A resposta OAuth da Uber Eats não incluiu um access token.");
    }
    long expiresIn = token == null ? 0 : token.path("expires_in").asLong(0);
    if (expiresIn <= 0 || expiresIn > 2_592_000) {
      throw new IllegalStateException("A Uber Eats retornou uma validade de token inválida.");
    }
    credentials.put("access_token", accessToken);
    credentials.put(
        "access_token_expires_at", Instant.now().plusSeconds(expiresIn).getEpochSecond());
    saveCredentials(tenantId, credentials);
    return accessToken;
  }

  private void saveCredentials(String tenantId, Map<String, Object> credentials) {
    try {
      String ciphertext = tenants.encryptTenantData(CREDENTIAL_PURPOSE, credentials);
      String encrypted = mapper.writeValueAsString(Map.of("ciphertext", ciphertext));
      jdbc.update(
          """
                    UPDATE tenant_delivery_integrations
                    SET encrypted_credentials = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND platform = ?
                    """,
          encrypted,
          tenantId,
          PLATFORM);
    } catch (Exception exception) {
      throw new IllegalStateException(
          "Não foi possível proteger o token Uber Eats em repouso.", exception);
    }
  }

  private JsonNode getJson(String url, String accessToken, String action) {
    JsonNode response =
        restClient
            .get()
            .uri(url)
            .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken)
            .retrieve()
            .onStatus(
                status -> status.isError(),
                (request, result) -> {
                  throw new UberEatsApiException(
                      result.getStatusCode().value(),
                      "A Uber Eats recusou a solicitação para " + action + ".");
                })
            .body(JsonNode.class);
    if (response == null || response.isNull()) {
      throw new IllegalStateException("A Uber Eats retornou uma resposta vazia ao " + action + ".");
    }
    return response;
  }

  private Integration loadIntegration(String tenantId) {
    List<Map<String, Object>> rows =
        jdbc.queryForList(
            """
                SELECT merchant_id, status, encrypted_credentials
                FROM tenant_delivery_integrations
                WHERE tenant_id = ? AND platform = ?
                """,
            tenantId,
            PLATFORM);
    if (rows.isEmpty()) {
      throw new IllegalStateException(
          "A integração Uber Eats não está configurada para este negócio.");
    }
    Object rawCredentials = rows.getFirst().get("encrypted_credentials");
    if (rawCredentials == null) {
      throw new IllegalStateException("As credenciais Uber Eats ainda não foram configuradas.");
    }
    try {
      JsonNode wrapper = mapper.readTree(String.valueOf(rawCredentials));
      String ciphertext = wrapper.path("ciphertext").asText("");
      if (ciphertext.isBlank()) {
        throw new IllegalStateException("Formato das credenciais Uber Eats inválido.");
      }
      return new Integration(
          Objects.toString(rows.getFirst().get("merchant_id"), ""),
          new HashMap<>(tenants.decryptTenantData(CREDENTIAL_PURPOSE, ciphertext)),
          Objects.toString(rows.getFirst().get("status"), ""));
    } catch (IllegalStateException exception) {
      throw exception;
    } catch (Exception exception) {
      throw new IllegalStateException(
          "Não foi possível decifrar as credenciais Uber Eats.", exception);
    }
  }

  private String requiredStoreId(String storeId) {
    if (storeId == null || storeId.isBlank()) {
      throw new IllegalStateException(
          "Informe o ID da loja de teste Uber Eats provisionada para sua aplicação.");
    }
    return storeId.trim();
  }

  private String text(Map<String, Object> values, String key) {
    return Objects.toString(values.get(key), "").trim();
  }

  private long longValue(Object value) {
    if (value instanceof Number number) return number.longValue();
    try {
      return Long.parseLong(Objects.toString(value, ""));
    } catch (NumberFormatException ignored) {
      return 0;
    }
  }

  private static RestClient createRestClient() {
    SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
    requestFactory.setConnectTimeout(Duration.ofSeconds(5));
    requestFactory.setReadTimeout(Duration.ofSeconds(20));
    return RestClient.builder().requestFactory(requestFactory).build();
  }

  private Optional<String> firstText(JsonNode node, String... fields) {
    for (String field : fields) {
      String value = node.path(field).asText("").trim();
      if (!value.isBlank()) return Optional.of(value);
    }
    return Optional.empty();
  }

  record CatalogItem(
      UUID id,
      String name,
      String description,
      String category,
      BigDecimal price,
      boolean available) {}

  private record Integration(String merchantId, Map<String, Object> credentials, String status) {}

  public static class UberEatsApiException extends DeliveryPlatformApiException {
    public UberEatsApiException(int statusCode, String message) {
      super(statusCode, message + " HTTP " + statusCode + ".");
    }
  }

  // ────────────────────────────────────────────────────────────────────────────
  // WEBHOOK PROCESSING (IDEMPOTENT)
  // ────────────────────────────────────────────────────────────────────────────

  /**
   * Processa webhook da Uber Eats com validação de idempotência. Retorna true se processado, false
   * se duplicado.
   */
  @Transactional
  public boolean processWebhook(
      String tenantId, String idempotencyKey, String eventType, JsonNode payload) {
    // 1. Valida idempotency key
    if (idempotencyKey == null || idempotencyKey.isBlank()) {
      throw new IllegalArgumentException("Idempotency-Key header é obrigatório.");
    }

    // 2. Verifica duplicação (janela de 24h)
    Boolean exists =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                    SELECT 1 FROM tenant_delivery_webhook_events
                    WHERE tenant_id = ? AND idempotency_key = ?
                      AND received_at > CURRENT_TIMESTAMP - INTERVAL '24 hours'
                )
                """,
            Boolean.class,
            tenantId,
            idempotencyKey);
    if (Boolean.TRUE.equals(exists)) {
      return false; // Duplicado - não processa novamente
    }

    // 3. Persiste evento de webhook
    jdbc.update(
        """
                INSERT INTO tenant_delivery_webhook_events
                  (tenant_id, idempotency_key, event_type, payload)
                VALUES (?, ?, ?, ?::jsonb)
                """,
        tenantId,
        idempotencyKey,
        eventType,
        payload.toString());

    try {
      // 4. Extrai informações do evento
      String orderId = extractOrderId(payload);
      String merchantId = extractMerchantId(payload);
      String status = mapUberEatsEventToStatus(eventType);

      // 5. Se tem order_id e merchant_id, roteia o pedido
      if (orderId != null && merchantId != null) {
        driverPoolService.routeOrderByMerchantId(
            tenantId, PLATFORM, merchantId, UUID.fromString(orderId));
      }

      // 6. Atualiza status do pedido se aplicável
      if (orderId != null && status != null) {
        updateOrderStatus(tenantId, orderId, status);
      }

      // 7. Marca como processado com sucesso
      jdbc.update(
          """
                    UPDATE tenant_delivery_webhook_events
                    SET processed_at = CURRENT_TIMESTAMP, success = TRUE
                    WHERE tenant_id = ? AND idempotency_key = ?
                    """,
          tenantId,
          idempotencyKey);

      return true;
    } catch (Exception e) {
      // 8. Marca como falhou
      jdbc.update(
          """
                    UPDATE tenant_delivery_webhook_events
                    SET processed_at = CURRENT_TIMESTAMP, success = FALSE, error_message = ?
                    WHERE tenant_id = ? AND idempotency_key = ?
                    """,
          e.getMessage(),
          tenantId,
          idempotencyKey);
      throw e;
    }
  }

  /**
   * Extrai o ID do pedido do payload do webhook Uber Eats. Formatos: {"order": {"order_id": "..."}}
   * ou {"order_id": "..."}
   */
  private String extractOrderId(JsonNode payload) {
    JsonNode orderNode = payload.path("order");
    if (orderNode.isMissingNode() || orderNode.isNull()) {
      orderNode = payload;
    }
    return orderNode.path("order_id").asText(null);
  }

  /**
   * Extrai o merchant_id (store_id) do payload do webhook Uber Eats. Formatos: {"store_id": "..."}
   * ou {"order": {"store_id": "..."}}
   */
  private String extractMerchantId(JsonNode payload) {
    JsonNode orderNode = payload.path("order");
    if (orderNode.isMissingNode() || orderNode.isNull()) {
      orderNode = payload;
    }
    return orderNode.path("store_id").asText(null);
  }

  /**
   * Mapeia eventos Uber Eats para status internos. Eventos: ORDER_PLACED, ORDER_ACCEPTED,
   * ORDER_READY, ORDER_PICKED_UP, ORDER_DELIVERED, ORDER_CANCELLED
   */
  private String mapUberEatsEventToStatus(String eventType) {
    return switch (eventType != null ? eventType.toUpperCase(Locale.ROOT) : "") {
      case "ORDER_PLACED", "ORDER_CREATED" -> "PENDING";
      case "ORDER_ACCEPTED", "ORDER_CONFIRMED" -> "ACCEPTED";
      case "ORDER_READY", "ORDER_PREPARED" -> "READY_FOR_PICKUP";
      case "ORDER_PICKED_UP", "COURIER_ARRIVED", "COURIER_PICKED_UP" -> "PICKED_UP";
      case "ORDER_DELIVERED", "ORDER_COMPLETED" -> "DELIVERED";
      case "ORDER_CANCELLED", "ORDER_CANCELED" -> "CANCELLED";
      default -> null;
    };
  }

  /** Atualiza status do pedido na tabela tenant_delivery_orders. */
  private void updateOrderStatus(String tenantId, String orderId, String status) {
    jdbc.update(
        """
                UPDATE tenant_delivery_orders
                SET status = ?, updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND external_order_id = ?
                """,
        status,
        tenantId,
        orderId);
  }

  /** Consulta histórico de webhooks processados. */
  public List<Map<String, Object>> getWebhookHistory(String tenantId, int limit, int offset) {
    return jdbc.queryForList(
        """
                SELECT id, idempotency_key, event_type, payload,
                       received_at, processed_at, success, error_message
                FROM tenant_delivery_webhook_events
                WHERE tenant_id = ?
                ORDER BY received_at DESC
                LIMIT ? OFFSET ?
                """,
        tenantId,
        limit,
        offset);
  }
}
