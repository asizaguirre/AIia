/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import java.util.*;
import java.util.Locale;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Serviço para gerenciar configuração de logística por filial e plataforma.
 * Cada filial pode escolher independentemente entre:
 * - "propria": Entrega própria da loja (usando pool de entregadores ou frota própria)
 * - "plataforma": Logística do parceiro (iFood, Uber Eats, 99Food, Rappi, Keeta)
 */
@Service
public class BranchLogisticsService {

    private final JdbcTemplate jdbc;
    private final TenantProvisioningService tenants;

    public BranchLogisticsService(JdbcTemplate jdbc, TenantProvisioningService tenants) {
        this.jdbc = jdbc;
        this.tenants = tenants;
    }

    /**
     * Obtém o modo de logística efetivo para uma filial e plataforma.
     * Cadeia de fallback:
     * 1. Configuração explícita da filial na plataforma (tenant_delivery_branch_merchants.logistics_mode)
     * 2. Configuração padrão do tenant na plataforma (tenant_delivery_integrations.logistics_mode)
     * 3. Default: "propria"
     */
    public String getEffectiveLogisticsMode(String tenantId, UUID branchId, String platform) {
        String normalizedPlatform = platform.trim().toUpperCase(Locale.ROOT);

        // 1. Verificar configuração explícita da filial
        String branchLogisticsMode = jdbc.queryForObject(
                """
                SELECT logistics_mode FROM tenant_delivery_branch_merchants
                WHERE tenant_id = ? AND branch_id = ? AND platform = ? AND is_active = TRUE
                """,
                String.class,
                tenantId, branchId, normalizedPlatform);

        if (branchLogisticsMode != null && !branchLogisticsMode.isBlank()) {
            return branchLogisticsMode.toLowerCase(Locale.ROOT);
        }

        // 2. Fallback para configuração do tenant na plataforma
        String tenantLogisticsMode = jdbc.queryForObject(
                """
                SELECT logistics_mode FROM tenant_delivery_integrations
                WHERE tenant_id = ? AND platform = ?
                """,
                String.class,
                tenantId, normalizedPlatform);

        if (tenantLogisticsMode != null && !tenantLogisticsMode.isBlank()) {
            return tenantLogisticsMode.toLowerCase(Locale.ROOT);
        }

        // 3. Default
        return "propria";
    }

    /**
     * Verifica se a filial usa logística do parceiro para a plataforma.
     */
    public boolean usesPartnerLogistics(String tenantId, UUID branchId, String platform) {
        return "plataforma".equals(getEffectiveLogisticsMode(tenantId, branchId, platform));
    }

    /**
     * Configura o modo de logística para uma filial em uma plataforma.
     * Valida que o merchant_id existe quando logistics_mode = "plataforma".
     */
    @Transactional
    public BranchLogisticsConfig configureLogisticsMode(
            String tenantId,
            UUID branchId,
            String platform,
            String logisticsMode) {

        String normalizedPlatform = platform.trim().toUpperCase(Locale.ROOT);
        String normalizedMode = logisticsMode.trim().toLowerCase(Locale.ROOT);

        if (!Set.of("propria", "plataforma").contains(normalizedMode)) {
            throw new IllegalArgumentException("logistics_mode deve ser 'propria' ou 'plataforma'");
        }

        // Verificar se a filial existe e pertence ao tenant
        Boolean branchExists = jdbc.queryForObject(
                """
                SELECT EXISTS (
                    SELECT 1 FROM tenant_delivery_branches
                    WHERE tenant_id = ? AND branch_id = ? AND is_active = TRUE
                )
                """,
                Boolean.class,
                tenantId, branchId);

        if (!Boolean.TRUE.equals(branchExists)) {
            throw new IllegalArgumentException("Filial não encontrada ou inativa para este tenant");
        }

        // Se configurando para "plataforma", validar que existe merchant_id configurado
        if ("plataforma".equals(normalizedMode)) {
            String merchantId = jdbc.queryForObject(
                    """
                    SELECT merchant_id FROM tenant_delivery_branch_merchants
                    WHERE tenant_id = ? AND branch_id = ? AND platform = ? AND is_active = TRUE
                    """,
                    String.class,
                    tenantId, branchId, normalizedPlatform);

            if (merchantId == null || merchantId.isBlank()) {
                throw new IllegalArgumentException(
                        "Não é possível configurar 'plataforma': merchant_id não configurado para esta filial na plataforma " + normalizedPlatform);
            }

            // Validar se a integração da plataforma está ativa no tenant
            String integrationStatus = jdbc.queryForObject(
                    """
                    SELECT status FROM tenant_delivery_integrations
                    WHERE tenant_id = ? AND platform = ?
                    """,
                    String.class,
                    tenantId, normalizedPlatform);

            if (integrationStatus == null || !Set.of("AUTHORIZED", "ACTIVE", "CONFIGURED").contains(integrationStatus)) {
                throw new IllegalArgumentException(
                        "Integração da plataforma " + normalizedPlatform + " não está ativa. Status: " + integrationStatus);
            }
        }

        // Atualizar ou inserir configuração
        int updated = jdbc.update(
                """
                UPDATE tenant_delivery_branch_merchants
                SET logistics_mode = ?, updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND branch_id = ? AND platform = ?
                """,
                normalizedMode, tenantId, branchId, normalizedPlatform);

        if (updated == 0) {
            // Inserir novo registro se não existir (pode acontecer se a filial nunca foi vinculada à plataforma)
            jdbc.update(
                    """
                    INSERT INTO tenant_delivery_branch_merchants
                      (tenant_id, branch_id, platform, merchant_id, logistics_mode)
                    VALUES (?, ?, ?, '', ?)
                    ON CONFLICT (tenant_id, branch_id, platform) DO UPDATE SET
                      logistics_mode = EXCLUDED.logistics_mode,
                      updated_at = CURRENT_TIMESTAMP
                    """,
                    tenantId, branchId, normalizedPlatform, normalizedMode);
        }

        // Sincronizar com n8n agent routing se necessário
        syncN8nAgentRouting(tenantId, branchId, normalizedPlatform, normalizedMode);

        return getLogisticsConfig(tenantId, branchId, normalizedPlatform);
    }

