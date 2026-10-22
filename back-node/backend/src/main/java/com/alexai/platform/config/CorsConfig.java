package com.alexai.platform.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.Arrays;
import java.util.List;

@Configuration
public class CorsConfig implements WebMvcConfigurer {

    private final List<String> allowedOrigins;

    public CorsConfig(@Value("${alex.frontend-url:}") String frontendUrls) {
        this.allowedOrigins = Arrays.stream(frontendUrls.split(","))
                .map(String::trim)
                .filter(origin -> !origin.isBlank())
                .toList();
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        if (allowedOrigins.isEmpty()) return;

        var cors = registry.addMapping("/api/**");
        if (allowedOrigins.contains("*")) {
            cors.allowedOriginPatterns("*");
        } else {
            cors.allowedOrigins(allowedOrigins.toArray(String[]::new));
        }
        cors.allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
                .allowedHeaders(
                        "Authorization", "Content-Type", "Idempotency-Key",
                        "X-Tenant-ID", "X-Tenant-Token", "X-Timestamp", "X-Nonce", "X-Signature")
                .allowCredentials(false)
                .maxAge(3600);
    }
}
