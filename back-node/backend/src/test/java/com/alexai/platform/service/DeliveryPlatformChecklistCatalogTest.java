/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class DeliveryPlatformChecklistCatalogTest {

  @Test
  void checklistsAreSpecificToEachDeliveryPlatform() {
    List<String> platforms = List.of("IFOOD", "RAPPI", "UBER_EATS", "99FOOD", "KEETA");

    List<Map<String, Object>> checklists =
        platforms.stream()
            .map(platform -> DeliveryPlatformChecklistCatalog.getChecklist(platform, "AVAILABLE"))
            .toList();

    assertEquals(
        List.of("iFood", "Rappi", "Uber Eats / Direct", "99Food", "Keeta"),
        checklists.stream().map(guide -> guide.get("platform_name")).toList());
    assertEquals(
        5, checklists.stream().map(guide -> guide.get("cnae_required")).distinct().count());
    assertEquals(
        5, checklists.stream().map(guide -> guide.get("required_documents")).distinct().count());
    assertEquals(
        5, checklists.stream().map(guide -> guide.get("logistics_options")).distinct().count());
    assertNotEquals("Plataforma de entrega", checklists.getFirst().get("platform_name"));
  }

  @Test
  void checklistKeepsTheAdapterEnvironment() {
    Map<String, Object> guide =
        DeliveryPlatformChecklistCatalog.getChecklist("UBER_EATS", "SANDBOX");

    assertEquals("SANDBOX", guide.get("integration_environment"));
    assertEquals("Uber Eats / Direct", guide.get("platform_name"));
  }
}
