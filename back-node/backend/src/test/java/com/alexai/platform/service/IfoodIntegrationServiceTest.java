/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

class IfoodIntegrationServiceTest {
  private final ObjectMapper mapper = new ObjectMapper();
  private IfoodIntegrationService service;

  @BeforeEach
  void setUp() {
    service =
        new IfoodIntegrationService(
            mock(JdbcTemplate.class),
            mapper,
            mock(TenantProvisioningService.class),
            mock(PlatformDeliveryIntegrationService.class));
  }

  @Test
  void importsFlatCatalogItemReturnedByIfoodCategoryItemsEndpoint() throws Exception {
    var entry =
        mapper.readTree(
            """
                {
                  "id": "ifood-item-123",
                  "name": "Prato da casa",
                  "description": "Arroz, feijão e grelhado",
                  "status": "AVAILABLE",
                  "price": { "value": 32.5 },
                  "optionGroups": []
                }
                """);

    var result = service.parseCatalogItem("tenant-1", "Pratos", entry);

    assertEquals(1, result.items().size());
    assertTrue(result.skipped().isEmpty());
    assertEquals("Prato da casa", result.items().getFirst().name());
    assertEquals("ifood-item-123", result.items().getFirst().externalId());
    assertEquals("Pratos", result.items().getFirst().category());
    assertEquals(0, result.items().getFirst().price().compareTo(new BigDecimal("32.5")));
    assertTrue(result.items().getFirst().available());
    assertEquals(
        result.items().getFirst().id(),
        service.parseCatalogItem("tenant-1", "Pratos", entry).items().getFirst().id());
  }

  @Test
  void importsSingleProductFromNestedCatalogItem() throws Exception {
    var entry =
        mapper.readTree(
            """
                {
                  "item": {
                    "id": "ifood-item-456",
                    "status": "UNAVAILABLE",
                    "price": { "value": 18.9 }
                  },
                  "products": [
                    { "name": "Suco", "description": "Suco natural" }
                  ],
                  "optionGroups": [],
                  "options": []
                }
                """);

    var result = service.parseCatalogItem("tenant-1", "Bebidas", entry);

    assertEquals(1, result.items().size());
    assertEquals("Suco", result.items().getFirst().name());
    assertEquals("Suco natural", result.items().getFirst().description());
    assertFalse(result.items().getFirst().available());
  }

  @Test
  void importsIfoodItemWithoutNameUsingItsCategoryAndIdentifier() throws Exception {
    var entry =
        mapper.readTree(
            """
                {
                  "item": {
                    "id": "158b112d-3178-4fed-9535-49cbc9885b6a",
                    "status": "AVAILABLE",
                    "price": { "value": 0.02 }
                  },
                  "products": [{ "id": "719c4e2d-a262-4ef0-a656-c4c4f7245aea" }],
                  "optionGroups": [],
                  "options": []
                }
                """);

    var result = service.parseCatalogItem("tenant-1", "Pizza", entry);

    assertEquals(1, result.items().size());
    assertEquals("Pizza 158b112d", result.items().getFirst().name());
    assertTrue(result.items().getFirst().nameGenerated());
    assertEquals("158b112d-3178-4fed-9535-49cbc9885b6a", result.items().getFirst().ifoodItemId());
    assertEquals(
        "719c4e2d-a262-4ef0-a656-c4c4f7245aea", result.items().getFirst().ifoodProductId());
    assertEquals(0, result.items().getFirst().price().compareTo(new BigDecimal("0.02")));
    assertTrue(result.skipped().isEmpty());
  }

  @Test
  void importedItemIdsUseUuidV4RequiredByIfoodCatalog() throws Exception {
    var entry =
        mapper.readTree(
            """
                {
                  "id": "158b112d-3178-4fed-9535-49cbc9885b6a",
                  "name": "Pizza",
                  "status": "AVAILABLE",
                  "price": { "value": 12.0 }
                }
                """);

    var result = service.parseCatalogItem("tenant-1", "Pizza", entry);

    assertEquals(4, result.items().getFirst().id().version());
    assertEquals(2, result.items().getFirst().id().variant());
  }

