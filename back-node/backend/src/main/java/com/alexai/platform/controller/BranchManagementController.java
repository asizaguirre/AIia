/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.controller;

import com.alexai.platform.security.ApiAuthenticationFilter;
import com.alexai.platform.security.AuthenticatedUser;
import com.alexai.platform.security.StorePermissionService;
import com.alexai.platform.service.AdminAuthService;
import com.alexai.platform.service.BranchLogisticsService;
import com.alexai.platform.service.EmailAuthService;
import com.alexai.platform.service.JwtService;
import com.alexai.platform.service.TenantProvisioningService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class BranchManagementController {

    private final JdbcTemplate jdbc;
    private final TenantProvisioningService tenants;
    private final BranchLogisticsService branchLogistics;
    private final EmailAuthService emailAuth;
    private final JwtService jwt;
    private final StorePermissionService storePermission;
    private final AdminAuthService admins;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder(12);

    public BranchManagementController(JdbcTemplate jdbc,
                                      TenantProvisioningService tenants,
                                      BranchLogisticsService branchLogistics,
                                      EmailAuthService emailAuth,
                                      JwtService jwt,
                                      StorePermissionService storePermission,
                                      AdminAuthService admins) {
        this.jdbc = jdbc;
        this.tenants = tenants;
        this.branchLogistics = branchLogistics;
        this.emailAuth = emailAuth;
        this.jwt = jwt;
        this.storePermission = storePermission;
        this.admins = admins;
    }

    // ============================================================
    // ADMIN: Branch CRUD Operations
    // ============================================================

    /**
     * List all branches for a tenant (admin only)
     */
    @GetMapping("/admin/branches")
    public ResponseEntity<?> listBranches(
            @RequestParam String adminEmail) {
        if (!admins.isAdmin(adminEmail)) {
            return forbidden();
        }

        String tenantId = getTenantIdForAdmin(adminEmail);
        if (tenantId == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Tenant não encontrado para este administrador."));
        }

        List<Map<String, Object>> branches = jdbc.query(
                """
                SELECT b.branch_id, b.name, b.slug, b.title, b.description,
                       b.pickup_address, b.pickup_neighborhood, b.pickup_city,
                       b.pickup_state, b.pickup_cep, b.pickup_notes,
                       b.business_segment, b.business_segment_other,
                       b.specialties, b.key_ingredients, b.target_audience,
                       b.target_ticket, b.target_margin, b.business_tone,
                       b.market_focus, b.inherit_matriz_segment,
                       b.is_active, b.demo_data_generated, b.demo_generated_at,
                       b.created_at, b.updated_at,
                       (SELECT COUNT(*) FROM branch_users bu WHERE bu.branch_id = b.branch_id AND bu.is_active = TRUE) AS active_users,
                       (SELECT COUNT(*) FROM branch_activation_pins ap WHERE ap.store_id IN (SELECT store_id FROM tenant_stores WHERE tenant_id = b.tenant_id) AND ap.branch_slug = b.slug AND ap.status = 'GENERATED') AS pending_pins
                FROM tenant_delivery_branches b
                WHERE b.tenant_id = ?
                ORDER BY b.name
                """,
                (rs, rowNum) -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("branchId", rs.getObject("branch_id", UUID.class).toString());
                    map.put("name", rs.getString("name"));
                    map.put("slug", rs.getString("slug"));
                    map.put("title", rs.getString("title"));
                    map.put("description", rs.getString("description"));
                    map.put("pickupAddress", rs.getString("pickup_address"));
                    map.put("pickupNeighborhood", rs.getString("pickup_neighborhood"));
                    map.put("pickupCity", rs.getString("pickup_city"));
                    map.put("pickupState", rs.getString("pickup_state"));
                    map.put("pickupCep", rs.getString("pickup_cep"));
                    map.put("pickupNotes", rs.getString("pickup_notes"));
                    map.put("businessSegment", rs.getString("business_segment"));
                    map.put("businessSegmentOther", rs.getString("business_segment_other"));
                    map.put("specialties", rs.getString("specialties"));
                    map.put("keyIngredients", rs.getString("key_ingredients"));
                    map.put("targetAudience", rs.getString("target_audience"));
                    map.put("targetTicket", rs.getBigDecimal("target_ticket"));
                    map.put("targetMargin", rs.getBigDecimal("target_margin"));
                    map.put("businessTone", rs.getString("business_tone"));
                    map.put("marketFocus", rs.getString("market_focus"));
                    map.put("inheritMatrizSegment", rs.getBoolean("inherit_matriz_segment"));
                    map.put("isActive", rs.getBoolean("is_active"));
                    map.put("demoDataGenerated", rs.getBoolean("demo_data_generated"));
                    map.put("demoGeneratedAt", rs.getTimestamp("demo_generated_at"));
                    map.put("createdAt", rs.getTimestamp("created_at"));
                    map.put("updatedAt", rs.getTimestamp("updated_at"));
                    map.put("activeUsers", rs.getInt("active_users"));
                    map.put("pendingPins", rs.getInt("pending_pins"));
                    return map;
                },
                tenantId);

        return ResponseEntity.ok(branches);
    }

    /**
     * Get branch details (admin or branch user with access)
     */
    @GetMapping("/admin/branches/{branchId}")
    public ResponseEntity<?> getBranch(
            @PathVariable UUID branchId,
            @RequestParam(required = false) String adminEmail,
            @RequestAttribute(value = ApiAuthenticationFilter.BRANCH_USER_ATTRIBUTE, required = false) EmailAuthService.AuthenticatedBranchUser branchUser) {

        String tenantId;
        if (adminEmail != null && !adminEmail.isBlank()) {
            if (!admins.isAdmin(adminEmail)) return forbidden();
            tenantId = getTenantIdForAdmin(adminEmail);
        } else if (branchUser != null) {
            if (!storePermission.isBranchUserAuthorized(branchUser, branchId)) {
                return forbidden();
            }
            tenantId = branchUser.tenantId();
        } else {
            return forbidden();
        }

        Map<String, Object> branch = jdbc.queryForObject(
                """
                SELECT b.branch_id, b.tenant_id, b.name, b.slug, b.title, b.description,
                       b.pickup_address, b.pickup_neighborhood, b.pickup_city,
                       b.pickup_state, b.pickup_cep, b.pickup_notes,
                       b.business_segment, b.business_segment_other,
                       b.specialties, b.key_ingredients, b.target_audience,
                       b.target_ticket, b.target_margin, b.business_tone,
                       b.market_focus, b.inherit_matriz_segment,
                       b.is_active, b.demo_data_generated, b.demo_generated_at,
                       b.created_at, b.updated_at
                FROM tenant_delivery_branches b
                WHERE b.branch_id = ? AND b.tenant_id = ?
                """,
                (rs, rowNum) -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("branchId", rs.getObject("branch_id", UUID.class).toString());
                    map.put("tenantId", rs.getString("tenant_id"));
                    map.put("name", rs.getString("name"));
                    map.put("slug", rs.getString("slug"));
                    map.put("title", rs.getString("title"));
                    map.put("description", rs.getString("description"));
                    map.put("pickupAddress", rs.getString("pickup_address"));
                    map.put("pickupNeighborhood", rs.getString("pickup_neighborhood"));
                    map.put("pickupCity", rs.getString("pickup_city"));
                    map.put("pickupState", rs.getString("pickup_state"));
                    map.put("pickupCep", rs.getString("pickup_cep"));
                    map.put("pickupNotes", rs.getString("pickup_notes"));
                    map.put("businessSegment", rs.getString("business_segment"));
                    map.put("businessSegmentOther", rs.getString("business_segment_other"));
                    map.put("specialties", rs.getString("specialties"));
                    map.put("keyIngredients", rs.getString("key_ingredients"));
                    map.put("targetAudience", rs.getString("target_audience"));
                    map.put("targetTicket", rs.getBigDecimal("target_ticket"));
                    map.put("targetMargin", rs.getBigDecimal("target_margin"));
                    map.put("businessTone", rs.getString("business_tone"));
                    map.put("marketFocus", rs.getString("market_focus"));
                    map.put("inheritMatrizSegment", rs.getBoolean("inherit_matriz_segment"));
                    map.put("isActive", rs.getBoolean("is_active"));
                    map.put("demoDataGenerated", rs.getBoolean("demo_data_generated"));
                    map.put("demoGeneratedAt", rs.getTimestamp("demo_generated_at"));
                    map.put("createdAt", rs.getTimestamp("created_at"));
                    map.put("updatedAt", rs.getTimestamp("updated_at"));
                    return map;
                },
                branchId, tenantId);

        if (branch == null) {
            return ResponseEntity.notFound().build();
        }

        return ResponseEntity.ok(branch);
    }

    /**
     * Update branch (admin only)
     */
    @PutMapping("/admin/branches/{branchId}")
    public ResponseEntity<?> updateBranch(
            @PathVariable UUID branchId,
            @RequestParam String adminEmail,
            @RequestBody Map<String, Object> body) {

        if (!admins.isAdmin(adminEmail)) return forbidden();
        String tenantId = getTenantIdForAdmin(adminEmail);
        if (tenantId == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Tenant não encontrado para este administrador."));
        }

        // Validate branch exists and belongs to tenant
        Boolean exists = jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM tenant_delivery_branches WHERE branch_id = ? AND tenant_id = ?)",
                Boolean.class, branchId, tenantId);
        if (!Boolean.TRUE.equals(exists)) {
            return ResponseEntity.notFound().build();
        }

        // Check slug uniqueness if provided
        String slug = (String) body.get("slug");
        if (slug != null && !slug.isBlank()) {
            Boolean slugInUse = jdbc.queryForObject(
                    """
                    SELECT EXISTS (
                        SELECT 1 FROM tenant_delivery_branches
                        WHERE slug = ? AND tenant_id = ? AND branch_id != ?
                    )
                    """,
                    Boolean.class, slug, tenantId, branchId);
            if (Boolean.TRUE.equals(slugInUse)) {
                return ResponseEntity.status(HttpStatus.CONFLICT)
                        .body(Map.of("message", "Este slug já está em uso por outra filial."));
            }
        }

        // Build dynamic update
        StringBuilder sql = new StringBuilder("UPDATE tenant_delivery_branches SET ");
        List<Object> params = new ArrayList<>();
        List<String> fields = Arrays.asList(
                "name", "slug", "title", "description",
                "pickup_address", "pickup_neighborhood", "pickup_city",
                "pickup_state", "pickup_cep", "pickup_notes",
                "business_segment", "business_segment_other",
                "specialties", "key_ingredients", "target_audience",
                "target_ticket", "target_margin", "business_tone",
                "market_focus", "inherit_matriz_segment", "is_active");

        for (String field : fields) {
            if (body.containsKey(field)) {
                sql.append(field).append(" = ?, ");
                params.add(body.get(field));
            }
        }

        if (params.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("message", "Nenhum campo para atualizar."));
        }

        sql.append("updated_at = CURRENT_TIMESTAMP WHERE branch_id = ? AND tenant_id = ?");
        params.add(branchId);
        params.add(tenantId);

        jdbc.update(sql.toString(), params.toArray());

        return getBranch(branchId, adminEmail, null);
    }

    /**
     * Delete branch (admin only) - soft delete by setting is_active = false
     */
    @DeleteMapping("/admin/branches/{branchId}")
    public ResponseEntity<?> deleteBranch(
            @PathVariable UUID branchId,
            @RequestParam String adminEmail) {

        if (!admins.isAdmin(adminEmail)) return forbidden();
        String tenantId = getTenantIdForAdmin(adminEmail);
        if (tenantId == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Tenant não encontrado para este administrador."));
        }

        // Check if branch exists
        Boolean exists = jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM tenant_delivery_branches WHERE branch_id = ? AND tenant_id = ?)",
                Boolean.class, branchId, tenantId);
        if (!Boolean.TRUE.equals(exists)) {
            return ResponseEntity.notFound().build();
        }

        // Check if branch has active users
        Integer activeUsers = jdbc.queryForObject(
                "SELECT COUNT(*) FROM branch_users WHERE branch_id = ? AND is_active = TRUE",
                Integer.class, branchId);
        if (activeUsers != null && activeUsers > 0) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("message", "Não é possível excluir: existem " + activeUsers + " usuário(s) ativo(s) nesta filial. Desative os usuários primeiro."));
        }

        // Check if branch has active orders
        Integer activeOrders = jdbc.queryForObject(
                "SELECT COUNT(*) FROM tenant_delivery_orders WHERE branch_id = ? AND status NOT IN ('ENTREGUE', 'CANCELADO', 'RECUSADO')",
                Integer.class, branchId);
        if (activeOrders != null && activeOrders > 0) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("message", "Não é possível excluir: existem " + activeOrders + " pedido(s) em andamento nesta filial."));
        }

        // Soft delete - set is_active = false
        jdbc.update(
                "UPDATE tenant_delivery_branches SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP WHERE branch_id = ? AND tenant_id = ?",
                branchId, tenantId);

        return ResponseEntity.noContent().build();
    }

    // ============================================================
    // ADMIN: Branch User Management
    // ============================================================

    /**
     * List branch users (admin only)
     */
    @GetMapping("/admin/branches/{branchId}/users")
    public ResponseEntity<?> listBranchUsers(
            @PathVariable UUID branchId,
            @RequestParam String adminEmail) {

        if (!admins.isAdmin(adminEmail)) return forbidden();
        String tenantId = getTenantIdForAdmin(adminEmail);
        if (tenantId == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Tenant não encontrado para este administrador."));
        }

        List<Map<String, Object>> users = jdbc.query(
                """
                SELECT u.user_id, u.email, u.role, u.is_active, u.last_login_at,
                       u.created_at, u.updated_at
                FROM branch_users u
                WHERE u.branch_id = ? AND u.tenant_id = ?
                ORDER BY u.created_at DESC
                """,
                (rs, rowNum) -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("userId", rs.getObject("user_id", UUID.class).toString());
                    map.put("email", rs.getString("email"));
                    map.put("role", rs.getString("role"));
                    map.put("isActive", rs.getBoolean("is_active"));
                    map.put("lastLoginAt", rs.getTimestamp("last_login_at"));
                    map.put("createdAt", rs.getTimestamp("created_at"));
                    map.put("updatedAt", rs.getTimestamp("updated_at"));
                    return map;
                },
                branchId, tenantId);

        return ResponseEntity.ok(users);
    }

    /**
     * Register new branch user (admin only)
     */
    @PostMapping("/admin/branches/{branchId}/users")
    public ResponseEntity<?> registerBranchUser(
            @PathVariable UUID branchId,
            @RequestParam String adminEmail,
            @RequestBody Map<String, String> body) {

        if (!admins.isAdmin(adminEmail)) return forbidden();
        String tenantId = getTenantIdForAdmin(adminEmail);
        if (tenantId == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Tenant não encontrado para este administrador."));
        }

        String email = body.getOrDefault("email", "").trim().toLowerCase();
        String password = body.getOrDefault("password", "");
        String role = body.getOrDefault("role", "BRANCH_MANAGER");

        if (email.isBlank() || !email.contains("@")) {
            return ResponseEntity.badRequest()
                    .body(Map.of("message", "E-mail inválido."));
        }
        if (password.isBlank() || password.length() < 8) {
            return ResponseEntity.badRequest()
                    .body(Map.of("message", "Senha deve ter pelo menos 8 caracteres."));
        }
        if (!Set.of("BRANCH_MANAGER", "BRANCH_STAFF").contains(role)) {
            return ResponseEntity.badRequest()
                    .body(Map.of("message", "Role inválido. Use BRANCH_MANAGER ou BRANCH_STAFF."));
        }

        // Check if branch exists and belongs to tenant
        Boolean branchExists = jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM tenant_delivery_branches WHERE branch_id = ? AND tenant_id = ? AND is_active = TRUE)",
                Boolean.class, branchId, tenantId);
        if (!Boolean.TRUE.equals(branchExists)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Filial não encontrada ou inativa."));
        }

        // Check if email already exists
        Boolean emailExists = jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM branch_users WHERE email = ?)",
                Boolean.class, email);
        if (Boolean.TRUE.equals(emailExists)) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("message", "Este e-mail já está cadastrado."));
        }

        // Create user
        UUID userId = UUID.randomUUID();
        String passwordHash = passwordEncoder.encode(password);
        String salt = UUID.randomUUID().toString(); // Not used with BCrypt but kept for schema compatibility
        int iterations = 600000;

        jdbc.update(
                """
                INSERT INTO branch_users
                (user_id, tenant_id, branch_id, email, password_hash, salt, iterations, role)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                userId, tenantId, branchId, email, passwordHash, salt, iterations, role);

        // Initialize gamification state
        jdbc.update(
                """
                INSERT INTO user_gamification (user_id, tenant_id, branch_id, total_xp, current_level, current_streak, longest_streak)
                VALUES (?, ?, ?, 0, 1, 0, 0)
                """,
                userId, tenantId, branchId);

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("userId", userId.toString());
        response.put("email", email);
        response.put("role", role);
        response.put("isActive", true);
        response.put("message", "Usuário da filial criado com sucesso.");

        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    /**
     * Deactivate branch user (admin only)
     */
    @DeleteMapping("/admin/branches/{branchId}/users/{userId}")
    public ResponseEntity<?> deactivateBranchUser(
            @PathVariable UUID branchId,
            @PathVariable UUID userId,
            @RequestParam String adminEmail) {

        if (!admins.isAdmin(adminEmail)) return forbidden();
        String tenantId = getTenantIdForAdmin(adminEmail);

        int updated = jdbc.update(
                "UPDATE branch_users SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND branch_id = ? AND tenant_id = ?",
                userId, branchId, tenantId);

        if (updated == 0) {
            return ResponseEntity.notFound().build();
        }

        return ResponseEntity.noContent().build();
    }

    /**
     * Request password reset for branch user (admin can trigger, or user self-service)
     */
    @PostMapping("/admin/branches/{branchId}/users/{userId}/reset-password")
    public ResponseEntity<?> requestPasswordReset(
            @PathVariable UUID branchId,
            @PathVariable UUID userId,
            @RequestParam(required = false) String adminEmail,
            @RequestBody(required = false) Map<String, String> body) {

        String tenantId;
        if (adminEmail != null && !adminEmail.isBlank()) {
            if (!admins.isAdmin(adminEmail)) return forbidden();
            tenantId = getTenantIdForAdmin(adminEmail);
        } else if (body != null && body.containsKey("email")) {
            // Self-service: verify email matches user
            String email = body.get("email").trim().toLowerCase();
            String userEmail = jdbc.queryForObject(
                    "SELECT email FROM branch_users WHERE user_id = ? AND branch_id = ?",
                    String.class, userId, branchId);
            if (userEmail == null || !userEmail.equalsIgnoreCase(email)) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN)
                        .body(Map.of("message", "E-mail não confere com o usuário."));
            }
            tenantId = jdbc.queryForObject(
                    "SELECT tenant_id FROM branch_users WHERE user_id = ?", String.class, userId);
        } else {
            return forbidden();
        }

        // Check user exists and is active
        Boolean userExists = jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM branch_users WHERE user_id = ? AND branch_id = ? AND tenant_id = ? AND is_active = TRUE)",
                Boolean.class, userId, branchId, tenantId);
        if (!Boolean.TRUE.equals(userExists)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Usuário não encontrado ou inativo."));
        }

        // Generate reset token
        String resetToken = UUID.randomUUID().toString();
        String tokenHash = passwordEncoder.encode(resetToken);
        Instant expiresAt = Instant.now().plus(24, ChronoUnit.HOURS);

        jdbc.update(
                """
                INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
                VALUES (?, ?, ?)
                ON CONFLICT (user_id) DO UPDATE SET
                    token_hash = EXCLUDED.token_hash,
                    expires_at = EXCLUDED.expires_at,
                    created_at = CURRENT_TIMESTAMP
                """,
                userId, tokenHash, expiresAt);

        // In a real implementation, send email with reset link
        // For now, return the token for demo purposes
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("message", "Token de redefinição gerado. Em produção, seria enviado por e-mail.");
        response.put("resetToken", resetToken); // Remove in production!
        response.put("expiresAt", expiresAt.toString());

        return ResponseEntity.ok(response);
    }

    // ============================================================
    // PUBLIC: Password Reset (Self-Service)
    // ============================================================

    /**
     * Request password reset by email (public endpoint)
     */
    @PostMapping("/auth/email/forgot-password")
    public ResponseEntity<?> forgotPassword(@RequestBody Map<String, String> body) {
        String email = body.getOrDefault("email", "").trim().toLowerCase();

        if (email.isBlank() || !email.contains("@")) {
            return ResponseEntity.badRequest()
                    .body(Map.of("success", false, "message", "E-mail inválido."));
        }

        // Find user by email
        Map<String, Object> user = jdbc.queryForObject(
                """
                SELECT u.user_id, u.branch_id, u.tenant_id, b.name AS branch_name
                FROM branch_users u
                JOIN tenant_delivery_branches b ON b.branch_id = u.branch_id
                WHERE LOWER(u.email) = LOWER(?) AND u.is_active = TRUE AND b.is_active = TRUE
                """,
                (rs, rowNum) -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("userId", rs.getObject("user_id", UUID.class).toString());
                    map.put("branchId", rs.getObject("branch_id", UUID.class).toString());
                    map.put("tenantId", rs.getString("tenant_id"));
                    map.put("branchName", rs.getString("branch_name"));
                    return map;
                },
                email);

        if (user == null) {
            // Don't reveal if email exists
            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "message", "Se o e-mail estiver cadastrado, um link de redefinição será enviado."));
        }

        UUID userId = UUID.fromString((String) user.get("userId"));

        // Generate reset token
        String resetToken = UUID.randomUUID().toString();
        String tokenHash = passwordEncoder.encode(resetToken);
        Instant expiresAt = Instant.now().plus(24, ChronoUnit.HOURS);

        jdbc.update(
                """
                INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
                VALUES (?, ?, ?)
                ON CONFLICT (user_id) DO UPDATE SET
                    token_hash = EXCLUDED.token_hash,
                    expires_at = EXCLUDED.expires_at,
                    created_at = CURRENT_TIMESTAMP
                """,
                userId, tokenHash, expiresAt);

        // In production, send email with reset link containing the token
        // For now, return success (token would be in email)
        return ResponseEntity.ok(Map.of(
                "success", true,
                "message", "Se o e-mail estiver cadastrado, um link de redefinição será enviado."));
    }

    /**
     * Reset password with token (public endpoint)
     */
    @PostMapping("/auth/email/reset-password")
    public ResponseEntity<?> resetPassword(@RequestBody Map<String, String> body) {
        String resetToken = body.getOrDefault("resetToken", "").trim();
        String newPassword = body.getOrDefault("newPassword", "");

        if (resetToken.isBlank()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("success", false, "message", "Token de redefinição é obrigatório."));
        }
        if (newPassword.isBlank() || newPassword.length() < 8) {
            return ResponseEntity.badRequest()
                    .body(Map.of("success", false, "message", "Nova senha deve ter pelo menos 8 caracteres."));
        }

        // Find token
        Map<String, Object> tokenData = jdbc.queryForObject(
                """
                SELECT prt.user_id, prt.expires_at
                FROM password_reset_tokens prt
                JOIN branch_users u ON u.user_id = prt.user_id AND u.is_active = TRUE
                WHERE prt.expires_at > CURRENT_TIMESTAMP
                """,
                (rs, rowNum) -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("userId", rs.getObject("user_id", UUID.class));
                    map.put("expiresAt", rs.getTimestamp("expires_at"));
                    return map;
                });

        if (tokenData == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("success", false, "message", "Token inválido ou expirado."));
        }

        UUID userId = (UUID) tokenData.get("userId");
        String storedHash = jdbc.queryForObject(
                "SELECT token_hash FROM password_reset_tokens WHERE user_id = ?", String.class, userId);

        if (storedHash == null || !passwordEncoder.matches(resetToken, storedHash)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("success", false, "message", "Token inválido ou expirado."));
        }

        // Update password
        String newHash = passwordEncoder.encode(newPassword);
        jdbc.update(
                "UPDATE branch_users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?",
                newHash, userId);

        // Delete used token
        jdbc.update("DELETE FROM password_reset_tokens WHERE user_id = ?", userId);

        return ResponseEntity.ok(Map.of(
                "success", true,
                "message", "Senha redefinida com sucesso."));
    }

    // ============================================================
    // PUBLIC: Branch Authentication
    // ============================================================

    /**
     * Branch user login with email/password
     */
    @PostMapping("/auth/email/login")
    public ResponseEntity<?> branchLogin(@RequestBody Map<String, String> body) {
        String email = body.getOrDefault("email", "").trim().toLowerCase();
        String password = body.getOrDefault("password", "");

        if (email.isBlank() || !email.contains("@") || password.isBlank()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("success", false, "message", "E-mail e senha são obrigatórios."));
        }

        Map<String, Object> user = jdbc.queryForObject(
                """
                SELECT u.user_id, u.email, u.password_hash, u.branch_id, u.tenant_id, u.role,
                       b.name AS branch_name, b.slug AS branch_slug, b.is_active AS branch_active,
                       t.request_id, r.business_name AS tenant_name
                FROM branch_users u
                JOIN tenant_delivery_branches b ON b.branch_id = u.branch_id AND b.tenant_id = u.tenant_id
                JOIN business_tenants t ON t.tenant_id = u.tenant_id AND t.status = 'ACTIVE'
                JOIN business_registrations r ON r.request_id = t.request_id AND r.status = 'APPROVED'
                WHERE LOWER(u.email) = LOWER(?) AND u.is_active = TRUE AND b.is_active = TRUE
                  AND t.expires_at > CURRENT_TIMESTAMP
                """,
                (rs, rowNum) -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("userId", rs.getObject("user_id", UUID.class));
                    map.put("email", rs.getString("email"));
                    map.put("passwordHash", rs.getString("password_hash"));
                    map.put("branchId", rs.getObject("branch_id", UUID.class));
                    map.put("tenantId", rs.getString("tenant_id"));
                    map.put("role", rs.getString("role"));
                    map.put("branchName", rs.getString("branch_name"));
                    map.put("branchSlug", rs.getString("branch_slug"));
                    map.put("branchActive", rs.getBoolean("branch_active"));
                    map.put("tenantName", rs.getString("tenant_name"));
                    return map;
                },
                email);

        if (user == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("success", false, "message", "Credenciais inválidas."));
        }

        String storedHash = (String) user.get("passwordHash");
        if (!passwordEncoder.matches(password, storedHash)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("success", false, "message", "Credenciais inválidas."));
        }

        UUID userId = (UUID) user.get("userId");
        UUID branchId = (UUID) user.get("branchId");
        String tenantId = (String) user.get("tenantId");
        String role = (String) user.get("role");
        String branchName = (String) user.get("branchName");
        String branchSlug = (String) user.get("branchSlug");
        String tenantName = (String) user.get("tenantName");

        // Update last login
        jdbc.update(
                "UPDATE branch_users SET last_login_at = CURRENT_TIMESTAMP WHERE user_id = ?",
                userId);

        // Issue tokens
        String accessToken = jwt.issueBranchAccessToken(userId, email, branchId, tenantId, role);
        String refreshToken = UUID.randomUUID().toString(); // In production, store refresh token hash

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("success", true);
        response.put("message", "Login realizado com sucesso.");
        response.put("accessToken", accessToken);
        response.put("refreshToken", refreshToken);
        response.put("user", Map.of(
                "userId", userId.toString(),
                "email", email,
                "branchId", branchId.toString(),
                "branchName", branchName,
                "branchSlug", branchSlug,
                "tenantId", tenantId,
                "tenantName", tenantName,
                "role", role
        ));

        return ResponseEntity.ok(response);
    }

    /**
     * Refresh access token
     */
    @PostMapping("/auth/email/refresh")
    public ResponseEntity<?> refreshToken(@RequestBody Map<String, String> body) {
        String refreshToken = body.getOrDefault("refreshToken", "").trim();

        if (refreshToken.isBlank()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("success", false, "message", "Refresh token é obrigatório."));
        }

        // In production, validate refresh token from database
        // For now, return error to force re-login
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("success", false, "message", "Sessão expirada. Faça login novamente."));
    }

    /**
     * Authenticate with Activation PIN (branch_activation_pins)
     * This allows branch users to access using the admin user + activation PIN
     */
    @PostMapping("/branch/auth/pin")
    public ResponseEntity<?> authenticateWithPin(@RequestBody Map<String, String> body) {
        String email = body.getOrDefault("email", "").trim().toLowerCase();
        String pin = body.getOrDefault("pin", "").trim();

        if (email.isBlank() || !email.contains("@") || pin.isBlank()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("success", false, "message", "E-mail e PIN são obrigatórios."));
        }

        // Find the activation pin for this email
        Map<String, Object> activation = jdbc.queryForObject(
                """
                SELECT ap.activation_id, ap.pin_hash, ap.salt, ap.iterations,
                       ap.store_id, ap.branch_email, ap.branch_slug, ap.status,
                       ap.attempt_count, ap.max_attempts, ap.locked_until,
                       ts.tenant_id, ts.name AS store_name
                FROM branch_activation_pins ap
                JOIN tenant_stores ts ON ts.store_id = ap.store_id
                WHERE ap.branch_email = ? AND ap.status = 'GENERATED'
                  AND (ap.locked_until IS NULL OR ap.locked_until < CURRENT_TIMESTAMP)
                  AND ap.expires_at > CURRENT_TIMESTAMP
                """,
                (rs, rowNum) -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("activationId", rs.getString("activation_id"));
                    map.put("pinHash", rs.getBytes("pin_hash"));
                    map.put("salt", rs.getBytes("salt"));
                    map.put("iterations", rs.getInt("iterations"));
                    map.put("storeId", rs.getString("store_id"));
                    map.put("branchEmail", rs.getString("branch_email"));
                    map.put("branchSlug", rs.getString("branch_slug"));
                    map.put("status", rs.getString("status"));
                    map.put("attemptCount", rs.getInt("attempt_count"));
                    map.put("maxAttempts", rs.getInt("max_attempts"));
                    map.put("lockedUntil", rs.getTimestamp("locked_until"));
                    map.put("tenantId", rs.getString("tenant_id"));
                    map.put("storeName", rs.getString("store_name"));
                    return map;
                },
                email);

        if (activation == null) {
            // Log failed attempt
            logPinAttempt(null, email, pin, false, "Pin not found or expired");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("success", false, "message", "PIN inválido, expirado ou já utilizado."));
        }

        // Check brute-force protection
        int attemptCount = (Integer) activation.get("attemptCount");
        int maxAttempts = (Integer) activation.get("maxAttempts");
        if (attemptCount >= maxAttempts) {
            logPinAttempt((String) activation.get("activationId"), email, pin, false, "Max attempts exceeded");
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body(Map.of("success", false, "message", "PIN bloqueado por excesso de tentativas. Contate o administrador."));
        }

        // Verify PIN using PBKDF2
        byte[] pinHash = (byte[]) activation.get("pinHash");
        byte[] salt = (byte[]) activation.get("salt");
        int iterations = (Integer) activation.get("iterations");

        boolean pinValid = verifyPin(pin, pinHash, salt, iterations);

        // Log attempt
        logPinAttempt((String) activation.get("activationId"), email, pin, pinValid, pinValid ? null : "Invalid PIN");

        if (!pinValid) {
            int newAttemptCount = attemptCount + 1;
            String activationId = (String) activation.get("activationId");

            if (newAttemptCount >= maxAttempts) {
                // Lock the PIN
                jdbc.update(
                        """
                        UPDATE branch_activation_pins
                        SET attempt_count = ?, locked_until = CURRENT_TIMESTAMP + INTERVAL '1 hour',
                            last_attempt_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                        WHERE activation_id = ?
                        """,
                        newAttemptCount, activationId);
                return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                        .body(Map.of("success", false, "message", "PIN bloqueado por excesso de tentativas. Contate o administrador."));
            } else {
                jdbc.update(
                        """
                        UPDATE branch_activation_pins
                        SET attempt_count = ?, last_attempt_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                        WHERE activation_id = ?
                        """,
                        newAttemptCount, activationId);
            }

            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("success", false, "message", "PIN inválido. Tentativa " + newAttemptCount + " de " + maxAttempts + "."));
        }

        // PIN valid - mark as used
        String activationId = (String) activation.get("activationId");
        String storeId = (String) activation.get("storeId");
        String tenantId = (String) activation.get("tenantId");
        String branchSlug = (String) activation.get("branchSlug");

        jdbc.update(
                """
                UPDATE branch_activation_pins
                SET status = 'USED', used_by = ?, used_at = CURRENT_TIMESTAMP,
                    attempt_count = 0, updated_at = CURRENT_TIMESTAMP
                WHERE activation_id = ?
                """,
                email, activationId);

        // Find or create branch user for this branch
        UUID branchId = jdbc.queryForObject(
                "SELECT branch_id FROM tenant_delivery_branches WHERE tenant_id = ? AND slug = ? AND is_active = TRUE",
                UUID.class, tenantId, branchSlug);

        if (branchId == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("success", false, "message", "Filial não encontrada."));
        }

        // Check if user already exists
        UUID userId = jdbc.queryForObject(
                "SELECT user_id FROM branch_users WHERE email = ? AND branch_id = ?",
                UUID.class, email, branchId);

        if (userId == null) {
            // Create branch user automatically
            userId = UUID.randomUUID();
            String tempPassword = UUID.randomUUID().toString();
            String passwordHash = passwordEncoder.encode(tempPassword);
            String userSalt = UUID.randomUUID().toString();

            jdbc.update(
                    """
                    INSERT INTO branch_users
                    (user_id, tenant_id, branch_id, email, password_hash, salt, iterations, role)
                    VALUES (?, ?, ?, ?, ?, ?, 600000, 'BRANCH_MANAGER')
                    """,
                    userId, tenantId, branchId, email, passwordHash, userSalt);

            // Initialize gamification
            jdbc.update(
                    """
                    INSERT INTO user_gamification (user_id, tenant_id, branch_id, total_xp, current_level, current_streak, longest_streak)
                    VALUES (?, ?, ?, 0, 1, 0, 0)
                    """,
                    userId, tenantId, branchId);
        }

        // Get branch and tenant info
        Map<String, Object> branchInfo = jdbc.queryForObject(
                """
                SELECT b.name AS branch_name, b.slug AS branch_slug,
                       r.business_name AS tenant_name
                FROM tenant_delivery_branches b
                JOIN business_tenants t ON t.tenant_id = b.tenant_id
                JOIN business_registrations r ON r.request_id = t.request_id
                WHERE b.branch_id = ?
                """,
                (rs, rowNum) -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("branchName", rs.getString("branch_name"));
                    map.put("branchSlug", rs.getString("branch_slug"));
                    map.put("tenantName", rs.getString("tenant_name"));
                    return map;
                },
                branchId);

        String branchName = (String) branchInfo.get("branchName");
        branchSlug = (String) branchInfo.get("branchSlug");
        String tenantName = (String) branchInfo.get("tenantName");

        // Issue tokens
        String accessToken = jwt.issueBranchAccessToken(userId, email, branchId, tenantId, "BRANCH_MANAGER");
        String refreshToken = UUID.randomUUID().toString();

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("success", true);
        response.put("message", "Autenticação via PIN realizada com sucesso.");
        response.put("accessToken", accessToken);
        response.put("refreshToken", refreshToken);
        response.put("user", Map.of(
                "userId", userId.toString(),
                "email", email,
                "branchId", branchId.toString(),
                "branchName", branchName,
                "branchSlug", branchSlug,
                "tenantId", tenantId,
                "tenantName", tenantName,
                "role", "BRANCH_MANAGER",
                "activatedViaPin", true
        ));

        return ResponseEntity.ok(response);
    }

    /**
     * Get authenticated branch user profile
     */
    @GetMapping("/branch/profile")
    public ResponseEntity<?> getBranchProfile(
            @RequestAttribute(ApiAuthenticationFilter.BRANCH_USER_ATTRIBUTE) EmailAuthService.AuthenticatedBranchUser branchUser) {

        return ResponseEntity.ok(Map.of(
                "success", true,
                "user", Map.of(
                        "userId", branchUser.userId().toString(),
                        "email", branchUser.email(),
                        "branchId", branchUser.branchId().toString(),
                        "branchName", branchUser.branchName(),
                        "branchSlug", branchUser.branchSlug(),
                        "tenantId", branchUser.tenantId(),
                        "tenantName", branchUser.tenantName(),
                        "role", branchUser.role()
                )
        ));
    }

    // ============================================================
    // Helper Methods
    // ============================================================

    private String getTenantIdForAdmin(String adminEmail) {
        // Find tenant where admin is the owner
        return jdbc.queryForObject(
                """
                SELECT t.tenant_id
                FROM business_tenants t
                JOIN business_registrations r ON r.request_id = t.request_id
                WHERE r.owner_email = ? AND t.status = 'ACTIVE'
                """,
                String.class, adminEmail);
    }

    private boolean verifyPin(String pin, byte[] storedHash, byte[] salt, int iterations) {
        try {
            javax.crypto.SecretKeyFactory factory = javax.crypto.SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            javax.crypto.spec.PBEKeySpec spec = new javax.crypto.spec.PBEKeySpec(
                    pin.toCharArray(), salt, iterations, storedHash.length * 8);
            byte[] hash = factory.generateSecret(spec).getEncoded();
            return MessageDigest.isEqual(hash, storedHash);
        } catch (Exception e) {
            return false;
        }
    }

    private void logPinAttempt(String activationId, String email, String pinProvided, boolean success, String errorMessage) {
        try {
            jdbc.update(
                    """
                    INSERT INTO pin_attempts (activation_id, pin_provided, success, error_message, attempted_at)
                    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
                    """,
                    activationId, pinProvided, success, errorMessage);
        } catch (Exception e) {
            // Ignore logging errors
        }
    }

    private ResponseEntity<Map<String, String>> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("message", "Acesso negado. Apenas administradores podem realizar esta ação."));
    }
}