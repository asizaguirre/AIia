package com.alexai.platform.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

@Service
public class DeliveryCarrierOptimizerService {

    private final JdbcTemplate jdbc;

    public record OwnDeliverySettings(
            boolean active,
            BigDecimal maxDistanceKm,
            BigDecimal baseFee,
            BigDecimal feePerKm,
            BigDecimal freeDeliveryMinTotal,
            int minDeliveryTimeMin,
            int maxDeliveryTimeMin) {}

    public DeliveryCarrierOptimizerService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public OwnDeliverySettings getOwnDeliverySettings(String tenantId) {
        List<OwnDeliverySettings> settings = jdbc.query("""
                SELECT active, max_distance_km, base_fee, fee_per_km,
                       free_delivery_min_total, min_delivery_time_min, max_delivery_time_min
                FROM tenant_own_delivery_settings
                WHERE tenant_id = ?
                """, (rs, row) -> new OwnDeliverySettings(
                rs.getBoolean("active"),
                rs.getBigDecimal("max_distance_km"),
                rs.getBigDecimal("base_fee"),
                rs.getBigDecimal("fee_per_km"),
                rs.getBigDecimal("free_delivery_min_total"),
                rs.getInt("min_delivery_time_min"),
                rs.getInt("max_delivery_time_min")), tenantId);
        return settings.isEmpty()
                ? new OwnDeliverySettings(false, new BigDecimal("5.00"), BigDecimal.ZERO,
                        BigDecimal.ZERO, null, 30, 60)
                : settings.getFirst();
    }

    public OwnDeliverySettings saveOwnDeliverySettings(String tenantId, OwnDeliverySettings settings) {
        validateOwnDeliverySettings(settings);
        jdbc.update("""
                INSERT INTO tenant_own_delivery_settings
                  (tenant_id, active, max_distance_km, base_fee, fee_per_km,
                   free_delivery_min_total, min_delivery_time_min, max_delivery_time_min, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT (tenant_id) DO UPDATE SET
                  active = EXCLUDED.active,
                  max_distance_km = EXCLUDED.max_distance_km,
                  base_fee = EXCLUDED.base_fee,
                  fee_per_km = EXCLUDED.fee_per_km,
                  free_delivery_min_total = EXCLUDED.free_delivery_min_total,
                  min_delivery_time_min = EXCLUDED.min_delivery_time_min,
                  max_delivery_time_min = EXCLUDED.max_delivery_time_min,
                  updated_at = CURRENT_TIMESTAMP
                """, tenantId, settings.active(), settings.maxDistanceKm(), settings.baseFee(),
                settings.feePerKm(), settings.freeDeliveryMinTotal(), settings.minDeliveryTimeMin(),
                settings.maxDeliveryTimeMin());
        return settings;
    }

    private void validateOwnDeliverySettings(OwnDeliverySettings settings) {
        if (settings == null
                || settings.maxDistanceKm() == null
                || settings.baseFee() == null
                || settings.feePerKm() == null
                || settings.maxDistanceKm().compareTo(new BigDecimal("0.10")) < 0
                || settings.maxDistanceKm().compareTo(new BigDecimal("200")) > 0
                || settings.maxDistanceKm().scale() > 2
                || settings.baseFee().signum() < 0
                || settings.feePerKm().signum() < 0
                || settings.baseFee().scale() > 2
                || settings.feePerKm().scale() > 2
                || settings.baseFee().compareTo(new BigDecimal("999999.99")) > 0
                || settings.feePerKm().compareTo(new BigDecimal("999999.99")) > 0
                || (settings.freeDeliveryMinTotal() != null
                    && (settings.freeDeliveryMinTotal().signum() < 0
                        || settings.freeDeliveryMinTotal().scale() > 2
                        || settings.freeDeliveryMinTotal().compareTo(new BigDecimal("99999999.99")) > 0))
                || settings.minDeliveryTimeMin() < 1
                || settings.maxDeliveryTimeMin() < settings.minDeliveryTimeMin()
                || settings.maxDeliveryTimeMin() > 720) {
            throw new IllegalArgumentException("Revise os valores de alcance, tarifa, frete grátis e prazo da entrega própria.");
        }
    }

    public static record CarrierQuote(
            String carrierKey,
            String carrierName,
            BigDecimal deliveryFee,
            int estimatedMinutes,
            String hireUrl,
            boolean isRecommendedCheapest
    ) {}

    public Map<String, Object> calculateBestDelivery(String tenantId, double distanceKm, BigDecimal orderItemsTotal) {
        if (!Double.isFinite(distanceKm) || distanceKm < 0 || distanceKm > 200
                || orderItemsTotal == null || orderItemsTotal.signum() < 0) {
            throw new IllegalArgumentException("Distância ou subtotal inválido para cotação de entrega.");
        }

        OwnDeliverySettings settings = getOwnDeliverySettings(tenantId);
        boolean available = settings.active()
                && BigDecimal.valueOf(distanceKm).compareTo(settings.maxDistanceKm()) <= 0;
        BigDecimal fee = BigDecimal.ZERO.setScale(2);
        List<CarrierQuote> quotes = List.of();
        if (available) {
            boolean free = settings.freeDeliveryMinTotal() != null
                    && orderItemsTotal.compareTo(settings.freeDeliveryMinTotal()) >= 0;
            fee = free
                    ? BigDecimal.ZERO.setScale(2)
                    : settings.baseFee().add(settings.feePerKm().multiply(BigDecimal.valueOf(distanceKm)))
                            .setScale(2, RoundingMode.HALF_UP);
            quotes = List.of(new CarrierQuote(
                    "PROPRIA",
                    "Entrega própria da loja",
                    fee,
                    (settings.minDeliveryTimeMin() + settings.maxDeliveryTimeMin()) / 2,
                    "",
                    true));
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("distance_km", distanceKm);
        result.put("items_total", orderItemsTotal);
        result.put("delivery_available", available);
        result.put("lowest_delivery_fee", fee);
        result.put("total_with_delivery", orderItemsTotal.add(fee));
        result.put("recommended_carrier", available ? "Entrega própria da loja" : "Entrega indisponível");
        result.put("recommended_carrier_key", available ? "PROPRIA" : "");
        result.put("all_options", quotes);
        return result;
    }
}
