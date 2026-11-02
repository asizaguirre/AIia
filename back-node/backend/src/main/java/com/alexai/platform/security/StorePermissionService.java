/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.security;

import com.alexai.platform.service.AdminAuthService;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class StorePermissionService {

  private final JdbcTemplate jdbc;
  private final AdminAuthService adminAuthService;

  public StorePermissionService(JdbcTemplate jdbc, AdminAuthService adminAuthService) {
    this.jdbc = jdbc;
    this.adminAuthService = adminAuthService;
  }

  public boolean isMatriz(String email) {
    return adminAuthService.isAdmin(email);
  }

  public void requireMatriz(String email) {
    if (!isMatriz(email)) {
      throw new ForbiddenException("Acesso restrito à Matriz (administradores).");
    }
  }

  public boolean isStoreOwner(String storeId, String email) {
    if (blank(storeId) || blank(email)) return false;
    Boolean owns =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                  SELECT 1 FROM tenant_stores
                  WHERE store_id = ? AND LOWER(owner_email) = LOWER(?)
                )
                """,
            Boolean.class,
            storeId,
            email.trim());
    return Boolean.TRUE.equals(owns);
  }

  public boolean hasApprovedStore(String email) {
    if (blank(email)) return false;
    Boolean approved =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                  SELECT 1 FROM tenant_stores
                  WHERE LOWER(owner_email) = LOWER(?) AND status = 'APPROVED'
                )
                """,
            Boolean.class,
            email.trim());
    return Boolean.TRUE.equals(approved);
  }

  public Optional<TenantStore> getOwnedStore(String storeId, String email) {
    if (blank(storeId) || blank(email)) return Optional.empty();
    return jdbc
        .query(
            """
                SELECT store_id, tenant_id, name, owner_email, status, system_role
                FROM tenant_stores
                WHERE store_id = ? AND LOWER(owner_email) = LOWER(?) AND status = 'APPROVED'
                """,
            (rs, row) ->
                new TenantStore(
                    rs.getString("store_id"),
                    rs.getString("tenant_id"),
                    rs.getString("name"),
                    rs.getString("owner_email"),
                    StoreStatus.valueOf(rs.getString("status")),
                    rs.getString("system_role")),
            storeId,
            email.trim())
        .stream()
        .findFirst();
  }

  public TenantStore requireStoreOwner(String storeId, String email) {
    return getOwnedStore(storeId, email)
        .orElseThrow(
            () -> new ForbiddenException("Acesso restrito ao proprietário da loja aprovada."));
  }

  public boolean isBranchInStoreTenant(UUID branchId, String storeOwnerEmail) {
    if (branchId == null || blank(storeOwnerEmail)) return false;
    Boolean belongs =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                  SELECT 1
                  FROM tenant_delivery_branches b
                  JOIN tenant_stores s ON s.tenant_id = b.tenant_id
                  WHERE b.branch_id = ? AND LOWER(s.owner_email) = LOWER(?)
                )
                """,
            Boolean.class,
            branchId,
            storeOwnerEmail.trim());
    return Boolean.TRUE.equals(belongs);
  }

  public Optional<TenantDeliveryBranch> getBranchInStoreTenant(
      UUID branchId, String storeOwnerEmail) {
    if (branchId == null || blank(storeOwnerEmail)) return Optional.empty();
    return jdbc
        .query(
            """
                SELECT b.branch_id, b.tenant_id, b.name, b.slug, b.is_active
                FROM tenant_delivery_branches b
                JOIN tenant_stores s ON s.tenant_id = b.tenant_id
                WHERE b.branch_id = ? AND LOWER(s.owner_email) = LOWER(?)
                """,
            (rs, row) ->
                new TenantDeliveryBranch(
                    rs.getObject("branch_id", UUID.class),
                    rs.getString("tenant_id"),
                    rs.getString("name"),
                    rs.getString("slug"),
                    rs.getBoolean("is_active")),
            branchId,
            storeOwnerEmail.trim())
        .stream()
        .findFirst();
  }

  public TenantDeliveryBranch requireBranchInStoreTenant(UUID branchId, String storeOwnerEmail) {
    return getBranchInStoreTenant(branchId, storeOwnerEmail)
        .orElseThrow(
            () -> new ForbiddenException("Filial não encontrada ou não pertence à sua loja."));
  }

  public boolean isBranchUserAuthorized(
      com.alexai.platform.service.EmailAuthService.AuthenticatedBranchUser branchUser,
      UUID branchId) {
    return branchUser != null && branchId != null && branchUser.branchId().equals(branchId);
  }

  public boolean isBranchUserInTenant(
      com.alexai.platform.service.EmailAuthService.AuthenticatedBranchUser branchUser,
      String tenantId) {
    return branchUser != null && tenantId != null && branchUser.tenantId().equals(tenantId);
  }

  public void requireBranchUserAccess(
      com.alexai.platform.service.EmailAuthService.AuthenticatedBranchUser branchUser,
      UUID branchId) {
    if (!isBranchUserAuthorized(branchUser, branchId)) {
      throw new ForbiddenException("Usuário da filial não tem acesso a esta filial.");
    }
  }

  public boolean canManageInventory(String branchId, String storeOwnerEmail) {
    UUID branchUuid = parseUuid(branchId);
    return branchUuid != null && isBranchInStoreTenant(branchUuid, storeOwnerEmail);
  }

  public Optional<BranchInventory> getManageableInventory(String branchId, String storeOwnerEmail) {
    UUID branchUuid = parseUuid(branchId);
    if (branchUuid == null || blank(storeOwnerEmail)) return Optional.empty();
    return jdbc
        .query(
            """
                SELECT i.inventory_id, i.branch_id, i.tenant_id, i.store_id, i.name, i.status,
                       i.is_separate_session, i.managed_by_store, i.delivery_shared_from_matriz
                FROM branch_inventories i
                JOIN tenant_delivery_branches b
                  ON b.branch_id = i.branch_id AND b.tenant_id = i.tenant_id
                JOIN tenant_stores s
                  ON s.store_id = i.store_id AND s.tenant_id = i.tenant_id
                WHERE i.branch_id = ? AND LOWER(s.owner_email) = LOWER(?)
                """,
            (rs, row) ->
                new BranchInventory(
                    rs.getString("inventory_id"),
                    rs.getObject("branch_id", UUID.class),
                    rs.getString("tenant_id"),
                    rs.getString("store_id"),
                    rs.getString("name"),
                    rs.getString("status"),
                    rs.getBoolean("is_separate_session"),
                    rs.getBoolean("managed_by_store"),
                    rs.getBoolean("delivery_shared_from_matriz")),
            branchUuid,
            storeOwnerEmail.trim())
        .stream()
        .findFirst();
  }

  public BranchInventory requireInventoryManagement(String branchId, String storeOwnerEmail) {
    return getManageableInventory(branchId, storeOwnerEmail)
        .orElseThrow(() -> new ForbiddenException("Sem permissão para gerenciar este estoque."));
  }

  public boolean hasStoreAccess(String storeId, String email, boolean requireApproved) {
    if (isMatriz(email)) return true;
    if (blank(storeId) || blank(email)) return false;
    String query =
        requireApproved
            ? "SELECT EXISTS (SELECT 1 FROM tenant_stores WHERE store_id = ? AND LOWER(owner_email) = LOWER(?) AND status = 'APPROVED')"
            : "SELECT EXISTS (SELECT 1 FROM tenant_stores WHERE store_id = ? AND LOWER(owner_email) = LOWER(?))";
    Boolean allowed = jdbc.queryForObject(query, Boolean.class, storeId, email.trim());
    return Boolean.TRUE.equals(allowed);
  }

  public void requireStoreAccess(String storeId, String email, boolean requireApproved) {
    if (!hasStoreAccess(storeId, email, requireApproved)) {
      throw new ForbiddenException("Acesso negado: não é administrador nem proprietário da loja.");
    }
  }

  private static UUID parseUuid(String value) {
    try {
      return UUID.fromString(value);
    } catch (IllegalArgumentException | NullPointerException exception) {
      return null;
    }
  }

  private static boolean blank(String value) {
    return value == null || value.isBlank();
  }

  public enum StoreStatus {
    PENDING_APPROVAL,
    APPROVED,
    REJECTED,
    SUSPENDED,
    EXPIRED
  }

  public record TenantStore(
      String storeId,
      String tenantId,
      String name,
      String ownerEmail,
      StoreStatus status,
      String systemRole) {}

  public record TenantDeliveryBranch(
      UUID branchId, String tenantId, String name, String slug, boolean active) {}

  public record BranchInventory(
      String inventoryId,
      UUID branchId,
      String tenantId,
      String storeId,
      String name,
      String status,
      boolean separateSession,
      boolean managedByStore,
      boolean deliverySharedFromMatriz) {}

  public static class ForbiddenException extends RuntimeException {
    public ForbiddenException(String message) {
      super(message);
    }
  }
}
