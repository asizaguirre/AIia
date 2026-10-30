package com.alexai.platform.service;

import org.springframework.stereotype.Component;

import java.util.Map;

@Component
public class IfoodDeliveryPlatformAdapter implements DeliveryPlatformAdapter {
    private final IfoodIntegrationService integration;

    public IfoodDeliveryPlatformAdapter(IfoodIntegrationService integration) {
        this.integration = integration;
    }

    @Override
    public String platform() {
        return "IFOOD";
    }

    @Override
    public Map<String, Object> beginAuthorization(String tenantId, String redirectUri, String frontendOrigin) {
        return integration.authenticateCentralized(tenantId);
    }

    @Override
    public Map<String, Object> completeAuthorization(String tenantId, String code, String state) {
        return integration.completeAuthorization(tenantId, code);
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
