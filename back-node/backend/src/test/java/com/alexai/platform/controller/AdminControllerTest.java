/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.alexai.platform.service.AdminAuthService;
import com.alexai.platform.service.GoogleIdentityService;
import com.alexai.platform.service.JwtService;
import com.alexai.platform.service.UserAccessService;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class AdminControllerTest {

  @Test
  void revokesGrantedAccessForConfiguredAdmin() throws Exception {
    AdminAuthService admins = mock(AdminAuthService.class);
    UserAccessService access = mock(UserAccessService.class);
    when(admins.isAdmin("admin@example.test")).thenReturn(true);
    when(admins.isAdmin("user@example.test")).thenReturn(false);
    List<Map<String, Object>> users = new ArrayList<>();
    users.add(new HashMap<>(Map.of("id", "user-1", "email", "user@example.test")));
    when(access.readUsers()).thenReturn(users);
    AdminController controller = createController(admins, access);

    var response = controller.removeUser("user-1", "admin@example.test");

    assertEquals(HttpStatus.NO_CONTENT, response.getStatusCode());
    assertTrue(users.isEmpty());
    verify(access).writeUsers(users);
  }

  @Test
  void preventsRevokingAnAdministratorConfiguredOnTheServer() throws Exception {
    AdminAuthService admins = mock(AdminAuthService.class);
    UserAccessService access = mock(UserAccessService.class);
    when(admins.isAdmin("admin@example.test")).thenReturn(true);
    List<Map<String, Object>> users = new ArrayList<>();
    users.add(new HashMap<>(Map.of("id", "admin-1", "email", "admin@example.test")));
    when(access.readUsers()).thenReturn(users);
    AdminController controller = createController(admins, access);

    var response = controller.removeUser("admin-1", "admin@example.test");

    assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
    verify(access, never()).writeUsers(anyList());
  }

  private AdminController createController(AdminAuthService admins, UserAccessService access) {
    return new AdminController(
        admins,
        access,
        mock(GoogleIdentityService.class),
        mock(JwtService.class),
        "google-client-id",
        "/tmp/back-node-public-key.pub");
  }
}
