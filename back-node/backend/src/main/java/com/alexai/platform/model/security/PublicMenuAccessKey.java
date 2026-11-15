package com.alexai.platform.model.security;

import java.time.Instant;
import java.util.UUID;

/**
 * Public Menu Access Key for HMAC-SHA256 authentication.
 *
 * Used by external clients (mobile apps, kiosks, partner integrations)
 * to access public delivery menu endpoints without admin credentials.
 *
 * Security features:
 * - HMAC-SHA256 signatures with per-key secrets
 * - Timestamp validation (±5 minutes)
 * - Nonce replay prevention (10-minute window)
 * - Per-key rate limiting (default 100 req/min)
 * - Expiration and revocation support
 */
public record PublicMenuAccessKey(
        UUID keyId,
        String tenantId,
        String publicKey,      // e.g., "pmk_abc123def456"
        String name,           // Human-readable name: "Mobile App", "Kiosk Terminal 1"
        String hmacSecret,     // Base64-encoded secret (never returned in API responses)
        Instant createdAt,
        Instant expiresAt,     // Null = never expires
        boolean active,
        int rateLimitPerMinute, // Default 100
        String description     // Optional description
) {
    /**
     * Check if key is valid for use (active and not expired).
     */
    public boolean isValid() {
        if (!active) {
            return false;
        }
        if (expiresAt != null && expiresAt.isBefore(Instant.now())) {
            return false;
        }
        return true;
    }

    /**
     * Create a builder for fluent construction.
     */
    public static Builder builder() {
        return new Builder();
    }

    public static class Builder {
        private UUID keyId = UUID.randomUUID();
        private String tenantId;
        private String publicKey;
        private String name;
        private String hmacSecret;
        private Instant createdAt = Instant.now();
        private Instant expiresAt;
        private boolean active = true;
        private int rateLimitPerMinute = 100;
        private String description;

        public Builder keyId(UUID keyId) { this.keyId = keyId; return this; }
        public Builder tenantId(String tenantId) { this.tenantId = tenantId; return this; }
        public Builder publicKey(String publicKey) { this.publicKey = publicKey; return this; }
        public Builder name(String name) { this.name = name; return this; }
        public Builder hmacSecret(String hmacSecret) { this.hmacSecret = hmacSecret; return this; }
        public Builder createdAt(Instant createdAt) { this.createdAt = createdAt; return this; }
        public Builder expiresAt(Instant expiresAt) { this.expiresAt = expiresAt; return this; }
        public Builder active(boolean active) { this.active = active; return this; }
        public Builder rateLimitPerMinute(int rateLimitPerMinute) { this.rateLimitPerMinute = rateLimitPerMinute; return this; }
        public Builder description(String description) { this.description = description; return this; }

        public PublicMenuAccessKey build() {
            return new PublicMenuAccessKey(keyId, tenantId, publicKey, name, hmacSecret, createdAt, expiresAt, active, rateLimitPerMinute, description);
        }
    }
}