  @Test
  void importsProductIdStoredOnItemWhenProductObjectOmitsItsId() throws Exception {
    String productId = "719c4e2d-a262-4ef0-a656-c4c4f7245aea";
    var entry =
        mapper.readTree(
            """
                {
                  "item": {
                    "id": "158b112d-3178-4fed-9535-49cbc9885b6a",
                    "productId": "%s",
                    "status": "AVAILABLE",
                    "price": { "value": 12.0 }
                  },
                  "products": [{ "name": "Pizza" }]
                }
                """
                .formatted(productId));

    var result = service.parseCatalogItem("tenant-1", "Pizza", entry);

    assertEquals(productId, result.items().getFirst().ifoodProductId());
  }

  @Test
  void usesPositiveProductPriceInsteadOfZeroItemStartingPrice() throws Exception {
    var entry =
        mapper.readTree(
            """
                {
                  "item": {
                    "id": "ifood-pizza-zero",
                    "status": "AVAILABLE",
                    "price": { "value": 0.0 }
                  },
                  "products": [{
                    "id": "pizza-product",
                    "price": { "value": 0.02 }
                  }]
                }
                """);

    var result = service.parseCatalogItem("tenant-1", "Pizza", entry);

    assertEquals(1, result.items().size());
    assertEquals(0, result.items().getFirst().price().compareTo(new BigDecimal("0.02")));
  }

  @Test
  void usesPriceFromNestedContextModifierWhenBasePriceIsZero() throws Exception {
    var entry =
        mapper.readTree(
            """
                {
                  "item": {
                    "id": "ifood-pizza-context",
                    "status": "AVAILABLE",
                    "price": { "value": 0.0 },
                    "contextModifiers": [{
                      "catalogContext": "DEFAULT",
                      "price": { "value": 0.02 }
                    }]
                  },
                  "products": [{ "name": "Pizza" }]
                }
                """);

    var result = service.parseCatalogItem("tenant-1", "Pizza", entry);

    assertEquals(1, result.items().size());
    assertEquals(0, result.items().getFirst().price().compareTo(new BigDecimal("0.02")));
  }

  @Test
  void doesNotImportZeroAsARealProductPrice() throws Exception {
    var entry =
        mapper.readTree(
            """
                {
                  "item": {
                    "id": "ifood-pizza-no-effective-price",
                    "status": "AVAILABLE",
                    "price": { "value": 0.0 }
                  },
                  "products": [{ "name": "Pizza" }]
                }
                """);

    var result = service.parseCatalogItem("tenant-1", "Pizza", entry);

    assertTrue(result.items().isEmpty());
    assertTrue(result.skipped().getFirst().get("reason").contains("preço positivo"));
  }

  @Test
  void publishesItemProductRelationshipWithMatchingUuidV4Ids() {
    var product =
        new IfoodIntegrationService.CatalogItem(
            UUID.randomUUID(), "Pizza", "", "Pizzas", new BigDecimal("32.50"), true, null, null);

    var payload =
        service.buildItemPayload(product, UUID.randomUUID().toString(), "DEFAULT", "tenant-1");

    String itemProductId = payload.path("item").path("productId").asText();
    String productId = payload.path("products").get(0).path("id").asText();
    UUID itemId = UUID.fromString(payload.path("item").path("id").asText());

    assertEquals(productId, itemProductId);
    assertEquals(4, UUID.fromString(itemProductId).version());
    assertEquals(2, UUID.fromString(itemProductId).variant());
    assertEquals(4, itemId.version());
    assertTrue(
        payload
                .path("item")
                .path("price")
                .path("value")
                .decimalValue()
                .compareTo(new BigDecimal("32.50"))
            == 0);
  }

