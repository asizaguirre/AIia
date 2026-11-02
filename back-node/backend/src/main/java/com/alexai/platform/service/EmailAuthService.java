/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class EmailAuthService {

  private final JdbcTemplate jdbc;
  private final JwtService jwt;

  public EmailAuthService(JdbcTemplate jdbc, JwtService jwt) {
    this.jdbc = jdbc;
    this.jwt = jwt;
  }

  public Optional<AuthenticatedBranchUser> validateAccessToken(String token) {
    Optional<JwtService.BranchTokenClaims> claims = jwt.validateBranchAccessToken(token);
    if (claims.isEmpty()) return Optional.empty();

    JwtService.BranchTokenClaims identity = claims.get();
    List<AuthenticatedBranchUser> activeUsers =
        jdbc.query(
            """
                SELECT u.user_id, u.email, u.branch_id, b.name AS branch_name, b.slug AS branch_slug,
                       u.tenant_id, r.business_name AS tenant_name, u.role
                FROM branch_users u
                JOIN tenant_delivery_branches b
                  ON b.branch_id = u.branch_id AND b.tenant_id = u.tenant_id
                JOIN business_tenants t ON t.tenant_id = u.tenant_id AND t.status = 'ACTIVE'
                JOIN business_registrations r ON r.request_id = t.request_id AND r.status = 'APPROVED'
                WHERE u.user_id = ? AND LOWER(u.email) = LOWER(?)
                  AND u.branch_id = ? AND u.tenant_id = ? AND u.role = ? AND u.is_active = TRUE
                  AND b.is_active = TRUE AND t.expires_at > CURRENT_TIMESTAMP
                """,
            (rs, row) ->
                new AuthenticatedBranchUser(
                    rs.getObject("user_id", UUID.class),
                    rs.getString("email"),
                    rs.getObject("branch_id", UUID.class),
                    rs.getString("branch_name"),
                    rs.getString("branch_slug"),
                    rs.getString("tenant_id"),
                    rs.getString("tenant_name"),
                    rs.getString("role")),
            identity.userId(),
            identity.email(),
            identity.branchId(),
            identity.tenantId(),
            identity.role());
    return activeUsers.stream().findFirst();
  }

  public String issueAccessToken(AuthenticatedBranchUser user) {
    if (user == null) {
      throw new IllegalArgumentException("Usuário de filial autenticado é obrigatório.");
    }
    return jwt.issueBranchAccessToken(
        user.userId(), user.email(), user.branchId(), user.tenantId(), user.role());
  }

  public record AuthenticatedBranchUser(
      UUID userId,
      String email,
      UUID branchId,
      String branchName,
      String branchSlug,
      String tenantId,
      String tenantName,
      String role) {}
}