    /**
     * Remove a configuração explícita da filial, voltando ao fallback do tenant.
     */
    @Transactional
    public void resetToTenantDefault(String tenantId, UUID branchId, String platform) {
        String normalizedPlatform = platform.trim().toUpperCase(Locale.ROOT);

        jdbc.update(
                """
                UPDATE tenant_delivery_branch_merchants
                SET logistics_mode = NULL, updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND branch_id = ? AND platform = ?
                """,
                tenantId, branchId, normalizedPlatform);

        syncN8nAgentRouting(tenantId, branchId, normalizedPlatform, null);
    }

    /**
     * Obtém a configuração completa de logística para uma filial.
     */
    public BranchLogisticsConfig getLogisticsConfig(String tenantId, UUID branchId, String platform) {
        String normalizedPlatform = platform.trim().toUpperCase(Locale.ROOT);

        Map<String, Object> row = jdbc.queryForObject(
                """
                SELECT bm.logistics_mode, bm.merchant_id, bm.merchant_name,
                       bm.delivery_radius_km, bm.min_order_value, bm.estimated_prep_time_min,
                       b.name AS branch_name, b.slug AS branch_slug
                FROM tenant_delivery_branch_merchants bm
                JOIN tenant_delivery_branches b ON b.branch_id = bm.branch_id
                WHERE bm.tenant_id = ? AND bm.branch_id = ? AND bm.platform = ?
                """,
                (rs, rowNum) -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("logistics_mode", rs.getString("logistics_mode"));
                    map.put("merchant_id", rs.getString("merchant_id"));
                    map.put("merchant_name", rs.getString("merchant_name"));
                    map.put("delivery_radius_km", rs.getBigDecimal("delivery_radius_km"));
                    map.put("min_order_value", rs.getBigDecimal("min_order_value"));
                    map.put("estimated_prep_time_min", rs.getInt("estimated_prep_time_min"));
                    map.put("branch_name", rs.getString("branch_name"));
                    map.put("branch_slug", rs.getString("branch_slug"));
                    return map;
                },
                tenantId, branchId, normalizedPlatform);

        String explicitMode = (String) row.getOrDefault("logistics_mode", "");
        String effectiveMode = getEffectiveLogisticsMode(tenantId, branchId, normalizedPlatform);
        String tenantDefaultMode = jdbc.queryForObject(
                "SELECT logistics_mode FROM tenant_delivery_integrations WHERE tenant_id = ? AND platform = ?",
                String.class, tenantId, normalizedPlatform);

