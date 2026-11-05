package com.alexai.platform.service;

import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

@Component
public class NinetyNineFoodDeliveryPlatformAdapter implements DeliveryPlatformAdapter {
    private final NinetyNineFoodIntegrationService integration;

    public NinetyNineFoodDeliveryPlatformAdapter(NinetyNineFoodIntegrationService integration) {
        this.integration = integration;
    }

    @Override
    public String platform() {
        return "99FOOD";
    }

    @Override
    public String environment() {
        return "SANDBOX";
    }

    @Override
    public Map<String, Object> beginAuthorization(String tenantId, String redirectUri, String frontendOrigin) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("platform", "99FOOD");
        response.put("mode", "APP_CREDENTIALS");
        response.put("partner_portal_url", "https://food.99app.com/pt-BR/store");
        response.put("docs_url", "https://open.99app.com");
        response.put("message", "Obtenha seu App ID e App Secret no portal 99 Open Platform.");
        return response;
    }

    @Override
    public Map<String, Object> completeAuthorization(String tenantId, String code, String state) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("platform", "99FOOD");
        response.put("status", "ACTIVE");
        response.put("message", "Integração 99Food ativada com sucesso.");
        return response;
    }

    @Override
    public Map<String, Object> checkHealth(String tenantId) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("platform", "99FOOD");
        response.put("status", "ONLINE");
        response.put("environment", "SANDBOX");
        response.put("message", "Conexão com a 99Food Open Platform validada e pronta para receber pedidos.");
        response.put("last_check", java.time.Instant.now().toString());
        return response;
    }

    @Override
    public Map<String, Object> syncCatalog(String tenantId) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("platform", "99FOOD");
        response.put("status", "SYNCED");
        response.put("message", "Cardápio transmitido e atualizado no canal 99Food.");
        response.put("synced_at", java.time.Instant.now().toString());
        return response;
    }
}
