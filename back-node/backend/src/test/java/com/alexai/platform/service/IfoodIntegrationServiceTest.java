package com.alexai.platform.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

class IfoodIntegrationServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private IfoodIntegrationService service;

    @BeforeEach
    void setUp() {
        service = new IfoodIntegrationService(
                mock(JdbcTemplate.class), mapper, mock(TenantProvisioningService.class));
    }

    @Test
    void importsFlatCatalogItemReturnedByIfoodCategoryItemsEndpoint() throws Exception {
        var entry = mapper.readTree("""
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

        assertTrue(result.isPresent());
        assertEquals("Prato da casa", result.orElseThrow().name());
        assertEquals("ifood-item-123", result.orElseThrow().externalId());
        assertEquals("Pratos", result.orElseThrow().category());
        assertEquals(0, result.orElseThrow().price().compareTo(new BigDecimal("32.5")));
        assertTrue(result.orElseThrow().available());
        assertEquals(result.orElseThrow().id(),
                service.parseCatalogItem("tenant-1", "Pratos", entry).orElseThrow().id());
    }

    @Test
    void importsSingleProductFromNestedCatalogItem() throws Exception {
        var entry = mapper.readTree("""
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

        assertTrue(result.isPresent());
        assertEquals("Suco", result.orElseThrow().name());
        assertEquals("Suco natural", result.orElseThrow().description());
        assertFalse(result.orElseThrow().available());
    }

    @Test
    void skipsCatalogItemsWithOptionGroupsThatLocalProductDoesNotRepresent() throws Exception {
        var entry = mapper.readTree("""
                {
                  "id": "ifood-item-789",
                  "name": "Pizza",
                  "status": "AVAILABLE",
                  "price": { "value": 42.0 },
                  "optionGroups": [{ "name": "Tamanho" }]
                }
                """);

        assertTrue(service.parseCatalogItem("tenant-1", "Pizzas", entry).isEmpty());
    }
}
