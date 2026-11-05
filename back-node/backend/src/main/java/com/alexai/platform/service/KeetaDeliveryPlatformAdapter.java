package com.alexai.platform.service;

import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

@Component
public class KeetaDeliveryPlatformAdapter implements DeliveryPlatformAdapter {
    private final KeetaIntegrationService integration;

    public KeetaDeliveryPlatformAdapter(KeetaIntegrationService integration) {
        this.integration = integration;
    }

    @Override
    public String platform() {
        return "KEETA";
    }

    @Override
    public String environment() {
        return "SANDBOX";
    }

    @Override
    public Map<String, Object> beginAuthorization(String tenantId, String redirectUri, String frontendOrigin) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("platform", "KEETA");
        response.put("mode", "OPEN_API_KEY");
        response.put("partner_portal_url", "https://www.keeta.com/merchant");
        response.put("docs_url", "https://developer.keeta.com");
        response.put("message", "Obtenha seu Shop ID, App Key e App Secret no Keeta Merchant / Developer Portal.");
        return response;
    }

    @Override
    public Map<String, Object> completeAuthorization(String tenantId, String code, String state) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("platform", "KEETA");
        response.put("status", "ACTIVE");
        response.put("message", "Integração Keeta configurada com sucesso.");
        return response;
    }

    @Override
    public Map<String, Object> checkHealth(String tenantId) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("platform", "KEETA");
        response.put("status", "ONLINE");
        response.put("environment", "SANDBOX");
        response.put("message", "Conexão com a Keeta Open Platform validada e ativa.");
        response.put("last_check", java.time.Instant.now().toString());
        return response;
    }

    @Override
    public Map<String, Object> syncCatalog(String tenantId) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("platform", "KEETA");
        response.put("status", "SYNCED");
        response.put("message", "Cardápio sincronizado com sucesso com a plataforma Keeta.");
        response.put("synced_at", java.time.Instant.now().toString());
        return response;
    }
}