        return new BranchLogisticsConfig(
                branchId,
                (String) row.get("branch_name"),
                (String) row.get("branch_slug"),
                normalizedPlatform,
                explicitMode.isBlank() ? null : explicitMode,
                effectiveMode,
                tenantDefaultMode == null || tenantDefaultMode.isBlank() ? "propria" : tenantDefaultMode.toLowerCase(Locale.ROOT),
                (String) row.get("merchant_id"),
                (String) row.get("merchant_name"),
                (java.math.BigDecimal) row.get("delivery_radius_km"),
                (java.math.BigDecimal) row.get("min_order_value"),
                (Integer) row.get("estimated_prep_time_min")
        );
    }

    /**
     * Lista configurações de logística de todas as filiais para uma plataforma.
     */
    public List<BranchLogisticsConfig> listBranchLogisticsConfigs(String tenantId, String platform) {
        String normalizedPlatform = platform.trim().toUpperCase(Locale.ROOT);

        List<Map<String, Object>> rows = jdbc.query(
                """
                SELECT bm.branch_id, b.name AS branch_name, b.slug AS branch_slug,
                       bm.logistics_mode, bm.merchant_id, bm.merchant_name,
                       bm.delivery_radius_km, bm.min_order_value, bm.estimated_prep_time_min
                FROM tenant_delivery_branch_merchants bm
                JOIN tenant_delivery_branches b ON b.branch_id = bm.branch_id
                WHERE bm.tenant_id = ? AND bm.platform = ? AND b.is_active = TRUE
                ORDER BY b.name
                """,
                (rs, rowNum) -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("branch_id", rs.getObject("branch_id", UUID.class));
                    map.put("branch_name", rs.getString("branch_name"));
                    map.put("branch_slug", rs.getString("branch_slug"));
                    map.put("logistics_mode", rs.getString("logistics_mode"));
                    map.put("merchant_id", rs.getString("merchant_id"));
                    map.put("merchant_name", rs.getString("merchant_name"));
                    map.put("delivery_radius_km", rs.getBigDecimal("delivery_radius_km"));
                    map.put("min_order_value", rs.getBigDecimal("min_order_value"));
                    map.put("estimated_prep_time_min", rs.getInt("estimated_prep_time_min"));
                    return map;
                },
                tenantId, normalizedPlatform);

        String tenantDefaultMode = jdbc.queryForObject(
                "SELECT logistics_mode FROM tenant_delivery_integrations WHERE tenant_id = ? AND platform = ?",
                String.class, tenantId, normalizedPlatform);
        String defaultMode = tenantDefaultMode == null || tenantDefaultMode.isBlank() ? "propria" : tenantDefaultMode.toLowerCase(Locale.ROOT);

        return rows.stream().map(row -> {
            String explicitMode = (String) row.getOrDefault("logistics_mode", "");
            String effectiveMode = explicitMode.isBlank() ? defaultMode : explicitMode.toLowerCase(Locale.ROOT);
            return new BranchLogisticsConfig(
                    (UUID) row.get("branch_id"),
                    (String) row.get("branch_name"),
                    (String) row.get("branch_slug"),
                    normalizedPlatform,
                    explicitMode.isBlank() ? null : explicitMode,
                    effectiveMode,
                    defaultMode,
                    (String) row.get("merchant_id"),
                    (String) row.get("merchant_name"),
                    (java.math.BigDecimal) row.get("delivery_radius_km"),
                    (java.math.BigDecimal) row.get("min_order_value"),
                    (Integer) row.get("estimated_prep_time_min")
            );
        }).toList();
    }

    /**
     * Sincroniza configuração de roteamento com n8n agent.
     * Quando logistics_mode = "plataforma", garante que o webhook chegue ao branch correto.
     */
    private void syncN8nAgentRouting(String tenantId, UUID branchId, String platform, String logisticsMode) {
        // Buscar n8n_order_agent_id da integração da plataforma no tenant
        String n8nAgentId = jdbc.queryForObject(
                """
                SELECT n8n_order_agent_id FROM tenant_delivery_integrations
                WHERE tenant_id = ? AND platform = ?
                """,
                String.class, tenantId, platform);

        if (n8nAgentId != null && !n8nAgentId.isBlank()) {
            // Atualizar n8n_order_agent_id no branch_merchant para roteamento de webhook
            jdbc.update(
                    """
                    UPDATE tenant_delivery_branch_merchants
                    SET n8n_order_agent_id = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND branch_id = ? AND platform = ?
                    """,
                    n8nAgentId, tenantId, branchId, platform);
        }
    }

    public record BranchLogisticsConfig(
            UUID branchId,
            String branchName,
            String branchSlug,
            String platform,
            String explicitLogisticsMode,  // null se não configurado explicitamente
            String effectiveLogisticsMode, // modo efetivo (considerando fallback)
            String tenantDefaultLogisticsMode,
            String merchantId,
            String merchantName,
            java.math.BigDecimal deliveryRadiusKm,
            java.math.BigDecimal minOrderValue,
            Integer estimatedPrepTimeMin
    ) {}
}