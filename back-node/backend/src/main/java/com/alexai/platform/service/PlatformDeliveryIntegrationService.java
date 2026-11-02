/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PlatformDeliveryIntegrationService {

  private static final Set<String> PLATFORMS =
      Set.of("IFOOD", "UBER_EATS", "99FOOD", "RAPPI", "KEETA");

  private final JdbcTemplate jdbc;
  private final TenantProvisioningService tenants;

  public PlatformDeliveryIntegrationService(JdbcTemplate jdbc, TenantProvisioningService tenants) {
    this.jdbc = jdbc;
    this.tenants = tenants;
  }

  @Transactional
  public PlatformIntegration configurePlatformIntegration(
      String tenantId,
      String platform,
      Map<String, Object> credentials,
      String masterAccountName,
      String accountType,
      String logisticsMode) {
    String normalizedPlatform = normalizePlatform(platform);
    if (credentials == null || credentials.isEmpty()) {
      throw new IllegalArgumentException("As credenciais da integração são obrigatórias.");
    }
    String normalizedAccountType =
        normalizeChoice(
            accountType, Set.of("CENTRALIZED", "DISTRIBUTED"), "Tipo de conta inválido.");
    String normalizedLogisticsMode =
        normalizeChoice(
            logisticsMode, Set.of("PLATFORM", "OWN", "HYBRID"), "Modo logístico inválido.");
    String accountName = masterAccountName == null ? "" : masterAccountName.trim();
    String encryptedCredentials =
        tenants.encryptTenantData("platform-delivery:" + normalizedPlatform, credentials);

    jdbc.update(
        """
                INSERT INTO tenant_platform_delivery_integrations
                  (tenant_id, platform, encrypted_credentials, status, master_account_name,
                   account_type, logistics_mode)
                VALUES (?, ?, ?, 'CONFIGURED', ?, ?, ?)
                ON CONFLICT (tenant_id, platform) DO UPDATE SET
                  encrypted_credentials = EXCLUDED.encrypted_credentials,
                  status = 'CONFIGURED',
                  master_account_name = EXCLUDED.master_account_name,
                  account_type = EXCLUDED.account_type,
                  logistics_mode = EXCLUDED.logistics_mode,
                  updated_at = CURRENT_TIMESTAMP
                """,
        tenantId,
        normalizedPlatform,
        encryptedCredentials,
        accountName,
        normalizedAccountType,
        normalizedLogisticsMode);

    return findByTenantAndPlatform(tenantId, normalizedPlatform)
        .orElseThrow(() -> new IllegalStateException("A integração salva não foi encontrada."));
  }

  public List<PlatformIntegration> listPlatformIntegrations(String tenantId) {
    return jdbc.query(
        """
                SELECT id, tenant_id, platform, status, master_account_name, account_type, logistics_mode
                FROM tenant_platform_delivery_integrations
                WHERE tenant_id = ?
                ORDER BY platform
                """,
        (rs, row) ->
            new PlatformIntegration(
                rs.getObject("id", UUID.class),
                rs.getString("tenant_id"),
                rs.getString("platform"),
                rs.getString("status"),
                rs.getString("master_account_name"),
                rs.getString("account_type"),
                rs.getString("logistics_mode")),
        tenantId);
  }

  public Optional<PlatformIntegration> findByTenantAndPlatform(String tenantId, String platform) {
    String normalizedPlatform = normalizePlatform(platform);
    return jdbc
        .query(
            """
                SELECT id, tenant_id, platform, status, master_account_name, account_type, logistics_mode
                FROM tenant_platform_delivery_integrations
                WHERE tenant_id = ? AND platform = ?
                """,
            (rs, row) ->
                new PlatformIntegration(
                    rs.getObject("id", UUID.class),
                    rs.getString("tenant_id"),
                    rs.getString("platform"),
                    rs.getString("status"),
                    rs.getString("master_account_name"),
                    rs.getString("account_type"),
                    rs.getString("logistics_mode")),
            tenantId,
            normalizedPlatform)
        .stream()
        .findFirst();
  }

  @Transactional
  public BranchMerchant linkBranchMerchant(
      String tenantId,
      UUID branchId,
      String platform,
      String merchantId,
      String merchantName,
      BigDecimal deliveryRadiusKm,
      BigDecimal minOrderValue,
      int estimatedPrepTimeMin) {
    String normalizedPlatform = normalizePlatform(platform);
    String cleanMerchantId = merchantId == null ? "" : merchantId.trim();
    if (branchId == null || cleanMerchantId.isBlank()) {
      throw new IllegalArgumentException("Filial e merchant ID são obrigatórios.");
    }
    if (deliveryRadiusKm == null
        || deliveryRadiusKm.signum() <= 0
        || minOrderValue == null
        || minOrderValue.signum() < 0
        || estimatedPrepTimeMin < 0
        || estimatedPrepTimeMin > 1440) {
      throw new IllegalArgumentException("As configurações de entrega da filial são inválidas.");
    }
    String cleanMerchantName = merchantName == null ? "" : merchantName.trim();
    Boolean branchExists =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                  SELECT 1 FROM tenant_delivery_branches WHERE tenant_id = ? AND branch_id = ?
                )
                """,
            Boolean.class,
            tenantId,
            branchId);
    if (!Boolean.TRUE.equals(branchExists)) {
      throw new IllegalArgumentException("A filial não pertence a este tenant.");
    }
    try {
      jdbc.update(
          """
                    INSERT INTO tenant_delivery_branch_merchants
                      (tenant_id, branch_id, platform, merchant_id, merchant_name,
                       delivery_radius_km, min_order_value, estimated_prep_time_min)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (tenant_id, branch_id, platform) DO UPDATE SET
                      merchant_id = EXCLUDED.merchant_id,
                      merchant_name = EXCLUDED.merchant_name,
                      is_active = TRUE,
                      delivery_radius_km = EXCLUDED.delivery_radius_km,
                      min_order_value = EXCLUDED.min_order_value,
                      estimated_prep_time_min = EXCLUDED.estimated_prep_time_min,
                      updated_at = CURRENT_TIMESTAMP
                    """,
          tenantId,
          branchId,
          normalizedPlatform,
          cleanMerchantId,
          cleanMerchantName,
          deliveryRadiusKm,
          minOrderValue,
          estimatedPrepTimeMin);
      return jdbc.queryForObject(
          """
                    SELECT bm.id, bm.branch_id, b.name AS branch_name, bm.platform,
                           bm.merchant_id, bm.merchant_name
                    FROM tenant_delivery_branch_merchants bm
                    JOIN tenant_delivery_branches b
                      ON b.branch_id = bm.branch_id AND b.tenant_id = bm.tenant_id
                    WHERE bm.tenant_id = ? AND bm.branch_id = ? AND bm.platform = ?
                    """,
          (rs, row) ->
              new BranchMerchant(
                  rs.getObject("id", UUID.class),
                  rs.getObject("branch_id", UUID.class),
                  rs.getString("branch_name"),
                  rs.getString("platform"),
                  rs.getString("merchant_id"),
                  rs.getString("merchant_name")),
          tenantId,
          branchId,
          normalizedPlatform);
    } catch (DuplicateKeyException exception) {
      throw new IllegalStateException(
          "Este merchant ID já está associado a outra filial.", exception);
    } catch (org.springframework.dao.EmptyResultDataAccessException exception) {
      throw new IllegalArgumentException("A filial não pertence a este tenant.", exception);
    }
  }

  public List<Map<String, Object>> listBranchMerchants(String tenantId, String platform) {
    String normalizedPlatform = normalizePlatform(platform);
    return jdbc.query(
        """
                SELECT bm.id, bm.branch_id, b.name AS branch_name, bm.platform, bm.merchant_id,
                       bm.merchant_name, bm.is_active, bm.delivery_radius_km, bm.min_order_value,
                       bm.estimated_prep_time_min, bm.catalog_sync_status, bm.last_catalog_sync_at
                FROM tenant_delivery_branch_merchants bm
                JOIN tenant_delivery_branches b ON b.branch_id = bm.branch_id
                WHERE bm.tenant_id = ? AND bm.platform = ?
                ORDER BY b.name
                """,
        (rs, row) -> branchMerchantRow(rs),
        tenantId,
        normalizedPlatform);
  }

  public List<Map<String, Object>> listAllBranchMerchants(String tenantId) {
    return jdbc.query(
        """
                SELECT bm.id, bm.branch_id, b.name AS branch_name, bm.platform, bm.merchant_id,
                       bm.merchant_name, bm.is_active, bm.delivery_radius_km, bm.min_order_value,
                       bm.estimated_prep_time_min, bm.catalog_sync_status
                FROM tenant_delivery_branch_merchants bm
                JOIN tenant_delivery_branches b ON b.branch_id = bm.branch_id
                WHERE bm.tenant_id = ?
                ORDER BY bm.platform, b.name
                """,
        (rs, row) -> branchMerchantRow(rs),
        tenantId);
  }

  public int unlinkBranchMerchant(String tenantId, UUID id) {
    if (id == null) {
      throw new IllegalArgumentException("Identificador de associação inválido.");
    }
    return jdbc.update(
        """
                DELETE FROM tenant_delivery_branch_merchants
                WHERE tenant_id = ? AND id = ?
                """,
        tenantId,
        id);
  }

  public Optional<BranchMerchant> findBranchByMerchantId(
      String tenantId, String platform, String merchantId) {
    String normalizedPlatform = normalizePlatform(platform);
    return jdbc
        .query(
            """
                SELECT bm.id, bm.branch_id, b.name AS branch_name, bm.platform,
                       bm.merchant_id, bm.merchant_name
                FROM tenant_delivery_branch_merchants bm
                JOIN tenant_delivery_branches b
                  ON b.branch_id = bm.branch_id AND b.tenant_id = bm.tenant_id
                WHERE bm.tenant_id = ? AND bm.platform = ? AND bm.merchant_id = ?
                  AND bm.is_active = TRUE AND b.is_active = TRUE
                """,
            (rs, row) ->
                new BranchMerchant(
                    rs.getObject("id", UUID.class),
                    rs.getObject("branch_id", UUID.class),
                    rs.getString("branch_name"),
                    rs.getString("platform"),
                    rs.getString("merchant_id"),
                    rs.getString("merchant_name")),
            tenantId,
            normalizedPlatform,
            merchantId)
        .stream()
        .findFirst();
  }

  private static String normalizePlatform(String platform) {
    String normalized = platform == null ? "" : platform.trim().toUpperCase(Locale.ROOT);
    if (!PLATFORMS.contains(normalized)) {
      throw new IllegalArgumentException("Plataforma de entrega inválida.");
    }
    return normalized;
  }

  private static String normalizeChoice(String value, Set<String> allowed, String message) {
    String normalized = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
    if (!allowed.contains(normalized)) {
      throw new IllegalArgumentException(message);
    }
    return normalized;
  }

  private static Map<String, Object> branchMerchantRow(ResultSet rs) throws SQLException {
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("id", rs.getObject("id", UUID.class).toString());
    result.put("branch_id", rs.getObject("branch_id", UUID.class).toString());
    result.put("branch_name", rs.getString("branch_name"));
    result.put("platform", rs.getString("platform"));
    result.put("merchant_id", rs.getString("merchant_id"));
    result.put("merchant_name", Optional.ofNullable(rs.getString("merchant_name")).orElse(""));
    result.put("is_active", rs.getBoolean("is_active"));
    result.put("delivery_radius_km", rs.getBigDecimal("delivery_radius_km"));
    result.put("min_order_value", rs.getBigDecimal("min_order_value"));
    result.put("estimated_prep_time_min", rs.getInt("estimated_prep_time_min"));
    result.put("catalog_sync_status", rs.getString("catalog_sync_status"));
    return result;
  }

  public record PlatformIntegration(
      UUID id,
      String tenantId,
      String platform,
      String status,
      String masterAccountName,
      String accountType,
      String logisticsMode) {}

  public record BranchMerchant(
      UUID id,
      UUID branchId,
      String branchName,
      String platform,
      String merchantId,
      String merchantName) {}
}
