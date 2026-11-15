/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.security;

import java.time.Instant;
import java.util.UUID;

/**
 * Authentication context for public menu requests.
 * Set by PublicMenuAuthFilter on successful HMAC validation.
 */
public record PublicMenuAuthentication(
        String tenantId,
        UUID keyId,
        String publicKey,
        String keyName
) {
    /**
     * Check if this is a valid authentication context.
     */
    public boolean isValid() {
        return tenantId != null && !tenantId.isBlank() && keyId != null;
    }
}