package com.alexai.platform.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

@Component
public class DeliveryIntegrationHealthScheduler {
    private static final Logger log = LoggerFactory.getLogger(DeliveryIntegrationHealthScheduler.class);
    private final JdbcTemplate jdbc;
    private final DeliveryPlatformAdapterRegistry adapters;

    public DeliveryIntegrationHealthScheduler(
            JdbcTemplate jdbc,
            DeliveryPlatformAdapterRegistry adapters) {
        this.jdbc = jdbc;
        this.adapters = adapters;
    }

    @Scheduled(fixedDelayString = "${delivery.health-check.fixed-delay-ms:60000}")
    public void checkConfiguredIntegrations() {
        List<Map<String, Object>> integrations = jdbc.query("""
                SELECT tenant_id, platform
                FROM tenant_delivery_integrations
                """, (rs, row) -> Map.of(
                "tenant_id", rs.getString("tenant_id"),
                "platform", rs.getString("platform")));
        for (Map<String, Object> integration : integrations) {
            String tenantId = String.valueOf(integration.get("tenant_id"));
            String platform = String.valueOf(integration.get("platform"));
            String status;
            if ("NOT_IMPLEMENTED".equals(adapters.environment(platform))) {
                status = "NOT_IMPLEMENTED";
            } else {
                try {
                    adapters.checkHealth(platform, tenantId);
                    status = "SANDBOX".equals(adapters.environment(platform)) ? "SANDBOX" : "ONLINE";
                } catch (DeliveryPlatformApiException exception) {
                    status = exception.authenticationFailure() ? "AUTH_ERROR" : "OFFLINE";
                    log.warn("delivery_health platform={} outcome={} error_type={}",
                            platform, status.toLowerCase(), exception.getClass().getSimpleName());
                } catch (IllegalArgumentException | IllegalStateException exception) {
                    status = "AUTH_ERROR";
                    log.warn("delivery_health platform={} outcome=auth_error error_type={}",
                            platform, exception.getClass().getSimpleName());
                } catch (RuntimeException exception) {
                    status = "OFFLINE";
                    log.warn("delivery_health platform={} outcome=offline error_type={}",
                            platform, exception.getClass().getSimpleName());
                }
            }
            jdbc.update("""
                    UPDATE tenant_delivery_integrations
                    SET health_status = ?, last_health_check_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND platform = ?
                    """, status, tenantId, platform);
        }
    }
}
