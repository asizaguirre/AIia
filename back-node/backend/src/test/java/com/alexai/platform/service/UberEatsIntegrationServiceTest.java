/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.http.HttpMethod.GET;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class UberEatsIntegrationServiceTest {
  private final ObjectMapper mapper = new ObjectMapper();

  @Test
  void buildsMenuPayloadWithPortugueseTranslationsAndMinorUnitPrices() {
    JdbcTemplate jdbc = mock(JdbcTemplate.class);
    TenantProvisioningService tenants = mock(TenantProvisioningService.class);
    UberEatsIntegrationService service =
        new UberEatsIntegrationService(
            jdbc,
            mapper,
            tenants,
            mock(DeliveryDriverPoolService.class),
            RestClient.builder().build());
    UUID id = UUID.fromString("6a47fc78-54b3-4f2c-9a2c-f7a1bb042b41");
    var item =
        new UberEatsIntegrationService.CatalogItem(
            id, "Café", "Café coado", "Bebidas", new BigDecimal("7.50"), true);
    List<Map<String, Object>> hours =
        List.of(
            Map.of(
                "day_of_week",
                "monday",
                "time_periods",
                List.of(Map.of("start_time", "09:00", "end_time", "18:00"))));

    Map<String, Object> payload = service.buildMenuPayload(List.of(item), hours);
    @SuppressWarnings("unchecked")
    Map<String, Object> serializedItem =
        (Map<String, Object>) ((List<?>) payload.get("items")).getFirst();
    @SuppressWarnings("unchecked")
    Map<String, Object> itemPrice = (Map<String, Object>) serializedItem.get("price_info");

    assertEquals(750, itemPrice.get("price"));
    assertEquals(Map.of("translations", Map.of("pt_br", "Café")), serializedItem.get("title"));
    assertEquals(1, ((List<?>) payload.get("categories")).size());
    assertTrue(((List<?>) payload.get("menus")).size() == 1);
  }

  @Test
  void rejectsMenuPublicationHoursThatCouldAccidentallyExtendStoreAvailability() {
    JdbcTemplate jdbc = mock(JdbcTemplate.class);
    TenantProvisioningService tenants = mock(TenantProvisioningService.class);
    UberEatsIntegrationService service =
        new UberEatsIntegrationService(
            jdbc,
            mapper,
            tenants,
            mock(DeliveryDriverPoolService.class),
            RestClient.builder().build());

    assertThrows(IllegalStateException.class, () -> service.parseServiceAvailability(List.of()));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            service.parseServiceAvailability(
                List.of(
                    Map.of(
                        "day_of_week",
                        "monday",
                        "time_periods",
                        List.of(Map.of("start_time", "22:00", "end_time", "09:00"))))));
  }

  @Test
  void authenticatesAndReadsOnlyTheConfiguredSandboxStore() throws Exception {
    JdbcTemplate jdbc = mock(JdbcTemplate.class);
    TenantProvisioningService tenants = mock(TenantProvisioningService.class);
    RestClient.Builder builder = RestClient.builder();
    MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
    when(jdbc.queryForList(anyString(), eq("tenant-1"), eq("UBER_EATS")))
        .thenReturn(
            List.of(
                Map.of(
                    "merchant_id", "test-store-1",
                    "encrypted_credentials", "{\"ciphertext\":\"ciphertext\"}")));
    when(tenants.decryptTenantData("delivery:UBER_EATS", "ciphertext"))
        .thenReturn(Map.of("client_id", "test-app-id", "client_secret", "test-secret"));
    when(tenants.encryptTenantData(eq("delivery:UBER_EATS"), anyMap()))
        .thenReturn("encrypted-token-state");

    server
        .expect(requestTo("https://sandbox-auth.uber.com/oauth/v2/token"))
        .andExpect(method(POST))
        .andExpect(content().contentTypeCompatibleWith(MediaType.MULTIPART_FORM_DATA))
        .andExpect(content().string(org.hamcrest.Matchers.containsString("test-app-id")))
        .andExpect(content().string(org.hamcrest.Matchers.containsString("test-secret")))
        .andRespond(
            withSuccess(
                """
                        {"access_token":"sandbox-access-token","expires_in":2592000}
                        """,
                MediaType.APPLICATION_JSON));
    server
        .expect(requestTo("https://test-api.uber.com/v1/eats/stores/test-store-1"))
        .andExpect(method(GET))
        .andExpect(header("Authorization", "Bearer sandbox-access-token"))
        .andRespond(
            withSuccess(
                """
                        {"store_id":"test-store-1","name":"Loja Sandbox"}
                        """,
                MediaType.APPLICATION_JSON));

    UberEatsIntegrationService service =
        new UberEatsIntegrationService(
            jdbc, mapper, tenants, mock(DeliveryDriverPoolService.class), builder.build());
    Map<String, Object> result = service.testConnection("tenant-1");

    assertEquals("CONNECTED", result.get("status"));
    assertEquals("SANDBOX", result.get("environment"));
    assertEquals("Loja Sandbox", result.get("store_name"));
    server.verify();
  }

  @Test
  void completesAuthorizationCodeExchangeAndReturnsOnlyAuthorizedStores() throws Exception {
    JdbcTemplate jdbc = mock(JdbcTemplate.class);
    TenantProvisioningService tenants = mock(TenantProvisioningService.class);
    RestClient.Builder builder = RestClient.builder();
    MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
    String redirectUri = "https://frontend.example/?uber_eats_callback=1";
    String state = "single-use-state";
    when(jdbc.queryForList(anyString(), eq("tenant-1"), eq("UBER_EATS")))
        .thenReturn(
            List.of(
                Map.of(
                    "merchant_id", "",
                    "status", "PENDING_AUTHORIZATION",
                    "encrypted_credentials", "{\"ciphertext\":\"ciphertext\"}")));
    when(tenants.decryptTenantData("delivery:UBER_EATS", "ciphertext"))
        .thenReturn(
            Map.of(
                "client_id",
                "test-app-id",
                "client_secret",
                "test-secret",
                "authorization_state",
                state,
                "authorization_state_expires_at",
                Instant.now().plusSeconds(120).getEpochSecond(),
                "authorization_redirect_uri",
                redirectUri));
    when(tenants.encryptTenantData(eq("delivery:UBER_EATS"), anyMap()))
        .thenReturn("encrypted-state");

    server
        .expect(requestTo("https://sandbox-auth.uber.com/oauth/v2/token"))
        .andExpect(method(POST))
        .andExpect(content().contentTypeCompatibleWith(MediaType.MULTIPART_FORM_DATA))
        .andExpect(content().string(org.hamcrest.Matchers.containsString("grant_type")))
        .andExpect(content().string(org.hamcrest.Matchers.containsString("authorization_code")))
        .andExpect(content().string(org.hamcrest.Matchers.containsString("auth-code")))
        .andExpect(content().string(org.hamcrest.Matchers.containsString(redirectUri)))
        .andRespond(
            withSuccess(
                """
                        {"access_token":"provisioning-token","expires_in":3600}
                        """,
                MediaType.APPLICATION_JSON));
    server
        .expect(requestTo("https://test-api.uber.com/v1/eats/stores"))
        .andExpect(method(GET))
        .andExpect(header("Authorization", "Bearer provisioning-token"))
        .andRespond(
            withSuccess(
                """
                        {"stores":[
                          {"store_id":"test-store-1","name":"Loja Teste"}
                        ]}
                        """,
                MediaType.APPLICATION_JSON));

    UberEatsIntegrationService service =
        new UberEatsIntegrationService(
            jdbc, mapper, tenants, mock(DeliveryDriverPoolService.class), builder.build());
    List<Map<String, String>> stores =
        service.completeAuthorization("tenant-1", "auth-code", state);

    assertEquals(1, stores.size());
    assertEquals("test-store-1", stores.getFirst().get("store_id"));
    assertEquals("Loja Teste", stores.getFirst().get("name"));
    server.verify();
  }

  @Test
  void rejectsAuthorizationStateMismatchAndUntrustedRedirectOrigins() {
    JdbcTemplate jdbc = mock(JdbcTemplate.class);
    TenantProvisioningService tenants = mock(TenantProvisioningService.class);
    RestClient.Builder builder = RestClient.builder();
    MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
    when(jdbc.queryForList(anyString(), eq("tenant-1"), eq("UBER_EATS")))
        .thenReturn(
            List.of(
                Map.of(
                    "merchant_id", "",
                    "status", "PENDING_AUTHORIZATION",
                    "encrypted_credentials", "{\"ciphertext\":\"ciphertext\"}")));
    when(tenants.decryptTenantData("delivery:UBER_EATS", "ciphertext"))
        .thenReturn(
            Map.of(
                "client_id", "test-app-id",
                "client_secret", "test-secret",
                "authorization_state", "expected-state",
                "authorization_state_expires_at", Instant.now().plusSeconds(120).getEpochSecond(),
                "authorization_redirect_uri", "http://localhost:8080/?uber_eats_callback=1"));

    UberEatsIntegrationService service =
        new UberEatsIntegrationService(
            jdbc, mapper, tenants, mock(DeliveryDriverPoolService.class), builder.build());

    assertThrows(
        IllegalArgumentException.class,
        () -> service.completeAuthorization("tenant-1", "auth-code", "attacker-state"));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            service.startAuthorization(
                "tenant-1",
                "https://attacker.example/?uber_eats_callback=1",
                "https://frontend.example"));
    server.verify();
  }

  @Test
  void rejectsExpiredAuthorizationStateAndExpiredStoreAuthorization() {
    JdbcTemplate jdbc = mock(JdbcTemplate.class);
    TenantProvisioningService tenants = mock(TenantProvisioningService.class);
    when(jdbc.queryForList(anyString(), eq("tenant-1"), eq("UBER_EATS")))
        .thenReturn(
            List.of(
                Map.of(
                    "merchant_id", "",
                    "status", "PENDING_AUTHORIZATION",
                    "encrypted_credentials", "{\"ciphertext\":\"ciphertext\"}")));
    when(tenants.decryptTenantData("delivery:UBER_EATS", "ciphertext"))
        .thenReturn(
            Map.of(
                "client_id", "test-app-id",
                "client_secret", "test-secret",
                "authorization_state", "expired-state",
                "authorization_state_expires_at", Instant.now().minusSeconds(1).getEpochSecond(),
                "authorization_redirect_uri", "http://localhost:8080/?uber_eats_callback=1",
                "authorization_access_token_expires_at",
                    Instant.now().minusSeconds(1).getEpochSecond(),
                "authorized_test_stores",
                    List.of(Map.of("store_id", "authorized-store", "name", "Loja autorizada"))));
    when(tenants.encryptTenantData(eq("delivery:UBER_EATS"), anyMap()))
        .thenReturn("encrypted-state");

    UberEatsIntegrationService service =
        new UberEatsIntegrationService(
            jdbc,
            mapper,
            tenants,
            mock(DeliveryDriverPoolService.class),
            RestClient.builder().build());

    assertThrows(
        IllegalArgumentException.class,
        () -> service.completeAuthorization("tenant-1", "auth-code", "expired-state"));
    assertThrows(
        IllegalStateException.class,
        () -> service.selectAuthorizedStore("tenant-1", "authorized-store"));
    verify(jdbc).update(anyString(), any(), eq("tenant-1"), eq("UBER_EATS"));
  }

  @Test
  void allowsSelectingOnlyAStoreInTheUnexpiredAuthorizationResponse() {
    JdbcTemplate jdbc = mock(JdbcTemplate.class);
    TenantProvisioningService tenants = mock(TenantProvisioningService.class);
    when(jdbc.queryForList(anyString(), eq("tenant-1"), eq("UBER_EATS")))
        .thenReturn(
            List.of(
                Map.of(
                    "merchant_id", "",
                    "status", "PENDING_AUTHORIZATION",
                    "encrypted_credentials", "{\"ciphertext\":\"ciphertext\"}")));
    when(tenants.decryptTenantData("delivery:UBER_EATS", "ciphertext"))
        .thenReturn(
            Map.of(
                "client_id",
                "test-app-id",
                "client_secret",
                "test-secret",
                "authorization_access_token_expires_at",
                Instant.now().plusSeconds(120).getEpochSecond(),
                "authorized_test_stores",
                List.of(Map.of("store_id", "authorized-store", "name", "Loja autorizada"))));

    UberEatsIntegrationService service =
        new UberEatsIntegrationService(
            jdbc,
            mapper,
            tenants,
            mock(DeliveryDriverPoolService.class),
            RestClient.builder().build());

    assertThrows(
        IllegalArgumentException.class,
        () -> service.selectAuthorizedStore("tenant-1", "other-store"));
    service.selectAuthorizedStore("tenant-1", "authorized-store");

    verify(jdbc).update(anyString(), eq("authorized-store"), eq("tenant-1"), eq("UBER_EATS"));
  }
}
