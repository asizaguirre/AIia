/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TenantProvisioningService {

  private static final int PIN_ITERATIONS = 600_000;
  private static final int CREDENTIAL_KEY_BYTES = 32;
  private static final int NONCE_BYTES = 12;
  private static final SecureRandom RANDOM = new SecureRandom();

  private final JdbcTemplate jdbc;
  private final ObjectMapper mapper;
  private final AdminAuthService admins;
  private final Path credentialsKeyPath;
  private final Path signingKeyPath;
  private final Path publicKeyPath;
  private final String apiEndpoint;
  private final String websocketEndpoint;

  public TenantProvisioningService(
      JdbcTemplate jdbc,
      ObjectMapper mapper,
      AdminAuthService admins,
      @Value("${alex.tenant-credentials-key-file:/app/keys/tenant_credentials.key}")
          String credentialsKeyFile,
      @Value("${alex.back-node-signing-key-file:/app/keys/back_node_ed25519.key}")
          String signingKeyFile,
      @Value("${alex.back-node-public-key-file:/app/keys/back_node_ed25519.pub}")
          String publicKeyFile,
      @Value("${alex.public-api-endpoint:http://localhost:3001}") String apiEndpoint,
      @Value("${alex.public-websocket-endpoint:ws://localhost:3001/ws/tenant}")
          String websocketEndpoint) {
    this.jdbc = jdbc;
    this.mapper = mapper;
    this.admins = admins;
    this.credentialsKeyPath = Path.of(credentialsKeyFile);
    this.signingKeyPath = Path.of(signingKeyFile);
    this.publicKeyPath = Path.of(publicKeyFile);
    this.apiEndpoint = apiEndpoint.replaceAll("/+$", "");
    this.websocketEndpoint = websocketEndpoint;
  }

  public Map<String, Object> decryptTenantData(String purpose, String encoded) {
    try {
      byte[] combined = Base64.getDecoder().decode(encoded);
      if (combined.length <= NONCE_BYTES)
        throw new IllegalArgumentException("Dados cifrados inválidos.");
      byte[] nonce = java.util.Arrays.copyOfRange(combined, 0, NONCE_BYTES);
      byte[] ciphertext = java.util.Arrays.copyOfRange(combined, NONCE_BYTES, combined.length);
      byte[] plaintext =
          aesDecrypt(
              new SecretKeySpec(loadCredentialsKey(), "AES"),
              nonce,
              ciphertext,
              ("AlExGrid:tenant-data:v1:" + purpose).getBytes(StandardCharsets.UTF_8));
      return mapper.readValue(plaintext, new TypeReference<>() {});
    } catch (Exception e) {
      throw new IllegalStateException("Não foi possível decifrar os dados do tenant.", e);
    }
  }

  @Transactional
  public String register(
      String name, String ownerEmail, String ownerName, String pin, String segment, String tier) {
    String cleanName = name == null ? "" : name.trim();
    String cleanEmail = ownerEmail == null ? "" : ownerEmail.trim().toLowerCase();
    if (cleanName.isBlank()) throw new IllegalArgumentException("Nome do negócio é obrigatório.");
    if (cleanEmail.isBlank())
      throw new IllegalArgumentException("E-mail verificado é obrigatório.");
    validatePin(pin);

    byte[] salt = randomBytes(16);
    byte[] pinHash = derivePinHash(pin, salt);
    String requestId = "req_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    try {
      jdbc.update(
          """
                    INSERT INTO business_registrations
                      (request_id, business_name, owner_email, owner_name, segment, tier_requested,
                       pin_salt, pin_hash)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
          requestId,
          cleanName,
          cleanEmail,
          ownerName == null || ownerName.isBlank() ? cleanEmail : ownerName.trim(),
          segment == null || segment.isBlank() ? "comercio_geral" : segment.trim(),
          tier == null || tier.isBlank() ? "standard" : tier.trim(),
          salt,
          pinHash);
    } catch (DuplicateKeyException e) {
      throw new ConflictException("Já existe um cadastro pendente com este nome.");
    }
    return requestId;
  }

  @Transactional
  public Map<String, Object> createDemoBusiness(
      String name,
      String ownerEmail,
      String ownerName,
      String pin,
      String segment,
      String tier,
      String adminEmail) {
    String requestId = register(name, ownerEmail, ownerName, pin, segment, tier);
    Map<String, Object> result = new LinkedHashMap<>(approve(requestId, adminEmail, tier));
    result.put(
        "message",
        "Loja de demonstração criada e aprovada. Use uma conta autenticada com o e-mail informado para gerar o back-conf.");
    return result;
  }

  public List<Map<String, Object>> listPending() {
    return jdbc.query(
        """
                SELECT request_id AS protocol, business_name, owner_email, owner_name, segment,
                       tier_requested, status, submitted_at
                FROM business_registrations
                WHERE status = 'PENDING_APPROVAL'
                ORDER BY submitted_at
                """,
        (rs, row) -> {
          Map<String, Object> result = new LinkedHashMap<>();
          result.put("protocol", rs.getString("protocol"));
          result.put("business_name", rs.getString("business_name"));
          result.put("owner_email", rs.getString("owner_email"));
          result.put("owner_name", rs.getString("owner_name"));
          result.put("segment", rs.getString("segment"));
          result.put("tier_requested", rs.getString("tier_requested"));
          result.put("status", rs.getString("status"));
          result.put("submitted_at", rs.getTimestamp("submitted_at").toInstant().toEpochMilli());
          return result;
        });
  }

  @Transactional
  public Map<String, Object> approve(String requestId, String adminEmail, String tier) {
    if (!admins.isAdmin(adminEmail))
      throw new ForbiddenException("Apenas administradores podem aprovar negócios.");
    Map<String, Object> request;
    try {
      request =
          jdbc.queryForMap(
              """
                    SELECT request_id, business_name, owner_email, tier_requested, status
                    FROM business_registrations
                    WHERE request_id = ?
                    FOR UPDATE
                    """,
              requestId);
    } catch (org.springframework.dao.EmptyResultDataAccessException e) {
      throw new NotFoundException("Solicitação não encontrada.");
    }
    if (!"PENDING_APPROVAL".equals(request.get("status"))) {
      throw new ConflictException("A solicitação não está pendente.");
    }

    String tenantId = "tnt_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    String tenantToken = "tk_live_" + HexFormat.of().formatHex(randomBytes(24));
    String hmacSecret = "hmac_sec_" + HexFormat.of().formatHex(randomBytes(32));
    String grantedTier =
        tier == null || tier.isBlank()
            ? String.valueOf(request.get("tier_requested"))
            : tier.trim();
    long now = Instant.now().toEpochMilli();
    long expiresAt = now + 365L * 24 * 60 * 60 * 1000;

    Map<String, Object> credentials =
        Map.of(
            "tenant_token", tenantToken,
            "hmac_signing_secret", hmacSecret,
            "tenant_id", tenantId);
    jdbc.update(
        """
                INSERT INTO business_tenants
                  (tenant_id, request_id, token_hash, credentials_ciphertext, status, expires_at)
                VALUES (?, ?, ?, ?, 'ACTIVE', to_timestamp(? / 1000.0))
                """,
        tenantId,
        requestId,
        sha256Hex(tenantToken),
        encryptCredentials(credentials),
        expiresAt);
    jdbc.update(
        """
                UPDATE business_registrations
                SET status = 'APPROVED', approved_by = ?, approved_at = CURRENT_TIMESTAMP
                WHERE request_id = ?
                """,
        adminEmail.trim().toLowerCase(),
        requestId);

    Map<String, Object> result = new LinkedHashMap<>();
    result.put("protocol", requestId);
    result.put("status", "APPROVED");
    result.put("tenant_id", tenantId);
    result.put("business_name", request.get("business_name"));
    result.put("owner_email", request.get("owner_email"));
    result.put("tier", grantedTier);
    result.put("approved_by", adminEmail.trim().toLowerCase());
    result.put(
        "message",
        "Negócio aprovado. O proprietário autenticado pode baixar o back-conf informando o PIN cadastrado.");
    result.put("token_emitted", false);
    return result;
  }

  @Transactional
  public void reject(String requestId, String adminEmail, String reason) {
    if (!admins.isAdmin(adminEmail))
      throw new ForbiddenException("Apenas administradores podem rejeitar negócios.");
    int changed =
        jdbc.update(
            """
                UPDATE business_registrations
                SET status = 'REJECTED', rejected_by = ?, rejected_at = CURRENT_TIMESTAMP, reject_reason = ?
                WHERE request_id = ? AND status = 'PENDING_APPROVAL'
                """,
            adminEmail.trim().toLowerCase(),
            reason == null || reason.isBlank()
                ? "Solicitação não atende aos requisitos."
                : reason.trim(),
            requestId);
    if (changed == 0) {
      boolean exists =
          Boolean.TRUE.equals(
              jdbc.queryForObject(
                  "SELECT EXISTS(SELECT 1 FROM business_registrations WHERE request_id = ?)",
                  Boolean.class,
                  requestId));
      if (!exists) throw new NotFoundException("Solicitação não encontrada.");
      throw new ConflictException("A solicitação não está pendente.");
    }
  }

  public Map<String, Object> myBusiness(String ownerEmail) {
    String normalizedEmail = ownerEmail.trim().toLowerCase();
    List<Map<String, Object>> rows =
        jdbc.queryForList(
            """
                SELECT r.request_id, r.business_name, r.status, r.submitted_at, t.tenant_id
                FROM business_registrations r
                LEFT JOIN business_tenants t ON t.request_id = r.request_id
                WHERE r.owner_email = ?
                ORDER BY r.submitted_at DESC
                LIMIT 1
                """,
            normalizedEmail);
    if (rows.isEmpty()) return Map.of("status", "NONE");

    Map<String, Object> row = rows.getFirst();
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("status", row.get("status"));
    result.put("business_name", row.get("business_name"));
    result.put("protocol", row.get("request_id"));
    result.put("submitted_at", row.get("submitted_at"));
    result.put("tenant_id", row.get("tenant_id"));
    result.put("back_conf_available", "APPROVED".equals(row.get("status")));
    return result;
  }

  @Transactional(noRollbackFor = InvalidPinException.class)
  public Map<String, Object> issueBackConf(String ownerEmail, String pin) {
    validatePin(pin);
    String normalizedEmail = ownerEmail.trim().toLowerCase();
    jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?))", rs -> {}, normalizedEmail);
    Boolean locked =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                    SELECT 1 FROM tenant_backconf_attempts
                    WHERE owner_email = ? AND locked_until > CURRENT_TIMESTAMP
                )
                """,
            Boolean.class,
            normalizedEmail);
    if (Boolean.TRUE.equals(locked)) {
      throw new TooManyAttemptsException(
          "Muitas tentativas de PIN. Tente novamente após 15 minutos.");
    }
    Map<String, Object> row;
    try {
      row =
          jdbc.queryForMap(
              """
                    SELECT r.request_id, r.business_name, r.owner_email, r.pin_salt, r.pin_hash,
                           r.status, t.tenant_id, t.credentials_ciphertext, t.expires_at
                    FROM business_registrations r
                    JOIN business_tenants t ON t.request_id = r.request_id
                    WHERE r.owner_email = ? AND r.status = 'APPROVED' AND t.status = 'ACTIVE'
                    ORDER BY r.approved_at DESC
                    LIMIT 1
                    """,
              ownerEmail.trim().toLowerCase());
    } catch (org.springframework.dao.EmptyResultDataAccessException e) {
      throw new NotFoundException("Não há negócio aprovado para este usuário.");
    }
    byte[] salt = (byte[]) row.get("pin_salt");
    byte[] expectedHash = (byte[]) row.get("pin_hash");
    if (!MessageDigest.isEqual(expectedHash, derivePinHash(pin, salt))) {
      jdbc.update(
          """
                    INSERT INTO tenant_backconf_attempts (owner_email, failures, locked_until, updated_at)
                    VALUES (?, 1, NULL, CURRENT_TIMESTAMP)
                    ON CONFLICT (owner_email) DO UPDATE SET
                      failures = CASE
                        WHEN tenant_backconf_attempts.updated_at < CURRENT_TIMESTAMP - INTERVAL '15 minutes' THEN 1
                        ELSE tenant_backconf_attempts.failures + 1
                      END,
                      locked_until = CASE
                        WHEN tenant_backconf_attempts.failures + 1 >= 5
                          AND tenant_backconf_attempts.updated_at >= CURRENT_TIMESTAMP - INTERVAL '15 minutes'
                          THEN CURRENT_TIMESTAMP + INTERVAL '15 minutes'
                        WHEN tenant_backconf_attempts.updated_at < CURRENT_TIMESTAMP - INTERVAL '15 minutes'
                          THEN NULL
                        ELSE tenant_backconf_attempts.locked_until
                      END,
                      updated_at = CURRENT_TIMESTAMP
                    """,
          normalizedEmail);
      throw new InvalidPinException("PIN incorreto.");
    }
    jdbc.update("DELETE FROM tenant_backconf_attempts WHERE owner_email = ?", normalizedEmail);
    Map<String, Object> credentials =
        decryptCredentials(String.valueOf(row.get("credentials_ciphertext")));
    String activationCode = generateActivationCode();
    return Map.of(
        "envelope",
        createBackConf(row, credentials, activationCode),
        "activation_code",
        activationCode);
  }

  public TenantAuthentication authenticateTenant(String tenantId, String token) {
    List<Map<String, Object>> rows =
        jdbc.queryForList(
            """
                SELECT t.tenant_id, r.owner_email, t.credentials_ciphertext
                FROM business_tenants t
                JOIN business_registrations r ON r.request_id = t.request_id
                WHERE t.tenant_id = ? AND t.token_hash = ?
                  AND t.status = 'ACTIVE' AND t.expires_at > CURRENT_TIMESTAMP
                  AND r.status = 'APPROVED'
                """,
            tenantId,
            sha256Hex(token));
    if (rows.isEmpty()) return null;
    Map<String, Object> row = rows.getFirst();
    Map<String, Object> credentials =
        decryptCredentials(String.valueOf(row.get("credentials_ciphertext")));
    return new TenantAuthentication(
        String.valueOf(row.get("tenant_id")),
        String.valueOf(row.get("owner_email")),
        String.valueOf(credentials.get("hmac_signing_secret")));
  }

  public boolean consumeNonce(String tenantId, String nonce) {
    jdbc.update("DELETE FROM tenant_request_nonces WHERE expires_at < CURRENT_TIMESTAMP");
    try {
      return jdbc.update(
              """
                    INSERT INTO tenant_request_nonces (tenant_id, nonce, expires_at)
                    VALUES (?, ?, CURRENT_TIMESTAMP + INTERVAL '10 minutes')
                    ON CONFLICT DO NOTHING
                    """,
              tenantId,
              nonce)
          == 1;
    } catch (DuplicateKeyException e) {
      return false;
    }
  }

  private Map<String, Object> createBackConf(
      Map<String, Object> row, Map<String, Object> credentials, String activationCode) {
    try {
      String tenantId = String.valueOf(row.get("tenant_id"));
      long now = Instant.now().getEpochSecond();
      long expiresAt = ((java.sql.Timestamp) row.get("expires_at")).toInstant().getEpochSecond();
      String api = apiEndpoint + "/api/tenant";
      String systemRole =
          jdbc.queryForObject(
              """
                    SELECT COALESCE(
                        (SELECT system_role FROM tenant_stores WHERE tenant_id = ?),
                        'STORE'
                    )
                    """,
              String.class,
              tenantId);
      Map<String, Object> payload = new LinkedHashMap<>();
      payload.put("schema_version", "2.0.0");
      payload.put(
          "tenant",
          Map.of(
              "tenant_id", tenantId,
              "business_name", row.get("business_name"),
              "owner_email", row.get("owner_email"),
              "expires_at", expiresAt,
              "system_role", systemRole));
      payload.put(
          "gateway",
          Map.of(
              "primary_endpoint", api,
              "websocket_endpoint", websocketEndpoint));
      payload.put(
          "credentials",
          Map.of(
              "tenant_token", credentials.get("tenant_token"),
              "hmac_signing_secret", credentials.get("hmac_signing_secret"),
              "auth_scheme", "HMAC-SHA256"));
      payload.put(
          "permissions",
          Map.of(
              "allowed_routes",
              List.of(
                  "/delivery/onboarding",
                  "/delivery/platforms",
                  "/delivery/orders",
                  "/delivery/own-delivery/configuration",
                  "/agents",
                  "/rag/search",
                  "/public-assistant",
                  "/public-assistant/test",
                  "/public-assistant/publish")));

      byte[] salt = randomBytes(32);
      byte[] nonce = randomBytes(NONCE_BYTES);
      byte[] associatedData = ("ALEXBACK:2.0.0:" + tenantId).getBytes(StandardCharsets.UTF_8);
      byte[] ciphertext =
          aesEncrypt(
              derivePinKey(activationCode, salt, PIN_ITERATIONS),
              nonce,
              mapper.writeValueAsBytes(payload),
              associatedData);
      byte[] signedDigest =
          MessageDigest.getInstance("SHA-256")
              .digest(concat(associatedData, salt, nonce, ciphertext));

      byte[] privateDer = pemBytes(Files.readString(signingKeyPath));
      var privateKey =
          KeyFactory.getInstance("Ed25519").generatePrivate(new PKCS8EncodedKeySpec(privateDer));
      Signature signer = Signature.getInstance("Ed25519");
      signer.initSign(privateKey);
      signer.update(signedDigest);

      String publicPem = Files.readString(publicKeyPath);
      Map<String, Object> envelope = new LinkedHashMap<>();
      envelope.put("magic", "ALEXBACK");
      envelope.put("version", "2.0.0");
      envelope.put("tenant_id", tenantId);
      envelope.put("business_name", row.get("business_name"));
      envelope.put("owner_email", row.get("owner_email"));
      envelope.put("created_at", now);
      envelope.put("expires_at", expiresAt);
      envelope.put(
          "kdf",
          Map.of(
              "algorithm",
              "PBKDF2-HMAC-SHA256",
              "iterations",
              PIN_ITERATIONS,
              "salt_b64",
              Base64.getEncoder().encodeToString(salt)));
      envelope.put(
          "cipher",
          Map.of("suite", "AES-256-GCM", "nonce_b64", Base64.getEncoder().encodeToString(nonce)));
      envelope.put("payload_b64", Base64.getEncoder().encodeToString(ciphertext));
      envelope.put(
          "signature",
          Map.of(
              "algorithm",
              "Ed25519",
              "issuer",
              "alex-back-node",
              "public_key_pem",
              publicPem,
              "signature_b64",
              Base64.getEncoder().encodeToString(signer.sign())));
      envelope.put("integrity_sha256", sha256Hex(ciphertext));
      return envelope;
    } catch (Exception e) {
      throw new IllegalStateException(
          "Não foi possível emitir o back-conf. Verifique as chaves Ed25519 do Back-Node.", e);
    }
  }

  private String encryptCredentials(Map<String, Object> credentials) {
    return encryptTenantData("credentials", credentials);
  }

  public String encryptTenantData(String purpose, Map<String, Object> data) {
    try {
      byte[] nonce = randomBytes(NONCE_BYTES);
      byte[] encrypted =
          aesEncrypt(
              new SecretKeySpec(loadCredentialsKey(), "AES"),
              nonce,
              mapper.writeValueAsBytes(data),
              ("AlExGrid:tenant-data:v1:" + purpose).getBytes(StandardCharsets.UTF_8));
      return Base64.getEncoder().encodeToString(concat(nonce, encrypted));
    } catch (Exception e) {
      throw new IllegalStateException("Não foi possível proteger os dados do tenant.", e);
    }
  }

  private Map<String, Object> decryptCredentials(String encoded) {
    try {
      byte[] combined = Base64.getDecoder().decode(encoded);
      if (combined.length <= NONCE_BYTES)
        throw new IllegalArgumentException("Credenciais inválidas.");
      byte[] nonce = java.util.Arrays.copyOfRange(combined, 0, NONCE_BYTES);
      byte[] ciphertext = java.util.Arrays.copyOfRange(combined, NONCE_BYTES, combined.length);
      byte[] plaintext =
          aesDecrypt(
              new SecretKeySpec(loadCredentialsKey(), "AES"),
              nonce,
              ciphertext,
              "AlExGrid:tenant-data:v1:credentials".getBytes(StandardCharsets.UTF_8));
      return mapper.readValue(plaintext, new TypeReference<>() {});
    } catch (Exception e) {
      throw new IllegalStateException("Não foi possível decifrar credenciais do tenant.", e);
    }
  }

  private byte[] loadCredentialsKey() throws Exception {
    byte[] key = Files.readAllBytes(credentialsKeyPath);
    if (key.length != CREDENTIAL_KEY_BYTES) {
      throw new IllegalStateException(
          "A chave de credenciais deve conter exatamente 32 bytes: " + credentialsKeyPath);
    }
    return key;
  }

  private static byte[] derivePinHash(String pin, byte[] salt) {
    return derivePinKey(pin, salt, PIN_ITERATIONS).getEncoded();
  }

  private static SecretKeySpec derivePinKey(String pin, byte[] salt, int iterations) {
    try {
      PBEKeySpec spec = new PBEKeySpec(pin.toCharArray(), salt, iterations, 256);
      try {
        byte[] key =
            SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        return new SecretKeySpec(key, "AES");
      } finally {
        spec.clearPassword();
      }
    } catch (Exception e) {
      throw new IllegalStateException("PBKDF2 indisponível.", e);
    }
  }

  private static byte[] aesEncrypt(SecretKeySpec key, byte[] nonce, byte[] plaintext, byte[] aad)
      throws Exception {
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(128, nonce));
    cipher.updateAAD(aad);
    return cipher.doFinal(plaintext);
  }

  private static byte[] aesDecrypt(SecretKeySpec key, byte[] nonce, byte[] ciphertext, byte[] aad)
      throws Exception {
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, nonce));
    cipher.updateAAD(aad);
    return cipher.doFinal(ciphertext);
  }

  private static byte[] pemBytes(String pem) {
    String body =
        pem.replaceAll("-----BEGIN [^-]+-----", "")
            .replaceAll("-----END [^-]+-----", "")
            .replaceAll("\\s", "");
    return Base64.getDecoder().decode(body);
  }

  private static byte[] concat(byte[]... parts) {
    int length = 0;
    for (byte[] part : parts) length += part.length;
    byte[] result = new byte[length];
    int offset = 0;
    for (byte[] part : parts) {
      System.arraycopy(part, 0, result, offset, part.length);
      offset += part.length;
    }
    return result;
  }

  private static byte[] randomBytes(int size) {
    byte[] bytes = new byte[size];
    RANDOM.nextBytes(bytes);
    return bytes;
  }

  static String generateActivationCode() {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes(32));
  }

  private static String sha256Hex(String value) {
    return sha256Hex(value.getBytes(StandardCharsets.UTF_8));
  }

  private static String sha256Hex(byte[] value) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value));
    } catch (Exception e) {
      throw new IllegalStateException("SHA-256 indisponível.", e);
    }
  }

  private static void validatePin(String pin) {
    if (pin == null || !pin.matches("\\d{6,8}")) {
      throw new IllegalArgumentException("O PIN deve conter de 6 a 8 dígitos.");
    }
  }

  public record TenantAuthentication(String tenantId, String ownerEmail, String hmacSecret) {}

  public static class ConflictException extends RuntimeException {
    public ConflictException(String message) {
      super(message);
    }
  }

  public static class ForbiddenException extends RuntimeException {
    public ForbiddenException(String message) {
      super(message);
    }
  }

  public static class NotFoundException extends RuntimeException {
    public NotFoundException(String message) {
      super(message);
    }
  }

  public static class InvalidPinException extends RuntimeException {
    public InvalidPinException(String message) {
      super(message);
    }
  }

  public static class TooManyAttemptsException extends RuntimeException {
    public TooManyAttemptsException(String message) {
      super(message);
    }
  }
}