  @Test
  void preservesImportedIfoodIdsAndUsesCategoryTypeWhenPublishingEdits() throws Exception {
    String importedItemId = "158b112d-3178-4fed-9535-49cbc9885b6a";
    String importedProductId = "719c4e2d-a262-4ef0-a656-c4c4f7245aea";
    var importedProduct =
        new IfoodIntegrationService.CatalogItem(
            UUID.randomUUID(),
            "Pizza revisada",
            "",
            "Pizza",
            new BigDecimal("25.00"),
            true,
            importedItemId,
            importedProductId);
    var pizzaConfiguration =
        mapper.readTree(
            """
                {
                  "sizes": [{ "id": "size-1", "name": "Grande" }],
                  "crusts": [{ "id": "crust-1", "name": "Tradicional" }],
                  "edges": [{ "id": "edge-1", "name": "Catupiry" }]
                }
                """);

    var payload =
        service.buildItemPayload(
            importedProduct, "category-1", "PIZZA", "tenant-1", pizzaConfiguration);

    assertEquals(importedItemId, payload.path("item").path("id").asText());
    assertEquals(importedProductId, payload.path("item").path("productId").asText());
    assertEquals(importedProductId, payload.path("products").get(0).path("id").asText());
    assertEquals("PIZZA", payload.path("item").path("type").asText());
    assertEquals("size-1", payload.path("item").path("sizes").get(0).path("id").asText());
    assertEquals("crust-1", payload.path("item").path("crusts").get(0).path("id").asText());
    assertEquals("edge-1", payload.path("item").path("edges").get(0).path("id").asText());
  }

  @Test
  void refusesToPublishPizzaWithoutRequiredCategoryOptions() {
    var product =
        new IfoodIntegrationService.CatalogItem(
            UUID.randomUUID(), "Pizza", "", "Pizzas", new BigDecimal("32.50"), true, null, null);

    var error =
        assertThrows(
            IllegalStateException.class,
            () ->
                service.buildItemPayload(
                    product, "category-1", "PIZZA", "tenant-1", mapper.createObjectNode()));

    assertTrue(error.getMessage().contains("tamanho, uma massa e uma borda"));
  }

  @Test
  void rejectsUnknownIfoodCategoryTemplatesInsteadOfSendingMismatchedItemTypes() {
    var product =
        new IfoodIntegrationService.CatalogItem(
            UUID.randomUUID(),
            "Produto",
            "",
            "Categoria",
            new BigDecimal("10.00"),
            true,
            null,
            null);

    var error =
        assertThrows(
            IllegalStateException.class,
            () -> service.buildItemPayload(product, "category-1", "COMBO", "tenant-1"));

    assertTrue(error.getMessage().contains("não é suportado"));
  }

  @Test
  void readsAlternateProductNameAndDescriptionFieldsWhenPresent() throws Exception {
    var entry =
        mapper.readTree(
            """
                {
                  "item": {
                    "id": "ifood-item-alias",
                    "status": "AVAILABLE",
                    "price": { "value": 12.5 }
                  },
                  "products": [{
                    "productName": "Pizza da casa",
                    "description": "Molho e queijo"
                  }]
                }
                """);

    var result = service.parseCatalogItem("tenant-1", "Pizzas", entry);

    assertEquals("Pizza da casa", result.items().getFirst().name());
    assertEquals("Molho e queijo", result.items().getFirst().description());
    assertFalse(result.items().getFirst().nameGenerated());
  }

