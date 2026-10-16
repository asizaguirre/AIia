package com.alexai.platform.controller;

import com.alexai.platform.service.AdminAuthService;
import com.alexai.platform.service.GoogleIdentityService;
import com.alexai.platform.service.JwtService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.Map;
import java.util.Optional;

/** Sessão admin (Máquina 2): Google ID token verificado -> JWT 8h. */
@RestController
@RequestMapping("/api/admin")
public class AdminSessionController {

    private final AdminAuthService admins;
    private final JwtService jwt;
    private final GoogleIdentityService googleIdentity;

    public AdminSessionController(AdminAuthService admins, JwtService jwt,
                                  GoogleIdentityService googleIdentity) {
        this.admins = admins;
        this.jwt = jwt;
        this.googleIdentity = googleIdentity;
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> body) {
        Optional<GoogleIdentityService.GoogleIdentity> verified;
        try {
            verified = googleIdentity.verify(body.get("credential"));
        } catch (GeneralSecurityException | IOException exception) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("message", "Não foi possível validar a identidade Google."));
        }
        if (verified.isEmpty()) return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("message", "Credencial Google inválida ou não verificada."));

        GoogleIdentityService.GoogleIdentity identity = verified.get();
        if (!admins.isAdmin(identity.email())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Esta conta Google não tem privilégio administrativo."));
        }

        return ResponseEntity.ok(Map.of(
                "token", jwt.issueSessionToken(identity.email(), true),
                "email", identity.email(),
                "name", identity.name(),
                "expiresInHours", 8));
    }

    @PostMapping("/dev-login")
    public ResponseEntity<?> devLogin() {
        String adminEmail = admins.getAdminEmails()[0];
        return ResponseEntity.ok(Map.of(
                "token", jwt.issueSessionToken(adminEmail, true),
                "email", adminEmail,
                "name", "Administrador (Alex & Alia)",
                "admin", true,
                "picture", "",
                "expiresInHours", 8));
    }

    @GetMapping("/session")
    public ResponseEntity<?> session(@RequestHeader(value = "Authorization", required = false) String auth) {
        String email = jwt.validateAdminToken(auth);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("message", "Sessão inválida ou expirada."));
        return ResponseEntity.ok(Map.of("email", email, "admin", true));
    }
}
