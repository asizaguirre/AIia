/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Base64;
import org.junit.jupiter.api.Test;

class TenantProvisioningServiceTest {

  @Test
  void activationCodesContain256RandomBits() {
    String first = TenantProvisioningService.generateActivationCode();
    String second = TenantProvisioningService.generateActivationCode();

    assertEquals(43, first.length());
    assertTrue(first.matches("[A-Za-z0-9_-]{43}"));
    assertEquals(32, Base64.getUrlDecoder().decode(first).length);
    assertNotEquals(first, second);
  }
}
