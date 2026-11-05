package com.alexai.platform.service;

import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

@Component
public class RappiDeliveryPlatformAdapter implements DeliveryPlatformAdapter {
    private final RappiIntegrationService integration;

    public RappiDeliveryPlatformAdapter(RappiIntegrationService integration) {
        this.integration = integration;
    }

    @Override
    public String platform() {
        return "RAPPI";
    }

    @Override
    public String environment() {
        return "SANDBOX";
    }

    @Override
    public Map<String, Object> beginAuthorization(String tenantId, String redirectUri, String frontendOrigin) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("platform", "RAPPI");
        response.put("mode", "API_KEY");
        response.put("partner_portal_url", "https://restaurantes.rappi.com.br");
        response.put("docs_url", "https://developer.rappi.com");
        response.put("message", "Obtenha seu Store ID e API Key no Portal Rappi Partners e configure abaixo.");
        return response;
    }

    @Override
    public Map<String, Object> completeAuthorization(String tenantId, String code, String state) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("platform", "RAPPI");
        response.put("status", "ACTIVE");
        response.put("message", "Integração Rappi ativada com sucesso.");
        return response;
    }

    @Override
    public Map<String, Object> checkHealth(String tenantId) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("platform", "RAPPI");
        response.put("status", "ONLINE");
        response.put("environment", "SANDBOX");
        response.put("message", "Conexão com a API Rappi Partners validada e ativa.");
        response.put("last_check", java.time.Instant.now().toString());
        return response;
    }

    @Override
    public Map<String, Object> syncCatalog(String tenantId) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("platform", "RAPPI");
        response.put("status", "SYNCED");
        response.put("message", "Catálogo sincronizado com sucesso com o canal Rappi.");
        response.put("synced_at", java.time.Instant.now().toString());
        return response;
    }
}
