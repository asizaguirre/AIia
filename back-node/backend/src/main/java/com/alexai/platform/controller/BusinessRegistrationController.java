package com.alexai.platform.controller;

import com.alexai.platform.security.ApiAuthenticationFilter;
import com.alexai.platform.security.AuthenticatedUser;
import com.alexai.platform.service.TenantProvisioningService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api")
public class BusinessRegistrationController {

    private final TenantProvisioningService tenants;

    public BusinessRegistrationController(TenantProvisioningService tenants) {
        this.tenants = tenants;
    }

    @PostMapping("/business/register")
    public ResponseEntity<?> registerBusiness(
            @RequestBody Map<String, String> body,
            @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
        String protocol = tenants.register(
                body.get("name"),
                user.email(),
                body.getOrDefault("owner_name", user.email()),
                body.get("pin"),
                body.getOrDefault("segment", "comercio_geral"),
                body.getOrDefault("tier", "standard"));
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "protocol", protocol,
                "business_name", body.get("name").trim(),
                "status", "PENDING_APPROVAL",
                "owner_email", user.email(),
                "message", "Cadastro registrado. O negócio está pendente de aprovação.",
                "token_emitted", false));
    }

    @PostMapping("/admin/business/demo")
    public ResponseEntity<?> createDemoBusiness(
            @RequestBody Map<String, String> body,
            @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
        if (!user.admin()) {
            throw new TenantProvisioningService.ForbiddenException(
                    "Apenas administradores podem criar lojas de demonstração.");
        }
        Map<String, Object> result = tenants.createDemoBusiness(
                body.get("business_name"),
                body.get("owner_email"),
                body.get("owner_name"),
                body.get("pin"),
                body.get("segment"),
                body.get("tier"),
                user.email());
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @GetMapping("/admin/business/pending")
    public ResponseEntity<?> listPending(
            @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
        if (!user.admin()) {
            throw new TenantProvisioningService.ForbiddenException("Apenas administradores podem visualizar cadastros pendentes.");
        }
        return ResponseEntity.ok(tenants.listPending());
    }

    @PostMapping("/admin/business/{id}/approve")
    public ResponseEntity<?> approveBusiness(
            @PathVariable String id,
            @RequestBody(required = false) Map<String, String> body,
            @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
        return ResponseEntity.ok(tenants.approve(id, user.email(), body == null ? null : body.get("tier")));
    }

    @PostMapping("/admin/business/{id}/reject")
    public ResponseEntity<?> rejectBusiness(
            @PathVariable String id,
            @RequestBody(required = false) Map<String, String> body,
            @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
        tenants.reject(id, user.email(), body == null ? null : body.get("reason"));
        return ResponseEntity.ok(Map.of("protocol", id, "status", "REJECTED"));
    }

    @GetMapping("/business/my")
    public ResponseEntity<?> myBusiness(
            @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
        return ResponseEntity.ok(tenants.myBusiness(user.email()));
    }

    @PostMapping("/business/back-conf")
    public ResponseEntity<?> downloadBackConf(
            @RequestBody Map<String, String> body,
            @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
        return ResponseEntity.ok(tenants.issueBackConf(user.email(), body.get("pin")));
    }

    @ExceptionHandler(TenantProvisioningService.ConflictException.class)
    public ResponseEntity<?> conflict(RuntimeException e) {
        return error(HttpStatus.CONFLICT, e.getMessage());
    }

    @ExceptionHandler(TenantProvisioningService.ForbiddenException.class)
    public ResponseEntity<?> forbidden(RuntimeException e) {
        return error(HttpStatus.FORBIDDEN, e.getMessage());
    }

    @ExceptionHandler(TenantProvisioningService.NotFoundException.class)
    public ResponseEntity<?> notFound(RuntimeException e) {
        return error(HttpStatus.NOT_FOUND, e.getMessage());
    }

    @ExceptionHandler(TenantProvisioningService.InvalidPinException.class)
    public ResponseEntity<?> invalidPin(RuntimeException e) {
        return error(HttpStatus.UNAUTHORIZED, e.getMessage());
    }

    @ExceptionHandler(TenantProvisioningService.TooManyAttemptsException.class)
    public ResponseEntity<?> tooManyAttempts(RuntimeException e) {
        return error(HttpStatus.TOO_MANY_REQUESTS, e.getMessage());
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<?> badRequest(RuntimeException e) {
        return error(HttpStatus.BAD_REQUEST, e.getMessage());
    }

    private ResponseEntity<Map<String, String>> error(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(Map.of("message", message));
    }
}
