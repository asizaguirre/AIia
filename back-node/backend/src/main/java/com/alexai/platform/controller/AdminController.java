package com.alexai.platform.controller;

import com.alexai.platform.service.AdminAuthService;
import com.alexai.platform.service.GoogleIdentityService;
import com.alexai.platform.service.JwtService;
import com.alexai.platform.service.UserAccessService;
import com.alexai.platform.security.ApiAuthenticationFilter;
import com.alexai.platform.security.AuthenticatedUser;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api")
public class AdminController {

    private final AdminAuthService adminAuthService;
    private final UserAccessService userAccessService;
    private final GoogleIdentityService googleIdentity;
    private final JwtService jwt;
    private final String googleClientId;
    private final Path backNodePublicKeyPath;

    public AdminController(AdminAuthService adminAuthService, UserAccessService userAccessService,
                           GoogleIdentityService googleIdentity, JwtService jwt,
                           @Value("${alex.google-client-id}") String googleClientId,
                           @Value("${alex.back-node-public-key-file:/app/keys/back_node_ed25519.pub}") String publicKeyPath) {
        this.adminAuthService = adminAuthService;
        this.userAccessService = userAccessService;
        this.googleIdentity = googleIdentity;
        this.jwt = jwt;
        this.googleClientId = googleClientId;
        this.backNodePublicKeyPath = Path.of(publicKeyPath);
    }

    @GetMapping("/auth/config")
    public Map<String, Object> getAuthConfig() throws IOException {
        return Map.of(
            "googleClientId", googleClientId,
            "backNodeSigningPublicKey", Files.readString(backNodePublicKeyPath),
            "platformVersion", "2.0.0",
            "authMode", "GOOGLE_VERIFIED"
        );
    }

    @PostMapping("/access/verify")
    public ResponseEntity<?> verifyAccess(@RequestBody Map<String, String> body) {
        Optional<GoogleIdentityService.GoogleIdentity> verified;
        try {
            verified = googleIdentity.verify(body.get("credential"));
        } catch (GeneralSecurityException | IOException exception) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("message", "Não foi possível validar a identidade Google."));
        }
        if (verified.isEmpty()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "Credencial Google inválida ou não verificada."));
        }

        GoogleIdentityService.GoogleIdentity identity = verified.get();
        String email = identity.email();
        String name = identity.name();
        boolean admin = adminAuthService.isAdmin(email);
        boolean allowed = admin || userAccessService.isAllowed(email);

        boolean requestCreated = false;
        if (!allowed) {
            requestCreated = userAccessService.addAccessRequest(email, name);
        }

        Map<String, Object> result = new HashMap<>();
        result.put("authorized", allowed);
        result.put("admin", admin);
        result.put("email", email);
        result.put("name", name.isBlank() ? email : name);
        result.put("picture", identity.picture());
        result.put("requestRegistered", requestCreated || !allowed);
        result.put("identityVerified", true);
        result.put("token", jwt.issueSessionToken(email, admin));
        return ResponseEntity.ok(result);
    }

    @PostMapping("/access/request")
    public ResponseEntity<?> requestAccess(@RequestBody Map<String, String> body,
            @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
        String email = user.email();
        String name = body.getOrDefault("name", "").trim();
        boolean created = userAccessService.addAccessRequest(email, name);
        return ResponseEntity.ok(Map.of("registered", created, "message", "Pedido de acesso registrado com sucesso."));
    }

    @GetMapping("/auth/session")
    public Map<String, Object> session(
            @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
        return Map.of("email", user.email(), "admin", user.admin());
    }

    @GetMapping("/admin/users")
    public ResponseEntity<?> listUsers(@RequestParam String adminEmail) {
        if (!adminAuthService.isAdmin(adminEmail)) return denied();
        return ResponseEntity.ok(userAccessService.readUsers());
    }

    @PostMapping("/admin/users")
    public ResponseEntity<?> addUser(@RequestParam String adminEmail, @RequestBody Map<String, String> body) {
        if (!adminAuthService.isAdmin(adminEmail)) return denied();
        String email = body.getOrDefault("email", "").trim().toLowerCase();
        String name = body.getOrDefault("name", "").trim();
        if (email.isBlank() || !email.contains("@")) {
            return ResponseEntity.badRequest().body(Map.of("message", "Informe um e-mail válido."));
        }

        List<Map<String, Object>> users = userAccessService.readUsers();
        boolean alreadyExists = users.stream().anyMatch(user -> email.equalsIgnoreCase(String.valueOf(user.get("email"))));
        if (alreadyExists) return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", "Este usuário já está cadastrado."));

        Map<String, Object> user = new HashMap<>();
        user.put("id", String.valueOf(System.currentTimeMillis()));
        user.put("email", email);
        user.put("name", name.isBlank() ? email : name);
        user.put("createdAt", System.currentTimeMillis());
        users.add(user);
        try {
            userAccessService.writeUsers(users);
            return ResponseEntity.status(HttpStatus.CREATED).body(user);
        } catch (IOException exception) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("message", "Não foi possível salvar o usuário."));
        }
    }

    @DeleteMapping("/admin/users/{id}")
    public ResponseEntity<?> removeUser(@PathVariable String id, @RequestParam String adminEmail) {
        if (!adminAuthService.isAdmin(adminEmail)) return denied();
        List<Map<String, Object>> users = userAccessService.readUsers();
        Optional<Map<String, Object>> match =
                users.stream().filter(user -> id.equals(String.valueOf(user.get("id")))).findFirst();
        if (match.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        String email = String.valueOf(match.get().get("email"));
        if (adminAuthService.isAdmin(email)) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("message", "Administradores configurados em ADMIN_EMAILS não podem ser revogados por esta tela."));
        }
        users.remove(match.get());
        try {
            userAccessService.writeUsers(users);
            return ResponseEntity.noContent().build();
        } catch (IOException exception) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("message", "Não foi possível remover o usuário."));
        }
    }

    @GetMapping("/admin/requests")
    public ResponseEntity<?> listRequests(@RequestParam String adminEmail) {
        if (!adminAuthService.isAdmin(adminEmail)) return denied();
        return ResponseEntity.ok(userAccessService.readRequests());
    }

    @PostMapping("/admin/requests/{id}/approve")
    public ResponseEntity<?> approveRequest(@PathVariable String id, @RequestParam String adminEmail) {
        if (!adminAuthService.isAdmin(adminEmail)) return denied();
        try {
            Map<String, Object> user = userAccessService.approveRequest(id);
            if (user == null) {
                return ResponseEntity.notFound().build();
            }
            return ResponseEntity.ok(user);
        } catch (IOException exception) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("message", "Erro ao aprovar pedido de acesso."));
        }
    }

    @PostMapping("/admin/requests/{id}/reject")
    public ResponseEntity<?> rejectRequest(@PathVariable String id, @RequestParam String adminEmail) {
        if (!adminAuthService.isAdmin(adminEmail)) return denied();
        try {
            boolean removed = userAccessService.rejectRequest(id);
            if (!removed) {
                return ResponseEntity.notFound().build();
            }
            return ResponseEntity.noContent().build();
        } catch (IOException exception) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("message", "Erro ao recusar pedido de acesso."));
        }
    }

    @DeleteMapping("/admin/requests/{id}")
    public ResponseEntity<?> deleteRequest(@PathVariable String id, @RequestParam String adminEmail) {
        return rejectRequest(id, adminEmail);
    }

    private ResponseEntity<Map<String, String>> denied() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("message", "Apenas administradores podem gerenciar usuários e pedidos de acesso."));
    }
}
