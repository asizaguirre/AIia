/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.alexai.platform.config.CorsConfig;
import com.alexai.platform.service.EmailAuthService;
import com.alexai.platform.service.JwtService;
import com.alexai.platform.service.TenantProvisioningService;
import com.alexai.platform.service.UserAccessService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class AuthorizationMatrixTest {

  private JwtService jwtService;
  private UserAccessService users;
  private ApiAuthenticationFilter filter;

  @BeforeEach
  void setUp() {
    jwtService = mock(JwtService.class);
    users = mock(UserAccessService.class);
    CorsConfig corsConfig = mock(CorsConfig.class);
    filter =
        new ApiAuthenticationFilter(
            jwtService,
            mock(EmailAuthService.class),
            users,
            mock(TenantProvisioningService.class),
            new ObjectMapper(),
            corsConfig);
  }

  @Test
  void onlyAdminsCanAccessAdminEndpoints() throws Exception {
    MockHttpServletRequest request = request("/api/clientes", "member-token");
    when(jwtService.authenticate("member-token"))
        .thenReturn(new AuthenticatedUser("member@example.test", false));
    when(users.isAllowed("member@example.test")).thenReturn(true);
    MockHttpServletResponse response = new MockHttpServletResponse();

    filter.doFilter(
        request,
        response,
        (req, res) -> {
          throw new AssertionError("A non-admin reached an admin endpoint.");
        });

    assertEquals(403, response.getStatus());
    verify(users).isAllowed("member@example.test");
  }

  @Test
  void allowsAdminsToAccessAdminEndpoints() throws Exception {
    MockHttpServletRequest request = request("/api/clientes", "admin-token");
    AuthenticatedUser admin = new AuthenticatedUser("admin@example.test", true);
    when(jwtService.authenticate("admin-token")).thenReturn(admin);
    MockHttpServletResponse response = new MockHttpServletResponse();

    filter.doFilter(
        request,
        response,
        (req, res) ->
            assertSame(
                admin,
                ((HttpServletRequest) req).getAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE)));

    assertEquals(200, response.getStatus());
    verify(users, never()).isAllowed("admin@example.test");
  }

  @Test
  void requiresAuthenticationForProtectedEndpoints() throws Exception {
    MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/clientes");
    MockHttpServletResponse response = new MockHttpServletResponse();

    filter.doFilter(
        request,
        response,
        (req, res) -> {
          throw new AssertionError("An unauthenticated request reached a protected endpoint.");
        });

    assertEquals(401, response.getStatus());
  }

  private MockHttpServletRequest request(String path, String token) {
    MockHttpServletRequest request = new MockHttpServletRequest("GET", path);
    request.addHeader("Authorization", token);
    return request;
  }
}
