package com.alexai.platform.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class JwtServiceTest {

    private static final String SECRET = "a-production-test-secret-with-32-bytes-minimum";

    @Test
    void issuesAndValidatesUserAndAdminSessions() {
        var admins = new AdminAuthService("admin@example.com");
        var jwt = new JwtService(SECRET, admins);

        String userToken = jwt.issueSessionToken("user@example.com", false);
        String adminToken = jwt.issueSessionToken("admin@example.com", true);

        assertEquals("user@example.com", jwt.authenticate("Bearer " + userToken).email());
        assertEquals(false, jwt.authenticate("Bearer " + userToken).admin());
        assertEquals("admin@example.com", jwt.validateAdminToken("Bearer " + adminToken));
        assertNull(jwt.validateAdminToken("Bearer " + userToken));
        assertNull(jwt.authenticate("Bearer invalid"));
    }

    @Test
    void rejectsWeakSigningSecrets() {
        assertThrows(IllegalStateException.class,
                () -> new JwtService("short-secret", new AdminAuthService("admin@example.com")));
    }

    @Test
    void invalidatesAdminSessionAfterAdminRemoval() {
        var issuer = new JwtService(SECRET, new AdminAuthService("admin@example.com"));
        String token = issuer.issueSessionToken("admin@example.com", true);
        var verifier = new JwtService(SECRET, new AdminAuthService("other@example.com"));

        assertNull(verifier.authenticate("Bearer " + token));
    }
}
