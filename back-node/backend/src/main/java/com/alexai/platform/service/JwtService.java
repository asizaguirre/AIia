package com.alexai.platform.service;

import com.alexai.platform.security.AuthenticatedUser;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.Map;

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
            var claims = Jwts.parser().verifyWith(key).build()
                    .parseSignedClaims(bearer.substring(7).trim())
                    .getPayload();
            String email = claims.getSubject();
            boolean admin = Boolean.TRUE.equals(claims.get("admin", Boolean.class));
            if (email == null || email.isBlank() || (admin && !admins.isAdmin(email))) return null;
            return new AuthenticatedUser(email.trim().toLowerCase(), admin);
        } catch (JwtException | IllegalArgumentException ex) {
            return null;
        }
    }

    public String validateAdminToken(String bearer) {
        AuthenticatedUser user = authenticate(bearer);
        return user != null && user.admin() ? user.email() : null;
    }
}
