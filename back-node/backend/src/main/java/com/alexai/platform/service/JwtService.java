/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import com.alexai.platform.security.AuthenticatedUser;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Sessões verificadas via JWT (back-node). Segredo obrigatório em JWT_SECRET. */
@Service
public class JwtService {

  private final SecretKey key;
  private final AdminAuthService admins;

  public JwtService(@Value("${alex.jwt-secret}") String secret, AdminAuthService admins) {
    byte[] bytes = secret.getBytes(StandardCharsets.UTF_8);
    if (bytes.length < 32) {
      throw new IllegalStateException("JWT_SECRET precisa ter pelo menos 32 bytes.");
    }
    this.key = Keys.hmacShaKeyFor(bytes);
    this.admins = admins;
  }

  /** Emite token de 8h para identidade Google já verificada e autorizada. */
  public String issueSessionToken(String email, boolean admin) {
    long now = System.currentTimeMillis();
    return Jwts.builder()
        .subject(email.trim().toLowerCase())
        .claims(Map.of("admin", admin))
        .issuedAt(new Date(now))
        .expiration(new Date(now + 8 * 3600_000L))
        .signWith(key)
        .compact();
  }

  /** Valida o JWT assinado e retorna sua identidade, ou null. */
  public AuthenticatedUser authenticate(String bearer) {
    if (bearer == null || !bearer.startsWith("Bearer ")) return null;
    try {
      var claims =
          Jwts.parser()
              .verifyWith(key)
              .build()
              .parseSignedClaims(bearer.substring(7).trim())
              .getPayload();
      if ("BRANCH".equals(claims.get("token_type", String.class))) return null;
      String email = claims.getSubject();
      boolean admin = Boolean.TRUE.equals(claims.get("admin", Boolean.class));
      if (email == null || email.isBlank() || (admin && !admins.isAdmin(email))) return null;
      return new AuthenticatedUser(email.trim().toLowerCase(), admin);
    } catch (JwtException | IllegalArgumentException ex) {
      return null;
    }
  }

  public String issueBranchAccessToken(
      UUID userId, String email, UUID branchId, String tenantId, String role) {
    long now = System.currentTimeMillis();
    return Jwts.builder()
        .subject(email.trim().toLowerCase())
        .claims(
            Map.of(
                "token_type",
                "BRANCH",
                "user_id",
                userId.toString(),
                "branch_id",
                branchId.toString(),
                "tenant_id",
                tenantId,
                "role",
                role))
        .issuedAt(new Date(now))
        .expiration(new Date(now + 8 * 3600_000L))
        .signWith(key)
        .compact();
  }

  public Optional<BranchTokenClaims> validateBranchAccessToken(String token) {
    if (token == null || token.isBlank()) return Optional.empty();
    try {
      var claims =
          Jwts.parser().verifyWith(key).build().parseSignedClaims(token.trim()).getPayload();
      if (!"BRANCH".equals(claims.get("token_type", String.class))) return Optional.empty();
      String email = claims.getSubject();
      String userId = claims.get("user_id", String.class);
      String branchId = claims.get("branch_id", String.class);
      String tenantId = claims.get("tenant_id", String.class);
      String role = claims.get("role", String.class);
      if (email == null || userId == null || branchId == null || tenantId == null || role == null) {
        return Optional.empty();
      }
      return Optional.of(
          new BranchTokenClaims(
              UUID.fromString(userId),
              email.trim().toLowerCase(),
              UUID.fromString(branchId),
              tenantId,
              role));
    } catch (JwtException | IllegalArgumentException exception) {
      return Optional.empty();
    }
  }

  public String validateAdminToken(String bearer) {
    AuthenticatedUser user = authenticate(bearer);
    return user != null && user.admin() ? user.email() : null;
  }

  public record BranchTokenClaims(
      UUID userId, String email, UUID branchId, String tenantId, String role) {}
}
