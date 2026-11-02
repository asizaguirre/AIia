/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;

import com.alexai.platform.security.AuthenticatedUser;
import org.junit.jupiter.api.Test;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

class AdminPortalControllerTest {

  @Test
  void blocksPortalReadsForNonAdminUsers() {
    AdminPortalController controller =
        new AdminPortalController(
            new StandardEnvironment(), mock(JdbcTemplate.class), new RestTemplateBuilder());

    var response = controller.health(new AuthenticatedUser("user@example.test", false));

    assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
  }
}
