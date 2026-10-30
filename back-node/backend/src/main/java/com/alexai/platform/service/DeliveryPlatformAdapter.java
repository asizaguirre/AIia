package com.alexai.platform.service;

import java.util.Map;

public interface DeliveryPlatformAdapter {
    String platform();

    default String environment() {
        return "AVAILABLE";
    }

    default Map<String, Object> beginAuthorization(
            String tenantId, String redirectUri, String frontendOrigin) {
        throw new UnsupportedOperationException("Autorização ainda não disponível para esta integração.");
    }

    default Map<String, Object> completeAuthorization(String tenantId, String code, String state) {
        throw new UnsupportedOperationException("Conclusão da autorização ainda não disponível para esta integração.");
    }

    default Map<String, Object> checkHealth(String tenantId) {
        throw new UnsupportedOperationException("Validação ainda não disponível para esta integração.");
    }

    default Map<String, Object> syncCatalog(String tenantId) {
        throw new UnsupportedOperationException("Sincronização ainda não disponível para esta integração.");
    }
}