  @Test
  void expandsSizeOptionGroupIntoDistinctProductsAndPrices() throws Exception {
    var entry =
        mapper.readTree(
            """
                {
                  "id": "ifood-pizza",
                  "name": "Pizza",
                  "status": "AVAILABLE",
                  "price": { "value": 30.0 },
                  "products": [{ "name": "Pizza", "description": "Massa artesanal" }],
                  "optionGroups": [{
                    "name": "Tamanho",
                    "min": 1,
                    "max": 1,
                    "options": [
                      { "id": "small", "name": "Pequena", "price": { "value": 30.0 } },
                      { "id": "large", "name": "Grande", "price": { "value": 45.0 } }
                    ]
                  }]
                }
                """);

    var result = service.parseCatalogItem("tenant-1", "Pizzas", entry);

    assertEquals(2, result.items().size());
    assertTrue(result.skipped().isEmpty());
    assertEquals("Pizza — Tamanho: Pequena", result.items().get(0).name());
    assertEquals(0, result.items().get(0).price().compareTo(new BigDecimal("30.0")));
    assertEquals("Pizza — Tamanho: Grande", result.items().get(1).name());
    assertEquals(0, result.items().get(1).price().compareTo(new BigDecimal("45.0")));
    assertNotEquals(result.items().get(0).id(), result.items().get(1).id());
  }

  @Test
  void mapsNamedProductsFromVariationItemIndependently() throws Exception {
    var entry =
        mapper.readTree(
            """
                {
                  "item": {
                    "id": "ifood-drink",
                    "status": "AVAILABLE",
                    "price": { "value": 10.0 }
                  },
                  "products": [
                    { "id": "300ml", "name": "Suco 300 ml", "price": { "value": 10.0 } },
                    { "id": "500ml", "name": "Suco 500 ml", "price": { "value": 15.0 } }
                  ]
                }
                """);

    var result = service.parseCatalogItem("tenant-1", "Bebidas", entry);

    assertEquals(2, result.items().size());
    assertEquals("Suco 300 ml", result.items().get(0).name());
    assertEquals("Suco 500 ml", result.items().get(1).name());
    assertNotEquals(result.items().get(0).id(), result.items().get(1).id());
  }

  @Test
  void explainsOptionGroupsThatCannotBeMappedRatherThanSilentlySkipping() throws Exception {
    var entry =
        mapper.readTree(
            """
                {
                  "id": "ifood-item-789",
                  "name": "Pizza",
                  "status": "AVAILABLE",
                  "price": { "value": 42.0 },
                  "optionGroups": [{ "name": "Tamanho" }]
                }
                """);

    var result = service.parseCatalogItem("tenant-1", "Pizzas", entry);

    assertTrue(result.items().isEmpty());
    assertEquals(1, result.skipped().size());
    assertTrue(result.skipped().getFirst().get("reason").contains("não contém escolhas"));
    assertTrue(result.skipped().getFirst().containsKey("action"));
  }

  @Test
  void explainsOptionsWithoutTheirOwnPrice() throws Exception {
    var entry =
        mapper.readTree(
            """
                {
                  "id": "ifood-item-790",
                  "name": "Pizza",
                  "status": "AVAILABLE",
                  "price": { "value": 42.0 },
                  "optionGroups": [{
                    "name": "Tamanho",
                    "min": 1,
                    "max": 1,
                    "options": [{ "id": "small", "name": "Pequena" }]
                  }]
                }
                """);

    var result = service.parseCatalogItem("tenant-1", "Pizzas", entry);

    assertTrue(result.items().isEmpty());
    assertTrue(result.skipped().getFirst().get("reason").contains("preço próprio"));
  }

  @Test
  void doesNotMistakeOptionalAddOnsForProductVariations() throws Exception {
    var entry =
        mapper.readTree(
            """
                {
                  "id": "ifood-item-791",
                  "name": "Hambúrguer",
                  "status": "AVAILABLE",
                  "price": { "value": 25.0 },
                  "optionGroups": [{
                    "name": "Adicionais",
                    "min": 0,
                    "max": 3,
                    "options": [{ "id": "cheese", "name": "Queijo extra", "price": { "value": 3.0 } }]
                  }]
                }
                """);

    var result = service.parseCatalogItem("tenant-1", "Lanches", entry);

    assertTrue(result.items().isEmpty());
    assertTrue(result.skipped().getFirst().get("reason").contains("uma escolha obrigatória"));
    assertTrue(result.skipped().getFirst().get("action").contains("min=1 e max=1"));
  }
}
