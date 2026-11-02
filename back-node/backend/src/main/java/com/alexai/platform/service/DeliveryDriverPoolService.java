/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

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
public class DeliveryDriverPoolService {

  private static final Set<String> DRIVER_STATUSES =
      Set.of("ONLINE", "OFFLINE", "BUSY", "ON_BREAK");

  private final JdbcTemplate jdbc;

  public DeliveryDriverPoolService(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  @Transactional
  public Driver createDriver(String tenantId, Map<String, Object> body) {
    String name = requiredText(body.get("name"), "Nome do entregador é obrigatório.");
    String phone = requiredText(body.get("phone"), "Telefone do entregador é obrigatório.");
    String status = normalizeStatus(text(body.getOrDefault("status", "OFFLINE")));
    String vehicleType = nullableText(body.get("vehicle_type"));
    String document = nullableText(body.get("document"));
    String plate = nullableText(body.get("vehicle_plate"));

    return jdbc.queryForObject(
        """
                INSERT INTO tenant_delivery_drivers
                  (tenant_id, name, phone, document, vehicle_type, vehicle_plate, status)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                RETURNING driver_id, name, status, current_branch_id
                """,
        (rs, row) ->
            driver(
                rs.getObject("driver_id", UUID.class),
                rs.getString("name"),
                rs.getString("status"),
                rs.getObject("current_branch_id", UUID.class)),
        tenantId,
        name,
        phone,
        document,
        vehicleType,
        plate,
        status);
  }

  public List<Map<String, Object>> listDrivers(String tenantId, String status) {
    String normalizedStatus = status == null || status.isBlank() ? null : normalizeStatus(status);
    return jdbc.query(
        """
                SELECT d.driver_id, d.name, d.phone, d.document, d.vehicle_type, d.vehicle_plate,
                       d.status, d.current_branch_id, b.name AS current_branch_name,
                       d.coverage_radius_km, d.total_deliveries, d.avg_delivery_time_min, d.rating,
                       d.last_seen_at
                FROM tenant_delivery_drivers d
                LEFT JOIN tenant_delivery_branches b
                  ON b.branch_id = d.current_branch_id AND b.tenant_id = d.tenant_id
                WHERE d.tenant_id = ? AND (? IS NULL OR d.status = ?)
                ORDER BY d.name
                """,
        (rs, row) -> {
          Map<String, Object> result = new java.util.LinkedHashMap<>();
          result.put("driver_id", rs.getObject("driver_id", UUID.class).toString());
          result.put("name", rs.getString("name"));
          result.put("phone", rs.getString("phone"));
          result.put("document", rs.getString("document"));
          result.put("vehicle_type", rs.getString("vehicle_type"));
          result.put("vehicle_plate", rs.getString("vehicle_plate"));
          result.put("status", rs.getString("status"));
          UUID branchId = rs.getObject("current_branch_id", UUID.class);
          result.put("current_branch_id", branchId == null ? null : branchId.toString());
          result.put("current_branch_name", rs.getString("current_branch_name"));
          result.put("coverage_radius_km", rs.getBigDecimal("coverage_radius_km"));
          result.put("total_deliveries", rs.getInt("total_deliveries"));
          result.put("avg_delivery_time_min", rs.getBigDecimal("avg_delivery_time_min"));
          result.put("rating", rs.getBigDecimal("rating"));
          result.put("last_seen_at", rs.getTimestamp("last_seen_at"));
          return result;
        },
        tenantId,
        normalizedStatus,
        normalizedStatus);
  }

  public Optional<Map<String, Object>> findDriverById(String tenantId, UUID driverId) {
    return listDrivers(tenantId, null).stream()
        .filter(driver -> driverId.toString().equals(driver.get("driver_id")))
        .findFirst();
  }

  @Transactional
  public Driver updateDriverStatus(String tenantId, UUID driverId, String status) {
    String normalizedStatus = normalizeStatus(status);
    List<Driver> updated =
        jdbc.query(
            """
                UPDATE tenant_delivery_drivers
                SET status = ?, last_seen_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND driver_id = ?
                RETURNING driver_id, name, status, current_branch_id
                """,
            (rs, row) ->
                driver(
                    rs.getObject("driver_id", UUID.class), rs.getString("name"),
                    rs.getString("status"), rs.getObject("current_branch_id", UUID.class)),
            normalizedStatus,
            tenantId,
            driverId);
    return updated.stream()
        .findFirst()
        .orElseThrow(() -> new IllegalArgumentException("Entregador não encontrado neste tenant."));
  }

  @Transactional
  public Driver updateDriverLocation(String tenantId, UUID driverId, UUID branchId) {
    if (!branchExists(tenantId, branchId)) {
      throw new IllegalArgumentException("A filial não pertence a este tenant.");
    }
    List<Driver> updated =
        jdbc.query(
            """
                UPDATE tenant_delivery_drivers
                SET current_branch_id = ?, last_seen_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND driver_id = ?
                RETURNING driver_id, name, status, current_branch_id
                """,
            (rs, row) ->
                driver(
                    rs.getObject("driver_id", UUID.class), rs.getString("name"),
                    rs.getString("status"), rs.getObject("current_branch_id", UUID.class)),
            branchId,
            tenantId,
            driverId);
    return updated.stream()
        .findFirst()
        .orElseThrow(() -> new IllegalArgumentException("Entregador não encontrado neste tenant."));
  }

  @Transactional
  public void deleteDriver(String tenantId, UUID driverId) {
    int deleted =
        jdbc.update(
            """
                DELETE FROM tenant_delivery_drivers
                WHERE tenant_id = ? AND driver_id = ?
                """,
            tenantId,
            driverId);
    if (deleted == 0) {
      throw new IllegalArgumentException("Entregador não encontrado neste tenant.");
    }
  }

  @Transactional
  public DriverAllocation allocateDriverToBranch(
      String tenantId,
      UUID branchId,
      UUID driverId,
      boolean isPrimary,
      int priority,
      int maxConcurrentOrders) {
    if (!branchExists(tenantId, branchId) || !driverExists(tenantId, driverId)) {
      throw new IllegalArgumentException("Filial ou entregador não pertence a este tenant.");
    }
    if (priority < 0 || maxConcurrentOrders < 1 || maxConcurrentOrders > 100) {
      throw new IllegalArgumentException("Prioridade ou limite de pedidos simultâneos inválido.");
    }
    try {
      return jdbc.queryForObject(
          """
                    INSERT INTO tenant_delivery_branch_drivers
                      (tenant_id, branch_id, driver_id, is_primary, priority, max_concurrent_orders)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT (branch_id, driver_id) DO UPDATE SET
                      is_primary = EXCLUDED.is_primary,
                      priority = EXCLUDED.priority,
                      max_concurrent_orders = EXCLUDED.max_concurrent_orders
                    RETURNING id, branch_id, driver_id
                    """,
          (rs, row) ->
              allocation(
                  rs.getObject("id", UUID.class),
                  rs.getObject("branch_id", UUID.class),
                  rs.getObject("driver_id", UUID.class),
                  tenantId),
          tenantId,
          branchId,
          driverId,
          isPrimary,
          priority,
          maxConcurrentOrders);
    } catch (DuplicateKeyException exception) {
      throw new IllegalArgumentException(
          "Não foi possível alocar o entregador à filial.", exception);
    }
  }

  public List<Map<String, Object>> listBranchDrivers(String tenantId, UUID branchId) {
    return listAllocations(
        """
                WHERE bd.tenant_id = ? AND bd.branch_id = ?
                ORDER BY bd.priority, d.name
                """,
        tenantId,
        branchId);
  }

  public List<Map<String, Object>> listDriverBranches(String tenantId, UUID driverId) {
    return listAllocations(
        """
                WHERE bd.tenant_id = ? AND bd.driver_id = ?
                ORDER BY b.name
                """,
        tenantId,
        driverId);
  }

  @Transactional
  public void removeDriverFromBranch(String tenantId, UUID branchId, UUID driverId) {
    jdbc.update(
        """
                DELETE FROM tenant_delivery_branch_drivers
                WHERE tenant_id = ? AND branch_id = ? AND driver_id = ?
                """,
        tenantId,
        branchId,
        driverId);
  }

  public List<Map<String, Object>> getAvailableDriversForBranch(String tenantId, UUID branchId) {
    if (!branchExists(tenantId, branchId)) {
      throw new IllegalArgumentException("A filial não pertence a este tenant.");
    }
    return jdbc.query(
        """
                SELECT d.driver_id, d.name, d.phone, d.status, d.current_branch_id,
                       bd.priority, bd.max_concurrent_orders
                FROM tenant_delivery_branch_drivers bd
                JOIN tenant_delivery_drivers d
                  ON d.driver_id = bd.driver_id AND d.tenant_id = bd.tenant_id
                WHERE bd.tenant_id = ? AND bd.branch_id = ? AND d.status = 'ONLINE'
                  AND (SELECT COUNT(*) FROM tenant_delivery_orders o
                       WHERE o.tenant_id = d.tenant_id AND o.assigned_driver_id = d.driver_id
                         AND o.status NOT IN ('DELIVERED', 'CANCELLED', 'COMPLETED'))
                      < bd.max_concurrent_orders
                ORDER BY bd.priority, d.name
                """,
        (rs, row) ->
            Map.<String, Object>of(
                "driver_id", rs.getObject("driver_id", UUID.class).toString(),
                "name", rs.getString("name"),
                "phone", rs.getString("phone"),
                "status", rs.getString("status"),
                "current_branch_id",
                    rs.getObject("current_branch_id") == null
                        ? ""
                        : rs.getObject("current_branch_id", UUID.class).toString(),
                "priority", rs.getInt("priority"),
                "max_concurrent_orders", rs.getInt("max_concurrent_orders")),
        tenantId,
        branchId);
  }

  @Transactional
  public OrderRouteResult routeOrderByMerchantId(
      String tenantId, String platform, String merchantId, UUID orderId) {
    String normalizedPlatform = platform == null ? "" : platform.trim().toUpperCase(Locale.ROOT);
    Optional<Map<String, Object>> mapping =
        jdbc
            .query(
                """
                SELECT bm.branch_id, b.name AS branch_name
                FROM tenant_delivery_branch_merchants bm
                JOIN tenant_delivery_branches b
                  ON b.branch_id = bm.branch_id AND b.tenant_id = bm.tenant_id
                WHERE bm.tenant_id = ? AND bm.platform = ? AND bm.merchant_id = ?
                  AND bm.is_active = TRUE AND b.is_active = TRUE
                """,
                (rs, row) ->
                    Map.<String, Object>of(
                        "branch_id", rs.getObject("branch_id", UUID.class),
                        "branch_name", rs.getString("branch_name")),
                tenantId,
                normalizedPlatform,
                merchantId)
            .stream()
            .findFirst();
    if (mapping.isEmpty()) {
      return new OrderRouteResult(
          false,
          null,
          null,
          null,
          null,
          "Não foi encontrada filial ativa para o merchant ID informado.");
    }

    UUID branchId = (UUID) mapping.get().get("branch_id");
    int routed =
        jdbc.update(
            """
                UPDATE tenant_delivery_orders
                SET branch_id = ?, merchant_id = ?, routing_status = 'ROUTED',
                    routed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND id = ?
                """,
            branchId,
            merchantId,
            tenantId,
            orderId);
    if (routed == 0) {
      return new OrderRouteResult(
          false,
          branchId,
          (String) mapping.get().get("branch_name"),
          null,
          null,
          "Pedido não encontrado neste tenant.");
    }

    List<UUID> assignedDriverIds =
        jdbc.query(
            """
                SELECT d.driver_id
                FROM tenant_delivery_branch_drivers bd
                JOIN tenant_delivery_drivers d
                  ON d.driver_id = bd.driver_id AND d.tenant_id = bd.tenant_id
                WHERE bd.tenant_id = ? AND bd.branch_id = ? AND d.status = 'ONLINE'
                  AND (SELECT COUNT(*) FROM tenant_delivery_orders o
                       WHERE o.tenant_id = d.tenant_id AND o.assigned_driver_id = d.driver_id
                         AND o.status NOT IN ('DELIVERED', 'CANCELLED', 'COMPLETED'))
                      < bd.max_concurrent_orders
                ORDER BY bd.priority, d.name
                FOR UPDATE OF d SKIP LOCKED
                LIMIT 1
                """,
            (rs, row) -> rs.getObject("driver_id", UUID.class),
            tenantId,
            branchId);
    if (assignedDriverIds.isEmpty()) {
      return new OrderRouteResult(
          true,
          branchId,
          (String) mapping.get().get("branch_name"),
          null,
          null,
          "Pedido roteado para a filial; nenhum entregador está disponível agora.");
    }

    UUID driverId = assignedDriverIds.getFirst();
    jdbc.update(
        """
                UPDATE tenant_delivery_orders
                SET assigned_driver_id = ?, routing_status = 'ASSIGNED', updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND id = ?
                """,
        driverId,
        tenantId,
        orderId);
    jdbc.update(
        """
                UPDATE tenant_delivery_drivers
                SET status = 'BUSY', last_seen_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND driver_id = ?
                """,
        tenantId,
        driverId);
    String driverName =
        jdbc.queryForObject(
            """
                SELECT name FROM tenant_delivery_drivers WHERE tenant_id = ? AND driver_id = ?
                """,
            String.class,
            tenantId,
            driverId);
    return new OrderRouteResult(
        true,
        branchId,
        (String) mapping.get().get("branch_name"),
        driverId,
        driverName,
        "Pedido roteado e entregador alocado.");
  }

  @Transactional
  public void releaseDriver(String tenantId, UUID driverId) {
    jdbc.update(
        """
                UPDATE tenant_delivery_drivers d
                SET status = 'ONLINE', last_seen_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                WHERE d.tenant_id = ? AND d.driver_id = ?
                  AND NOT EXISTS (
                    SELECT 1 FROM tenant_delivery_orders o
                    WHERE o.tenant_id = d.tenant_id AND o.assigned_driver_id = d.driver_id
                      AND o.status NOT IN ('DELIVERED', 'CANCELLED', 'COMPLETED')
                  )
                """,
        tenantId,
        driverId);
  }

  private List<Map<String, Object>> listAllocations(String predicate, Object... args) {
    return jdbc.query(
        """
                SELECT bd.id, bd.branch_id, b.name AS branch_name, bd.driver_id,
                       d.name AS driver_name, d.phone, d.status AS driver_status,
                       bd.is_primary, bd.priority, bd.max_concurrent_orders
                FROM tenant_delivery_branch_drivers bd
                JOIN tenant_delivery_branches b
                  ON b.branch_id = bd.branch_id AND b.tenant_id = bd.tenant_id
                JOIN tenant_delivery_drivers d
                  ON d.driver_id = bd.driver_id AND d.tenant_id = bd.tenant_id
                """
            + predicate,
        (rs, row) ->
            Map.<String, Object>of(
                "id", rs.getObject("id", UUID.class).toString(),
                "branch_id", rs.getObject("branch_id", UUID.class).toString(),
                "branch_name", rs.getString("branch_name"),
                "driver_id", rs.getObject("driver_id", UUID.class).toString(),
                "driver_name", rs.getString("driver_name"),
                "phone", rs.getString("phone"),
                "driver_status", rs.getString("driver_status"),
                "is_primary", rs.getBoolean("is_primary"),
                "priority", rs.getInt("priority"),
                "max_concurrent_orders", rs.getInt("max_concurrent_orders")),
        args);
  }

  private DriverAllocation allocation(UUID id, UUID branchId, UUID driverId, String tenantId) {
    return jdbc.queryForObject(
        """
                SELECT ?::uuid AS id, b.branch_id, b.name AS branch_name, d.driver_id, d.name AS driver_name
                FROM tenant_delivery_branches b
                JOIN tenant_delivery_drivers d ON d.tenant_id = b.tenant_id
                WHERE b.tenant_id = ? AND b.branch_id = ? AND d.driver_id = ?
                """,
        (rs, row) ->
            new DriverAllocation(
                rs.getObject("id", UUID.class),
                rs.getObject("branch_id", UUID.class),
                rs.getString("branch_name"),
                rs.getObject("driver_id", UUID.class),
                rs.getString("driver_name")),
        id,
        tenantId,
        branchId,
        driverId);
  }

  private boolean branchExists(String tenantId, UUID branchId) {
    Boolean exists =
        jdbc.queryForObject(
            """
                SELECT EXISTS(SELECT 1 FROM tenant_delivery_branches WHERE tenant_id = ? AND branch_id = ?)
                """,
            Boolean.class,
            tenantId,
            branchId);
    return Boolean.TRUE.equals(exists);
  }

  private boolean driverExists(String tenantId, UUID driverId) {
    Boolean exists =
        jdbc.queryForObject(
            """
                SELECT EXISTS(SELECT 1 FROM tenant_delivery_drivers WHERE tenant_id = ? AND driver_id = ?)
                """,
            Boolean.class,
            tenantId,
            driverId);
    return Boolean.TRUE.equals(exists);
  }

  private static Driver driver(UUID id, String name, String status, UUID branchId) {
    return new Driver(id, name, status, branchId);
  }

  private static String normalizeStatus(String status) {
    String normalized = status == null ? "" : status.trim().toUpperCase(Locale.ROOT);
    if (!DRIVER_STATUSES.contains(normalized)) {
      throw new IllegalArgumentException("Status do entregador inválido.");
    }
    return normalized;
  }

  private static String requiredText(Object value, String message) {
    String text = text(value);
    if (text.isBlank()) {
      throw new IllegalArgumentException(message);
    }
    return text;
  }

  private static String nullableText(Object value) {
    String text = text(value);
    return text.isBlank() ? null : text;
  }

  private static String text(Object value) {
    return value == null ? "" : String.valueOf(value).trim();
  }

  public record Driver(UUID driverId, String name, String status, UUID currentBranchId) {}

  public record DriverAllocation(
      UUID id, UUID branchId, String branchName, UUID driverId, String driverName) {}

  public record OrderRouteResult(
      boolean success,
      UUID branchId,
      String branchName,
      UUID driverId,
      String driverName,
      String message) {}
}
