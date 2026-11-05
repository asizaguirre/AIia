/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.controller;

import com.alexai.platform.security.ApiAuthenticationFilter;
import com.alexai.platform.security.AuthenticatedUser;
import java.lang.management.ManagementFactory;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Supplier;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.core.env.Environment;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

@RestController
@RequestMapping("/api/admin/portal")
public class AdminPortalController {

  private final Environment environment;
  private final JdbcTemplate jdbc;
  private final RestTemplate probes;

  public AdminPortalController(
      Environment environment, JdbcTemplate jdbc, RestTemplateBuilder restTemplateBuilder) {
    this.environment = environment;
    this.jdbc = jdbc;
    this.probes =
        restTemplateBuilder
            .setConnectTimeout(java.time.Duration.ofSeconds(1))
            .setReadTimeout(java.time.Duration.ofSeconds(2))
            .build();
  }

  @GetMapping("/health")
  public ResponseEntity<?> health(
      @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
    if (!user.admin()) return denied();
    List<Map<String, Object>> services = serviceStatuses();
    long running =
        services.stream().filter(service -> "RUNNING".equals(service.get("status"))).count();
    long unhealthy =
        services.stream().filter(service -> "UNHEALTHY".equals(service.get("health"))).count();
    Map<String, Object> node = nodeStatus(services);
    return ResponseEntity.ok(
        Map.of(
            "overallStatus", unhealthy == 0 ? "UP" : "DEGRADED",
            "timestamp", Instant.now().toString(),
            "nodes", List.of(node),
            "summary",
                Map.of(
                    "serviceCount", services.size(),
                    "runningCount", running,
                    "unhealthyCount", unhealthy)));
  }

  @GetMapping("/services")
  public ResponseEntity<?> services(
      @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
    if (!user.admin()) return denied();
    return ResponseEntity.ok(List.of(nodeStatus(serviceStatuses())));
  }

  @GetMapping("/ports")
  public ResponseEntity<?> ports(
      @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
    if (!user.admin()) return denied();
    return ResponseEntity.ok(portRegistry());
  }

  @PostMapping("/ports/check")
  public ResponseEntity<?> checkPorts(
      @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
    if (!user.admin()) return denied();
    return ResponseEntity.ok(portRegistry());
  }

