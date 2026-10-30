package com.alexai.platform.service;

import org.springframework.stereotype.Component;

import java.util.Map;

@Component
public class UberEatsDeliveryPlatformAdapter implements DeliveryPlatformAdapter {
    private final UberEatsIntegrationService integration;

    public UberEatsDeliveryPlatformAdapter(UberEatsIntegrationService integration) {
        this.integration = integration;
    }

    @Override
    public String platform() {
        return "UBER_EATS";
    }

    @Override
    public String environment() {
        return "SANDBOX";
    }

    @Override
    public Map<String, Object> beginAuthorization(String tenantId, String redirectUri, String frontendOrigin) {
        return integration.startAuthorization(tenantId, redirectUri, frontendOrigin);
    }

    @Override
    public Map<String, Object> completeAuthorization(String tenantId, String code, String state) {
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("stores", integration.completeAuthorization(tenantId, code, state));
        return result;
    }

    @Override
    public Map<String, Object> checkHealth(String tenantId) {
        return integration.testConnection(tenantId);
    }

    @Override
    public Map<String, Object> syncCatalog(String tenantId) {
        return integration.syncCatalog(tenantId);
    }
}
