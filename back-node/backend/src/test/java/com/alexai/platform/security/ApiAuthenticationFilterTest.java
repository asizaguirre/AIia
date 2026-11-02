/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.alexai.platform.config.CorsConfig;
import com.alexai.platform.service.JwtService;
import com.alexai.platform.service.TenantProvisioningService;
import com.alexai.platform.service.UserAccessService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class ApiAuthenticationFilterTest {

  private JwtService jwt;
  private UserAccessService users;
  private TenantProvisioningService tenants;
  private CorsConfig corsConfig;
  private ApiAuthenticationFilter filter;

  @BeforeEach
  void setUp() {
    jwt = mock(JwtService.class);
    users = mock(UserAccessService.class);
    tenants = mock(TenantProvisioningService.class);
    corsConfig = mock(CorsConfig.class);
    when(corsConfig.getAllowedOrigins()).thenReturn(Set.of());
    filter =
        new ApiAuthenticationFilter(
            jwt,
            mock(com.alexai.platform.service.EmailAuthService.class),
            users,
            tenants,
            new ObjectMapper(),
            corsConfig);
  }

  @Test
  void rejectsRequestsWithoutValidJwt() throws Exception {
    MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/agents/custom");
    MockHttpServletResponse response = new MockHttpServletResponse();

    filter.doFilter(
        request,
        response,
        (req, res) -> {
          throw new AssertionError("Unauthenticated request reached the handler.");
        });

    assertEquals(401, response.getStatus());
  }

  @Test
  void rejectsEmailSpoofingInRequestBody() throws Exception {
    when(jwt.authenticate("Bearer valid"))
        .thenReturn(new AuthenticatedUser("user@example.com", false));
    when(users.isAllowed("user@example.com")).thenReturn(true);
    MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/chat");
    request.addHeader("Authorization", "Bearer valid");
    request.setContentType("application/json");
    request.setContent(
        "{\"email\":\"other@example.com\",\"message\":\"hello\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse response = new MockHttpServletResponse();

    filter.doFilter(
        request,
        response,
        (req, res) -> {
          throw new AssertionError("Spoofed identity reached the handler.");
        });

    assertEquals(403, response.getStatus());
  }

  @Test
  void acceptsOnlyMatchingIdentityAndReplaysTheJsonBody() throws Exception {
    when(jwt.authenticate("Bearer valid"))
        .thenReturn(new AuthenticatedUser("user@example.com", false));
    when(users.isAllowed("user@example.com")).thenReturn(true);
    MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/chat");
    request.addHeader("Authorization", "Bearer valid");
    request.setContentType("application/json");
    request.setContent(
        "{\"email\":\"user@example.com\",\"message\":\"hello\"}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse response = new MockHttpServletResponse();
    AtomicReference<String> body = new AtomicReference<>();

    filter.doFilter(
        request,
        response,
        (req, res) -> {
          HttpServletRequest authenticated = (HttpServletRequest) req;
          assertEquals(
              new AuthenticatedUser("user@example.com", false),
              authenticated.getAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE));
          body.set(
              new String(authenticated.getInputStream().readAllBytes(), StandardCharsets.UTF_8));
        });

    assertEquals(200, response.getStatus());
    assertTrue(body.get().contains("\"message\":\"hello\""));
    verify(users).isAllowed("user@example.com");
  }

  @Test
  void authenticatesTenantHmacAndReplaysTheSignedBody() throws Exception {
    String tenantId = "tnt_123";
    String token = "tk_live_test";
    String nonce = "nonce_123";
    String secret = "hmac-secret";
    String timestamp = Long.toString(System.currentTimeMillis() / 1000);
    String body = "{\"query\":\"hello\"}";
    when(tenants.authenticateTenant(tenantId, token))
        .thenReturn(
            new TenantProvisioningService.TenantAuthentication(
                tenantId, "owner@example.com", secret));
    when(tenants.consumeNonce(tenantId, nonce)).thenReturn(true);

    MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/tenant/rag/search");
    request.addHeader("X-Tenant-ID", tenantId);
    request.addHeader("X-Tenant-Token", token);
    request.addHeader("X-Timestamp", timestamp);
    request.addHeader("X-Nonce", nonce);
    request.addHeader(
        "X-Signature", sign(secret, tenantId + ":" + timestamp + ":" + nonce + ":" + body));
    request.setContentType("application/json");
    request.setContent(body.getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse response = new MockHttpServletResponse();
    AtomicReference<String> replayedBody = new AtomicReference<>();

    filter.doFilter(
        request,
        response,
        (req, res) -> {
          HttpServletRequest authenticated = (HttpServletRequest) req;
          assertEquals(
              tenantId,
              ((TenantProvisioningService.TenantAuthentication)
                      authenticated.getAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE))
                  .tenantId());
          replayedBody.set(
              new String(authenticated.getInputStream().readAllBytes(), StandardCharsets.UTF_8));
        });

    assertEquals(200, response.getStatus());
    assertEquals(body, replayedBody.get());
    verify(tenants).consumeNonce(tenantId, nonce);
  }

  @Test
  void rejectsInvalidTenantSignatureBeforeConsumingNonce() throws Exception {
    when(tenants.authenticateTenant("tnt_123", "tk_live_test"))
        .thenReturn(
            new TenantProvisioningService.TenantAuthentication(
                "tnt_123", "owner@example.com", "hmac-secret"));
    MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/tenant/agents");
    request.addHeader("X-Tenant-ID", "tnt_123");
    request.addHeader("X-Tenant-Token", "tk_live_test");
    request.addHeader("X-Timestamp", Long.toString(System.currentTimeMillis() / 1000));
    request.addHeader("X-Nonce", "nonce_123");
    request.addHeader("X-Signature", "00".repeat(32));
    request.setContentType("application/json");
    request.setContent("{}".getBytes(StandardCharsets.UTF_8));
    MockHttpServletResponse response = new MockHttpServletResponse();

    filter.doFilter(
        request,
        response,
        (req, res) -> {
          throw new AssertionError("Invalid tenant signature reached the handler.");
        });

    assertEquals(401, response.getStatus());
    verify(tenants, never()).consumeNonce("tnt_123", "nonce_123");
  }

  @Test
  void allowsVerifiedUsersToUseOnlyTheirBusinessSelfServiceWithoutGeneralAccess() throws Exception {
    when(jwt.authenticate("Bearer session"))
        .thenReturn(new AuthenticatedUser("owner@example.com", false));
    MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/business/my");
    request.addHeader("Authorization", "Bearer session");
    MockHttpServletResponse response = new MockHttpServletResponse();
    AtomicReference<AuthenticatedUser> authenticatedUser = new AtomicReference<>();

    filter.doFilter(
        request,
        response,
        (req, res) ->
            authenticatedUser.set(
                (AuthenticatedUser)
                    ((HttpServletRequest) req)
                        .getAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE)));

    assertEquals(200, response.getStatus());
    assertEquals(new AuthenticatedUser("owner@example.com", false), authenticatedUser.get());
  }

  @Test
  void allowsPublicMenuReadsAndOrderSubmissionWithoutTenantCredentials() throws Exception {
    for (String[] route :
        new String[][] {
          {"GET", "/api/public/delivery-menu/loja-demo"},
          {"GET", "/api/public/delivery-menu/media/123e4567-e89b-12d3-a456-426614174000"},
          {"GET", "/api/public/delivery-menu/loja-demo/delivery-options"},
          {"POST", "/api/public/delivery-menu/loja-demo/orders"},
          {"POST", "/api/public/delivery-menu/loja-demo/agent-chat"},
        }) {
      MockHttpServletRequest request = new MockHttpServletRequest(route[0], route[1]);
      MockHttpServletResponse response = new MockHttpServletResponse();
      AtomicReference<Boolean> reachedHandler = new AtomicReference<>(false);

      filter.doFilter(request, response, (req, res) -> reachedHandler.set(true));

      assertEquals(200, response.getStatus(), route[1]);
      assertEquals(Boolean.TRUE, reachedHandler.get(), route[1]);
    }
  }

  private String sign(String secret, String message) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
    return HexFormat.of().formatHex(mac.doFinal(message.getBytes(StandardCharsets.UTF_8)));
  }
}
