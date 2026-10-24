package com.alexai.platform.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

@Service
public class DeliveryCarrierOptimizerService {

    private final JdbcTemplate jdbc;

    public DeliveryCarrierOptimizerService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public static record CarrierQuote(
            String carrierKey,
            String carrierName,
            BigDecimal deliveryFee,
            int estimatedMinutes,
            String hireUrl,
            boolean isRecommendedCheapest
    ) {}

    /**
     * Inicializa operadores padrões para o tenant caso ainda não existam
     */
    public void ensureDefaultCarriers(String tenantId) {
        List<Map<String, Object>> defaultCarriers = List.of(
                Map.of("key", "PROPRIA", "name", "Entrega Própria (Motoboy da Loja)", "base", 4.00, "km", 1.20, "min", 25, "max", 40, "url", "https://alexai.com.br/logistica-propria"),
                Map.of("key", "UBER_DIRECT", "name", "Uber Direct Flash Moto", "base", 6.50, "km", 1.40, "min", 15, "max", 30, "url", "https://www.uber.com/br/pt-br/business/direct/"),
                Map.of("key", "99_ENTREGA", "name", "99Entrega Moto / Flash", "base", 5.90, "km", 1.30, "min", 20, "max", 35, "url", "https://99app.com/entrega/"),
                Map.of("key", "LALAMOVE", "name", "Lalamove Entregadores Parceiros", "base", 6.00, "km", 1.10, "min", 25, "max", 45, "url", "https://www.lalamove.com/pt-br/"),
                Map.of("key", "LOGGI", "name", "Loggi Coleta Rápida", "base", 7.00, "km", 1.50, "min", 20, "max", 35, "url", "https://www.loggi.com/"),
                Map.of("key", "IFOOD_ENTREGA", "name", "iFood Entrega Parceira", "base", 8.00, "km", 1.80, "min", 30, "max", 50, "url", "https://parceiros.ifood.com.br/")
        );

        for (Map<String, Object> c : defaultCarriers) {
            jdbc.update("""
                    INSERT INTO tenant_delivery_carriers
                      (tenant_id, carrier_key, carrier_name, base_fee, fee_per_km, min_delivery_time_min, max_delivery_time_min, hire_url, is_active)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE)
                    ON CONFLICT (tenant_id, carrier_key) DO NOTHING
                    """,
                    tenantId, c.get("key"), c.get("name"), c.get("base"), c.get("km"),
                    c.get("min"), c.get("max"), c.get("url"));
        }
    }

    /**
     * Calcula as opções de entrega para a região e seleciona a mais barata
     */
    public Map<String, Object> calculateBestDelivery(String tenantId, double distanceKm, BigDecimal orderItemsTotal) {
        ensureDefaultCarriers(tenantId);

        List<Map<String, Object>> rows = jdbc.query("""
                SELECT carrier_key, carrier_name, base_fee, fee_per_km, min_delivery_time_min, max_delivery_time_min, hire_url
                FROM tenant_delivery_carriers
                WHERE tenant_id = ? AND is_active = TRUE
                """, (rs, i) -> Map.of(
                "key", rs.getString("carrier_key"),
                "name", rs.getString("carrier_name"),
                "base", rs.getBigDecimal("base_fee"),
                "km", rs.getBigDecimal("fee_per_km"),
                "min", rs.getInt("min_delivery_time_min"),
                "max", rs.getInt("max_delivery_time_min"),
                "url", rs.getString("hire_url") != null ? rs.getString("hire_url") : ""
        ), tenantId);

        List<CarrierQuote> quotes = new ArrayList<>();
        CarrierQuote cheapest = null;
        BigDecimal lowestFee = null;

        for (Map<String, Object> row : rows) {
            BigDecimal base = (BigDecimal) row.get("base");
            BigDecimal perKm = (BigDecimal) row.get("km");
            BigDecimal kmCost = perKm.multiply(BigDecimal.valueOf(distanceKm));
            BigDecimal totalFee = base.add(kmCost).setScale(2, RoundingMode.HALF_UP);
            int estMinutes = ((int) row.get("min") + (int) row.get("max")) / 2;

            CarrierQuote quote = new CarrierQuote(
                    (String) row.get("key"),
                    (String) row.get("name"),
                    totalFee,
                    estMinutes,
                    (String) row.get("url"),
                    false
            );
            quotes.add(quote);

            if (lowestFee == null || totalFee.compareTo(lowestFee) < 0) {
                lowestFee = totalFee;
                cheapest = quote;
            }
        }

        // Marca a opção mais em conta
        final String cheapestKey = cheapest != null ? cheapest.carrierKey() : "";
        List<CarrierQuote> finalizedQuotes = quotes.stream()
                .map(q -> new CarrierQuote(
                        q.carrierKey(),
                        q.carrierName(),
                        q.deliveryFee(),
                        q.estimatedMinutes(),
                        q.hireUrl(),
                        q.carrierKey().equals(cheapestKey)
                ))
                .sorted(Comparator.comparing(CarrierQuote::deliveryFee))
                .toList();

        BigDecimal selectedFee = lowestFee != null ? lowestFee : BigDecimal.ZERO;
        BigDecimal finalTotalWithDelivery = orderItemsTotal.add(selectedFee);

        return Map.of(
                "distance_km", distanceKm,
                "items_total", orderItemsTotal,
                "lowest_delivery_fee", selectedFee,
                "total_with_delivery", finalTotalWithDelivery,
                "recommended_carrier", cheapest != null ? cheapest.carrierName() : "Entrega Padrão",
                "recommended_carrier_key", cheapestKey,
                "all_options", finalizedQuotes
        );
    }
}
