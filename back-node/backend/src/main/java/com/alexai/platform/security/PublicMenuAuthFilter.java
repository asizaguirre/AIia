/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.security;

import com.alexai.platform.model.security.PublicMenuAccessKey;
import com.alexai.platform.security.PublicMenuAuthentication;
import com.alexai.platform.service.PublicMenuAccessKeyService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Authentication filter for public menu endpoints (/api/public/delivery-menu/{slug}/*).
 *
 * Validates HMAC-SHA256 signatures using PublicMenuAccessKey.
 * Isolated from admin API (ApiAuthenticationFilter) and partner webhook authentication.
 *
 * Required headers:
 * - X-Public-Menu-Key: Public key identifier (e.g., "pmk_abc123")
 * - X-Public-Menu-Signature: Base64-encoded HMAC-SHA256 signature
 * - X-Public-Menu-Timestamp: Unix timestamp (seconds)
 * - X-Public-Menu-Nonce: Unique nonce (alphanumeric + underscore + hyphen)
 *
 * Signature format: HMAC-SHA256(hmac_secret, public_key + ":" + timestamp + ":" + nonce + ":" + body)
 *
 * Security features:
 * - Timestamp validation (±5 minutes)
 * - Nonce replay prevention (10-minute window, stored in DB)
 * - Per-key rate limiting (default 100 req/min)
 * - Constant-time signature comparison
 */
@Component
public class PublicMenuAuthFilter extends OncePerRequestFilter {

    public static final String AUTH_ATTRIBUTE = "publicMenuAuth";

    private static final String HEADER_PUBLIC_KEY = "X-Public-Menu-Key";
    private static final String HEADER_SIGNATURE = "X-Public-Menu-Signature";
    private static final String HEADER_TIMESTAMP = "X-Public-Menu-Timestamp";
    private static final String HEADER_NONCE = "X-Public-Menu-Nonce";

    private static final long TIMESTAMP_WINDOW_SECONDS = 300; // 5 minutes
    private static final int MAX_NONCE_LENGTH = 128;
    private static final int MAX_BODY_BYTES = 1_048_576; // 1 MiB

    private final PublicMenuAccessKeyService keyService;

    public PublicMenuAuthFilter(PublicMenuAccessKeyService keyService) {
        this.keyService = keyService;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        String method = request.getMethod();

        // Skip non-API paths and OPTIONS
        if (!path.startsWith("/api/") || "OPTIONS".equals(method)) {
            return true;
        }

        // Allow public media endpoint without auth (images are public by design)
        if ("GET".equals(method) && path.matches("/api/public/delivery-menu/media/[0-9a-fA-F-]{36}")) {
            return true;
        }

        // Apply filter ONLY to public menu endpoints that require authentication
        // These are the endpoints that need HMAC authentication
        if (path.matches("/api/public/delivery-menu/[a-z0-9-]+(/delivery-options|/orders|/agent-chat)?$")) {
            return false; // DO filter these
        }

        // All other paths handled by ApiAuthenticationFilter
        return true;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {

        String path = request.getRequestURI();

        // Extract and validate headers
        String publicKey = request.getHeader(HEADER_PUBLIC_KEY);
        String signature = request.getHeader(HEADER_SIGNATURE);
        String timestampStr = request.getHeader(HEADER_TIMESTAMP);
        String nonce = request.getHeader(HEADER_NONCE);

        if (blank(publicKey) || blank(signature) || blank(timestampStr) || blank(nonce)) {
            unauthorized(response, "Cabeçalhos de autenticação ausentes");
            return;
        }

        if (nonce.length() > MAX_NONCE_LENGTH || !nonce.matches("[A-Za-z0-9_-]+")) {
            unauthorized(response, "Nonce inválido");
            return;
        }

        // Validate timestamp
        long timestamp;
        try {
            timestamp = Long.parseLong(timestampStr);
        } catch (NumberFormatException e) {
            unauthorized(response, "Timestamp inválido");
            return;
        }
        long now = Instant.now().getEpochSecond();
        if (timestamp < now - TIMESTAMP_WINDOW_SECONDS || timestamp > now + TIMESTAMP_WINDOW_SECONDS) {
            unauthorized(response, "Timestamp fora da janela permitida (±5 min)");
            return;
        }

        // Look up key
        var keyOpt = keyService.getByPublicKey(publicKey);
        if (keyOpt.isEmpty()) {
            unauthorized(response, "Chave de acesso inválida");
            return;
        }

        PublicMenuAccessKey key = keyOpt.get();

        // Check key validity
        if (!key.isValid()) {
            unauthorized(response, "Chave de acesso expirada ou inativa");
            return;
        }

        // Read request body (for signature validation)
        byte[] body;
        try {
            body = request.getInputStream().readNBytes(MAX_BODY_BYTES + 1);
            if (body.length > MAX_BODY_BYTES) {
                response.sendError(HttpServletResponse.SC_REQUEST_ENTITY_TOO_LARGE, "Corpo da requisição excede 1 MiB");
                return;
            }
        } catch (IOException e) {
            unauthorized(response, "Erro ao ler corpo da requisição");
            return;
        }
        String bodyText = body.length == 0 ? "" : new String(body, StandardCharsets.UTF_8);

        // Validate HMAC signature
        if (!keyService.validateSignature(key, timestampStr, nonce, bodyText, signature)) {
            unauthorized(response, "Assinatura inválida");
            return;
        }

        // Check and consume nonce (replay prevention)
        if (!keyService.consumeNonce(key.tenantId(), nonce)) {
            unauthorized(response, "Nonce já utilizado ou expirado");
            return;
        }

        // Rate limiting per key
        if (!keyService.tryAcquireRateLimit(key.tenantId(), publicKey, key.rateLimitPerMinute())) {
            keyService.addRateLimitHeaders(response, key.rateLimitPerMinute(), 0);
            response.setStatus(429);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.getWriter().write("{\"message\":\"Rate limit excedido para esta chave de acesso\"}");
            return;
        }

        // Add rate limit headers
        keyService.addRateLimitHeaders(response, key.rateLimitPerMinute(), keyService.getRemainingRequests(key.tenantId(), publicKey, key.rateLimitPerMinute()));

        // Record usage
        keyService.recordUsage(key.tenantId(), key.keyId());

        // Wrap request to allow body re-reading
        HttpServletRequest wrapped = body.length == 0 ? request : new ReplayableRequest(request, body);

        // Set authentication attribute for controllers
        PublicMenuAuthentication auth = new PublicMenuAuthentication(
                key.tenantId(),
                key.keyId(),
                key.publicKey(),
                key.name());
        wrapped.setAttribute(AUTH_ATTRIBUTE, auth);

        chain.doFilter(wrapped, response);
    }

    private boolean blank(String value) {
        return value == null || value.isBlank();
    }

    private void unauthorized(HttpServletResponse response, String message) throws IOException {
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.getWriter().write("{\"message\":\"" + message + "\"}");
    }

    /**
     * Request wrapper to allow body re-reading.
     */
    private static class ReplayableRequest extends HttpServletRequestWrapper {
        private final byte[] body;

        ReplayableRequest(HttpServletRequest request, byte[] body) {
            super(request);
            this.body = body;
        }

        @Override
        public ServletInputStream getInputStream() {
            ByteArrayInputStream input = new ByteArrayInputStream(body);
            return new ServletInputStream() {
                @Override
                public boolean isFinished() { return input.available() == 0; }
                @Override
                public boolean isReady() { return true; }
                @Override
                public void setReadListener(ReadListener readListener) {
                    throw new UnsupportedOperationException("Non-blocking reads not supported");
                }
                @Override
                public int read() { return input.read(); }
            };
        }

        @Override
        public BufferedReader getReader() {
            return new BufferedReader(new InputStreamReader(getInputStream(), StandardCharsets.UTF_8));
        }
    }
}