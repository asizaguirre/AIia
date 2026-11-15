package com.alexai.platform.service;

import com.alexai.platform.model.security.PublicMenuAccessKey;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Service for managing Public Menu Access Keys and validating HMAC signatures.
 *
 * Provides:
 * - Key storage and retrieval
 * - HMAC-SHA256 signature validation (constant-time comparison)
 * - Nonce tracking for replay prevention (10-minute window)
 * - Per-key rate limiting (sliding window)
 * - Usage tracking for analytics
 */
@Service
public class PublicMenuAccessKeyService {

    // In-memory stores (replace with DB in production)
    private final Map<String, PublicMenuAccessKey> keysByPublicKey = new ConcurrentHashMap<>();
    private final Map<String, PublicMenuAccessKey> keysByKeyId = new ConcurrentHashMap<>();
    private final Map<String, Map<String, Instant>> nonceStore = new ConcurrentHashMap<>(); // tenantId -> (nonce -> expiresAt)
    private final Map<String, RateLimitBucket> rateLimitStore = new ConcurrentHashMap<>(); // tenantId:publicKey -> bucket

    /**
     * Store a new access key.
     */
    public void saveKey(PublicMenuAccessKey key) {
        keysByPublicKey.put(key.publicKey(), key);
        keysByKeyId.put(key.keyId().toString(), key);
    }

    /**
     * Get key by public key identifier.
     */
    public Optional<PublicMenuAccessKey> getByPublicKey(String publicKey) {
        return Optional.ofNullable(keysByPublicKey.get(publicKey));
    }

    /**
     * Get key by key ID.
     */
    public Optional<PublicMenuAccessKey> getByKeyId(String keyId) {
        return Optional.ofNullable(keysByKeyId.get(keyId));
    }

    /**
     * Validate HMAC-SHA256 signature.
     *
     * Signature format: HMAC-SHA256(hmac_secret, public_key + ":" + timestamp + ":" + nonce + ":" + body)
     *
     * @param key The access key containing the HMAC secret
     * @param timestamp Unix timestamp as string
     * @param nonce Unique nonce
     * @param body Request body as string
     * @param signature Base64-encoded signature from X-Public-Menu-Signature header
     * @return true if signature is valid
     */
    public boolean validateSignature(PublicMenuAccessKey key, String timestamp, String nonce, String body, String signature) {
        try {
            // Build the signing string
            String signingString = key.publicKey() + ":" + timestamp + ":" + nonce + ":" + body;

            // Decode the secret
            byte[] secretBytes = Base64.getDecoder().decode(key.hmacSecret());

            // Compute HMAC-SHA256
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secretBytes, "HmacSHA256"));
            byte[] computedHash = mac.doFinal(signingString.getBytes(StandardCharsets.UTF_8));
            String computedSignature = Base64.getEncoder().encodeToString(computedHash);

            // Constant-time comparison
            return MessageDigest.isEqual(
                    computedSignature.getBytes(StandardCharsets.UTF_8),
                    signature.getBytes(StandardCharsets.UTF_8)
            );
        } catch (Exception e) {
            // Log error in production
            return false;
        }
    }

    /**
     * Check and consume nonce (replay prevention).
     * Nonce is valid for 10 minutes.
     *
     * @return true if nonce was accepted (not previously used), false if already used or expired
     */
    public boolean consumeNonce(String tenantId, String nonce) {
        Instant now = Instant.now();
        Instant expiry = now.plusSeconds(10 * 60); // 10 minutes

        Map<String, Instant> tenantNonces = nonceStore.computeIfAbsent(tenantId, k -> new ConcurrentHashMap<>());

        // Clean expired nonces for this tenant
        tenantNonces.entrySet().removeIf(entry -> entry.getValue().isBefore(now));

        // Check if nonce exists
        if (tenantNonces.containsKey(nonce)) {
            return false; // Already used
        }

        // Store nonce with expiry
        tenantNonces.put(nonce, expiry);
        return true;
    }

    /**
     * Try to acquire rate limit token for a key.
     * Uses sliding window algorithm.
     *
     * @return true if request allowed, false if rate limited
     */
    public boolean tryAcquireRateLimit(String tenantId, String publicKey, int limitPerMinute) {
        String rateLimitKey = tenantId + ":" + publicKey;
        Instant now = Instant.now();
        Instant windowStart = now.minusSeconds(60);

        RateLimitBucket bucket = rateLimitStore.computeIfAbsent(rateLimitKey, k -> new RateLimitBucket());

        synchronized (bucket) {
            // Remove expired timestamps
            bucket.timestamps.removeIf(ts -> ts.isBefore(windowStart));

            if (bucket.timestamps.size() >= limitPerMinute) {
                return false; // Rate limited
            }

            bucket.timestamps.add(now);
            return true;
        }
    }

    /**
     * Get remaining requests in current window.
     */
    public int getRemainingRequests(String tenantId, String publicKey, int limitPerMinute) {
        String rateLimitKey = tenantId + ":" + publicKey;
        Instant windowStart = Instant.now().minusSeconds(60);

        RateLimitBucket bucket = rateLimitStore.get(rateLimitKey);
        if (bucket == null) {
            return limitPerMinute;
        }

        synchronized (bucket) {
            int used = (int) bucket.timestamps.stream().filter(ts -> ts.isAfter(windowStart)).count();
            return Math.max(0, limitPerMinute - used);
        }
    }

    /**
     * Add rate limit headers to response.
     */
    public void addRateLimitHeaders(jakarta.servlet.http.HttpServletResponse response, int limit, int remaining) {
        response.setHeader("X-RateLimit-Limit", String.valueOf(limit));
        response.setHeader("X-RateLimit-Remaining", String.valueOf(remaining));
        response.setHeader("X-RateLimit-Reset", String.valueOf((System.currentTimeMillis() / 1000) + 60));
    }

    /**
     * Record usage for analytics.
     */
    public void recordUsage(String tenantId, UUID keyId) {
        // In production: persist to analytics table
        // For now, just log
        // log.debug("Public menu access: tenant={} keyId={}", tenantId, keyId);
    }

    /**
     * Deactivate a key.
     */
    public void deactivateKey(String publicKey) {
        PublicMenuAccessKey key = keysByPublicKey.get(publicKey);
        if (key != null) {
            PublicMenuAccessKey updated = new PublicMenuAccessKey(
                    key.keyId(), key.tenantId(), key.publicKey(), key.name(),
                    key.hmacSecret(), key.createdAt(), key.expiresAt(),
                    false, key.rateLimitPerMinute(), key.description()
            );
            keysByPublicKey.put(publicKey, updated);
            keysByKeyId.put(key.keyId().toString(), updated);
        }
    }

    /**
     * Rate limit bucket for sliding window.
     */
    private static class RateLimitBucket {
        final java.util.List<Instant> timestamps = new java.util.ArrayList<>();
    }
}