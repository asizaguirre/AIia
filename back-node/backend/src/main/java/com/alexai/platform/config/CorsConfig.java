/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.config;

import java.util.Arrays;
import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class CorsConfig implements WebMvcConfigurer {

  private final List<String> allowedOrigins;

  public CorsConfig(
      @Value("${alex.cors.allowed-origins:}") String corsOrigins,
      @Value("${alex.frontend-url:}") String frontendUrls) {
    // Combine both properties, cors.allowed-origins takes precedence
    String combined = corsOrigins.isBlank() ? frontendUrls : corsOrigins;
    this.allowedOrigins =
        Arrays.stream(combined.split(","))
            .map(origin -> origin == null ? "" : origin.trim())
            .filter(origin -> !origin.isBlank())
            .distinct()
            .toList();

    if (this.allowedOrigins.isEmpty()) {
      System.err.println(
          "[CORS WARNING] No allowed origins configured! "
              + "Set 'alex.cors.allowed-origins' or 'alex.frontend-url' in application properties. "
              + "CORS will be disabled (only same-origin requests will work).");
    } else if (this.allowedOrigins.contains("*")) {
      System.err.println(
          "[CORS WARNING] Wildcard '*' detected in allowed origins. "
              + "This is INSECURE for production. Use explicit origins instead.");
    }
  }

  public Set<String> getAllowedOrigins() {
    return Set.copyOf(allowedOrigins);
  }

  public boolean isOriginAllowed(String origin) {
    if (allowedOrigins.isEmpty() || origin == null || origin.isBlank()) {
      return false;
    }
    return allowedOrigins.contains(origin) || allowedOrigins.contains("*");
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
    cors.allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH")
        .allowedHeaders(
            "Authorization",
            "Content-Type",
            "Idempotency-Key",
            "X-Tenant-ID",
            "X-Tenant-Token",
            "X-Timestamp",
            "X-Nonce",
            "X-Signature")
        .exposedHeaders("Content-Length", "Content-Range")
        .allowCredentials(false)
        .maxAge(3600);

    var actuatorCors = registry.addMapping("/actuator/**");
    if (allowedOrigins.contains("*")) {
      actuatorCors.allowedOriginPatterns("*");
    } else {
      actuatorCors.allowedOrigins(allowedOrigins.toArray(String[]::new));
    }
    actuatorCors.allowedMethods("GET", "OPTIONS").allowCredentials(false).maxAge(3600);
  }

  // Serve uploaded menu item images under /uploads/** with tenant isolation.
  @Override
  public void addResourceHandlers(
      org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry registry) {
    // Resolve absolute path to the uploads folder (project root).
    java.nio.file.Path uploads = java.nio.file.Paths.get("uploads").toAbsolutePath();
    // Ensure the directory exists.
    try {
      java.nio.file.Files.createDirectories(uploads);
    } catch (java.io.IOException ignored) {
    }
    registry
        .addResourceHandler("/uploads/**")
        .addResourceLocations("file:" + uploads.toString() + "/")
        .setCachePeriod(3600)
        .resourceChain(true);
  }
}
