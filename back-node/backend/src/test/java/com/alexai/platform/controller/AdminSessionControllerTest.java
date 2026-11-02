/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.alexai.platform.service.AdminAuthService;
import com.alexai.platform.service.GoogleIdentityService;
import com.alexai.platform.service.JwtService;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class AdminSessionControllerTest {

  @Test
  void createsAdminSessionFromVerifiedGoogleIdentityNotSubmittedEmail() throws Exception {
    AdminAuthService admins = mock(AdminAuthService.class);
    JwtService jwt = mock(JwtService.class);
    GoogleIdentityService google = mock(GoogleIdentityService.class);
    when(google.verify("google-id-token"))
        .thenReturn(
            Optional.of(
                new GoogleIdentityService.GoogleIdentity(
                    "verified@example.com", "Verified User", "")));
    when(admins.isAdmin("verified@example.com")).thenReturn(true);
    when(jwt.issueSessionToken("verified@example.com", true)).thenReturn("signed-session");
    var controller = new AdminSessionController(admins, jwt, google);

    var response =
        controller.login(
            Map.of(
                "credential", "google-id-token",
                "email", "spoofed@example.com"));

    assertEquals(HttpStatus.OK, response.getStatusCode());
    assertEquals("verified@example.com", ((Map<?, ?>) response.getBody()).get("email"));
    assertEquals("signed-session", ((Map<?, ?>) response.getBody()).get("token"));
    assertEquals("ADMIN", ((Map<?, ?>) response.getBody()).get("role"));
    verify(jwt).issueSessionToken("verified@example.com", true);
    verify(admins).isAdmin("verified@example.com");
    verify(admins, never()).isAdmin("spoofed@example.com");
  }

  @Test
  void refusesInvalidGoogleCredential() throws Exception {
    AdminAuthService admins = mock(AdminAuthService.class);
    JwtService jwt = mock(JwtService.class);
    GoogleIdentityService google = mock(GoogleIdentityService.class);
    when(google.verify("invalid")).thenReturn(Optional.empty());
    var controller = new AdminSessionController(admins, jwt, google);

    var response = controller.login(Map.of("credential", "invalid"));

    assertEquals(HttpStatus.UNAUTHORIZED, response.getStatusCode());
    assertFalse(((Map<?, ?>) response.getBody()).containsKey("token"));
    verify(jwt, never())
        .issueSessionToken(
            org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyBoolean());
  }
}
