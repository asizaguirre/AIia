package com.alexai.platform.controller;

import com.alexai.platform.security.ApiAuthenticationFilter;
import com.alexai.platform.service.RagSearchService;
import com.alexai.platform.service.TenantProvisioningService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/tenant/rag")
public class TenantRagController {

    private final RagSearchService rag;

    public TenantRagController(RagSearchService rag) {
        this.rag = rag;
    }

    @PostMapping("/search")
    public ResponseEntity<?> search(
            @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
                    TenantProvisioningService.TenantAuthentication tenant,
            @RequestBody Map<String, String> request) {
        String query = request.getOrDefault("query", "").trim();
        if (query.isBlank() || query.length() > 2_000) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "A consulta deve conter de 1 a 2000 caracteres."));
        }
        return ResponseEntity.ok(Map.of(
                "tenant_id", tenant.tenantId(),
                "results", rag.hybridSearch(query, tenant.ownerEmail(), false, tenant.tenantId())));
    }
}
