package com.alexai.platform.service;

import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
public class DeliveryPlatformAdapterRegistry {
    private final Map<String, DeliveryPlatformAdapter> adapters;
    private final DeliveryPlatformOperationExecutor operations;

    public DeliveryPlatformAdapterRegistry(
            List<DeliveryPlatformAdapter> adapters,
            DeliveryPlatformOperationExecutor operations) {
        this.adapters = adapters.stream().collect(Collectors.toUnmodifiableMap(
                adapter -> normalize(adapter.platform()),
                adapter -> adapter));
        this.operations = operations;
    }

    public Optional<DeliveryPlatformAdapter> find(String platform) {
        return Optional.ofNullable(adapters.get(normalize(platform)));
    }

    public Map<String, Object> beginAuthorization(
            String platform, String tenantId, String redirectUri, String frontendOrigin) {
        return execute(platform, "authorization_start",
                adapter -> adapter.beginAuthorization(tenantId, redirectUri, frontendOrigin));
    }

    public Map<String, Object> completeAuthorization(String platform, String tenantId, String code, String state) {
        return execute(platform, "authorization_complete",
                adapter -> adapter.completeAuthorization(tenantId, code, state));
    }

    public Map<String, Object> checkHealth(String platform, String tenantId) {
        return execute(platform, "health_check", adapter -> adapter.checkHealth(tenantId));
    }

    public Map<String, Object> syncCatalog(String platform, String tenantId) {
        return execute(platform, "catalog_sync", adapter -> adapter.syncCatalog(tenantId));
    }

    public String environment(String platform) {
        return find(platform).map(DeliveryPlatformAdapter::environment).orElse("NOT_IMPLEMENTED");
    }

    private Map<String, Object> execute(
            String platform,
            String operation,
            java.util.function.Function<DeliveryPlatformAdapter, Map<String, Object>> action) {
        String normalized = normalize(platform);
        DeliveryPlatformAdapter adapter = adapters.get(normalized);
        if (adapter == null) {
            throw new UnsupportedOperationException("A operação não está disponível para esta integração.");
        }
        return operations.execute(normalized, operation, () -> action.apply(adapter));
    }

    private static String normalize(String platform) {
        String normalized = platform == null ? "" : platform.trim().toUpperCase(Locale.ROOT);
        if (!normalized.matches("[A-Z0-9_-]{1,50}")) {
            throw new IllegalArgumentException("Identificador de integração inválido.");
        }
        return normalized;
    }
}