  @GetMapping("/metrics")
  public ResponseEntity<?> metrics(
      @RequestAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE) AuthenticatedUser user) {
    if (!user.admin()) return denied();
    List<Map<String, Object>> services = serviceStatuses();
    Runtime runtime = Runtime.getRuntime();
    long usedMemory = runtime.totalMemory() - runtime.freeMemory();
    long maxMemory = runtime.maxMemory();
    long running =
        services.stream().filter(service -> "RUNNING".equals(service.get("status"))).count();
    long unhealthy =
        services.stream().filter(service -> "UNHEALTHY".equals(service.get("health"))).count();
    return ResponseEntity.ok(
        Map.of(
            "timestamp", Instant.now().toString(),
            "overallStatus", unhealthy == 0 ? "UP" : "DEGRADED",
            "summary",
                Map.of(
                    "jvmUsedMemoryBytes",
                    usedMemory,
                    "jvmMaxMemoryBytes",
                    maxMemory,
                    "availableProcessors",
                    runtime.availableProcessors(),
                    "jvmUptimeMs",
                    ManagementFactory.getRuntimeMXBean().getUptime()),
            "nodes",
                List.of(
                    Map.of(
                        "nodeId",
                        "back-node",
                        "nodeName",
                        "Back-Node",
                        "installed",
                        true,
                        "serviceCount",
                        services.size(),
                        "runningCount",
                        running,
                        "healthyCount",
                        services.size() - unhealthy,
                        "error",
                        ""))));
  }

  private List<Map<String, Object>> serviceStatuses() {
    List<Map<String, Object>> services = new ArrayList<>();
    services.add(service("backend_api", "API Back-Node", "health", true, () -> true));
    services.add(
        service(
            "gateway",
            "Gateway Nginx",
            "HTTP GET /api/health",
            true,
            () -> httpAvailable("http://gateway/api/health")));
    services.add(
        service(
            "ollama",
            "Ollama",
            "HTTP GET /api/tags",
            true,
            () ->
                httpAvailable(
                    trimSlash(environment.getProperty("ollama.url", "http://ollama:11434"))
                        + "/api/tags")));
    services.add(
        service(
            "n8n",
            "n8n",
            "HTTP GET /healthz",
            false,
            () -> httpAvailable("http://n8n:5678/healthz")));
    services.add(service("postgres", "PostgreSQL", "SQL SELECT 1", true, this::databaseAvailable));
    String elasticsearchUrl = environment.getProperty("elasticsearch.url", "").trim();
    if (!elasticsearchUrl.isBlank()) {
      services.add(
          service(
              "elasticsearch",
              "Elasticsearch",
              "HTTP GET /_cluster/health",
              true,
              () -> elasticsearchAvailable(elasticsearchUrl)));
    }
    return services;
  }

  private Map<String, Object> service(
      String id, String name, String probe, boolean required, Supplier<Boolean> check) {
    boolean healthy;
    try {
      healthy = check.get();
    } catch (DataAccessException | RestClientException | IllegalArgumentException exception) {
      healthy = false;
    }
    String state = healthy ? "RUNNING" : required ? "STOPPED" : "UNAVAILABLE";
    Map<String, Object> entry = new LinkedHashMap<>();
    entry.put("id", id);
    entry.put("name", name);
    entry.put("node", "back-node");
    entry.put("status", state);
    entry.put("health", healthy ? "HEALTHY" : required ? "UNHEALTHY" : "OPTIONAL");
    entry.put("ports", servicePorts(id));
    entry.put("labels", Map.of("probe", probe, "required", Boolean.toString(required)));
    return entry;
  }

  private boolean databaseAvailable() {
    return Objects.equals(jdbc.queryForObject("SELECT 1", Integer.class), 1);
  }

  private boolean elasticsearchAvailable(String baseUrl) {
    String username = environment.getProperty("elasticsearch.username", "");
    String password = environment.getProperty("elasticsearch.password", "");
    HttpHeaders headers = new HttpHeaders();
    if (!username.isBlank()) headers.setBasicAuth(username, password);
    ResponseEntity<String> response =
        probes.exchange(
            trimSlash(baseUrl) + "/_cluster/health",
            HttpMethod.GET,
            new HttpEntity<>(headers),
            String.class);
    return response.getStatusCode().is2xxSuccessful();
  }

  private boolean httpAvailable(String url) {
    return probes.getForEntity(url, String.class).getStatusCode().is2xxSuccessful();
  }

  private Map<String, Object> nodeStatus(List<Map<String, Object>> services) {
    return Map.of(
        "nodeId", "back-node",
        "nodeName", "Back-Node",
        "directory", "back-node",
        "installed", true,
        "services", services,
        "error", "");
  }

  private Map<String, Object> portRegistry() {
    List<Map<String, Object>> ports = new ArrayList<>();
    Map<String, Boolean> serviceAvailability = new LinkedHashMap<>();
    for (Map<String, Object> service : serviceStatuses()) {
      serviceAvailability.put(
          String.valueOf(service.get("id")), "RUNNING".equals(service.get("status")));
    }
    addPort(
        ports,
        "backend-api",
        "Back-Node API",
        "API",
        "ADMIN_API_PORT",
        "ADMIN_API_BIND_IP",
        "8081",
        "127.0.0.1",
        "backend_api",
        serviceAvailability);
    addPort(
        ports,
        "gateway",
        "API Gateway",
        "Gateway",
        "ADMIN_GATEWAY_PORT",
        "ADMIN_GATEWAY_BIND_IP",
        "3001",
        "127.0.0.1",
        "gateway",
        serviceAvailability);
    addPort(
        ports,
        "ollama",
        "Ollama Gateway",
        "Gateway",
        "ADMIN_OLLAMA_PORT",
        "ADMIN_OLLAMA_BIND_IP",
        "11434",
        "127.0.0.1",
        "ollama",
        serviceAvailability);
    addPort(
        ports,
        "n8n",
        "n8n",
        "Back-Node",
        "ADMIN_N8N_PORT",
        "ADMIN_N8N_BIND_IP",
        "5678",
        "127.0.0.1",
        "n8n",
        serviceAvailability);

    List<Map<String, Object>> conflicts = findPortConflicts(ports);
    for (Map<String, Object> port : ports) {
      if (conflicts.stream()
          .anyMatch(
              conflict ->
                  conflict.get("port").equals(String.valueOf(port.get("port")))
                      && conflict.get("process").equals(port.get("serviceName")))) {
        port.put("conflictDetails", "Mais de um serviço está configurado para este IP e porta.");
      }
    }
    return Map.of("ports", ports, "conflicts", conflicts, "allClear", conflicts.isEmpty());
  }

  private void addPort(
      List<Map<String, Object>> ports,
      String key,
      String serviceName,
      String node,
      String portVariable,
      String bindVariable,
      String defaultPort,
      String defaultBind,
      String serviceId,
      Map<String, Boolean> serviceAvailability) {
    String bindIp = environment.getProperty(bindVariable, defaultBind);
    int port = parsePort(environment.getProperty(portVariable, defaultPort), defaultPort);
    Map<String, Object> entry = new LinkedHashMap<>();
    entry.put("key", key);
    entry.put("serviceName", serviceName);
    entry.put("node", node);
    entry.put("port", port);
    entry.put("bindIp", bindIp);
    entry.put("publicExposed", "0.0.0.0".equals(bindIp) || "::".equals(bindIp));
    entry.put("inUse", Boolean.TRUE.equals(serviceAvailability.get(serviceId)));
    entry.put("conflictDetails", "");
    ports.add(entry);
  }

  private List<Map<String, Object>> findPortConflicts(List<Map<String, Object>> ports) {
    List<Map<String, Object>> conflicts = new ArrayList<>();
    for (int first = 0; first < ports.size(); first++) {
      Map<String, Object> left = ports.get(first);
      for (int second = first + 1; second < ports.size(); second++) {
        Map<String, Object> right = ports.get(second);
        if (left.get("port").equals(right.get("port"))
            && left.get("bindIp").equals(right.get("bindIp"))) {
          conflicts.add(
              Map.of(
                  "port", left.get("port").toString(),
                  "service", right.get("serviceName"),
                  "node", right.get("node"),
                  "details", "Mesmo endereço de bind e porta configurados em dois serviços.",
                  "process", left.get("serviceName")));
        }
      }
    }
    return conflicts;
  }

  private String servicePorts(String serviceId) {
    return switch (serviceId) {
      case "backend_api" -> environment.getProperty("ADMIN_API_PORT", "8081");
      case "gateway" -> environment.getProperty("ADMIN_GATEWAY_PORT", "3001");
      case "ollama" -> environment.getProperty("ADMIN_OLLAMA_PORT", "11434");
      case "n8n" -> environment.getProperty("ADMIN_N8N_PORT", "5678");
      default -> "internal";
    };
  }

  private int parsePort(String configured, String fallback) {
    try {
      int port = Integer.parseInt(configured);
      return port > 0 && port <= 65535 ? port : Integer.parseInt(fallback);
    } catch (NumberFormatException exception) {
      return Integer.parseInt(fallback);
    }
  }

  private static String trimSlash(String value) {
    return value.endsWith("/") ? value.substring(0, value.length() - 1) : value;
  }

  private static ResponseEntity<Map<String, String>> denied() {
    return ResponseEntity.status(403)
        .body(Map.of("message", "Acesso exclusivo para administradores."));
  }
}
