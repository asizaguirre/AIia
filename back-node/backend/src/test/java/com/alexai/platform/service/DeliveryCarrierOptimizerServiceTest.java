package com.alexai.platform.service;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class DeliveryCarrierOptimizerServiceTest {

    @Test
    void rejectsInvalidOwnDeliverySettingsBeforePersisting() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        DeliveryCarrierOptimizerService service = new DeliveryCarrierOptimizerService(jdbc);
        var invalid = new DeliveryCarrierOptimizerService.OwnDeliverySettings(
                true,
                BigDecimal.ZERO,
                new BigDecimal("5.00"),
                new BigDecimal("1.00"),
                null,
                30,
                60);

        assertThrows(IllegalArgumentException.class,
                () -> service.saveOwnDeliverySettings("tenant-1", invalid));
        verifyNoInteractions(jdbc);
    }

    @Test
    void persistsAndReturnsValidOwnDeliverySettings() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        DeliveryCarrierOptimizerService service = new DeliveryCarrierOptimizerService(jdbc);
        var settings = new DeliveryCarrierOptimizerService.OwnDeliverySettings(
                true,
                new BigDecimal("12.50"),
                new BigDecimal("4.00"),
                new BigDecimal("1.25"),
                new BigDecimal("80.00"),
                25,
                45);

        assertEquals(settings, service.saveOwnDeliverySettings("tenant-1", settings));
        verify(jdbc).update(
                anyString(),
                eq("tenant-1"),
                eq(true),
                eq(new BigDecimal("12.50")),
                eq(new BigDecimal("4.00")),
                eq(new BigDecimal("1.25")),
                eq(new BigDecimal("80.00")),
                eq(25),
                eq(45));
    }

    @Test
    void quotesOnlyConfiguredOwnDeliveryAndAppliesThePerKilometerRate() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        DeliveryCarrierOptimizerService service = new DeliveryCarrierOptimizerService(jdbc);
        var settings = new DeliveryCarrierOptimizerService.OwnDeliverySettings(
                true,
                new BigDecimal("12.50"),
                new BigDecimal("4.00"),
                new BigDecimal("1.25"),
                new BigDecimal("80.00"),
                25,
                45);
        when(jdbc.query(anyString(), anyRowMapper(), eq("tenant-1"))).thenReturn(List.of(settings));

        Map<String, Object> quote = service.calculateBestDelivery("tenant-1", 3.5, new BigDecimal("50.00"));

        assertEquals(true, quote.get("delivery_available"));
        assertEquals(new BigDecimal("8.38"), quote.get("lowest_delivery_fee"));
        assertEquals(1, ((List<?>) quote.get("all_options")).size());
    }

    @Test
    void doesNotReturnAQuoteWhenOwnDeliveryIsInactiveOrOutsideCoverage() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        DeliveryCarrierOptimizerService service = new DeliveryCarrierOptimizerService(jdbc);
        var settings = new DeliveryCarrierOptimizerService.OwnDeliverySettings(
                true,
                new BigDecimal("2.00"),
                new BigDecimal("4.00"),
                new BigDecimal("1.25"),
                null,
                25,
                45);
        when(jdbc.query(anyString(), anyRowMapper(), eq("tenant-1"))).thenReturn(List.of(settings));

        Map<String, Object> quote = service.calculateBestDelivery("tenant-1", 3.5, BigDecimal.ZERO);

        assertEquals(false, quote.get("delivery_available"));
        assertEquals(BigDecimal.ZERO.setScale(2), quote.get("lowest_delivery_fee"));
        assertEquals(List.of(), quote.get("all_options"));
    }

    private RowMapper<DeliveryCarrierOptimizerService.OwnDeliverySettings> anyRowMapper() {
        return org.mockito.ArgumentMatchers.any();
    }
}
