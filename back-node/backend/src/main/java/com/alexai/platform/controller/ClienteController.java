/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.controller;

import com.alexai.platform.persistence.ClienteEntity;
import com.alexai.platform.persistence.ClienteRepository;
import com.alexai.platform.service.AdminAuthService;
import com.alexai.platform.service.UserAccessService;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * CRUD de clientes (fonte: Postgres data-node). Leitura rápida/busca: ES via Logstash CDC. Escrita
 * aqui -> Postgres; Logstash replica para o índice `clientes` em ~30s.
 */
@RestController
@RequestMapping("/api/clientes")
public class ClienteController {

  private final ClienteRepository clientes;
  private final AdminAuthService admins;
  private final UserAccessService users;

  public ClienteController(
      @org.springframework.beans.factory.annotation.Autowired(required = false)
          ClienteRepository clientes,
      AdminAuthService admins,
      UserAccessService users) {
    this.clientes = clientes;
    this.admins = admins;
    this.users = users;
  }

  private boolean authorized(String email) {
    return admins.isAdmin(email) || users.isAllowed(email);
  }

  private ResponseEntity<?> noPostgres() {
    return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
        .body(
            Map.of(
                "message",
                "Clientes exige Postgres (PERSISTENCE_MODE=postgres + data-node ativo)."));
  }

  @GetMapping
  public ResponseEntity<?> list(@RequestParam String email) {
    if (clientes == null) return noPostgres();
    if (!authorized(email))
      return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Autentique-se."));
    return ResponseEntity.ok(clientes.findAll().stream().map(this::toMap).toList());
  }

  @PostMapping
  public ResponseEntity<?> create(
      @RequestParam String email, @RequestBody Map<String, Object> body) {
    if (clientes == null) return noPostgres();
    if (!authorized(email))
      return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Autentique-se."));
    ClienteEntity e = new ClienteEntity();
    e.setNome(String.valueOf(body.getOrDefault("nome", "")).trim());
    e.setEmail(String.valueOf(body.getOrDefault("email", "")).trim().toLowerCase());
    Object dados = body.get("cliente_dados");
    Map<String, Object> clienteDados = new LinkedHashMap<>();
    if (dados instanceof Map<?, ?> values) {
      values.forEach(
          (key, value) -> {
            if (key instanceof String stringKey) clienteDados.put(stringKey, value);
          });
    }
    e.setClienteDados(clienteDados);
    if (e.getNome().isBlank() || e.getEmail().isBlank() || !e.getEmail().contains("@")) {
      return ResponseEntity.badRequest().body(Map.of("message", "Informe nome e e-mail válido."));
    }
    return ResponseEntity.status(HttpStatus.CREATED).body(toMap(clientes.save(e)));
  }

  private Map<String, Object> toMap(ClienteEntity e) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("id", e.getId());
    m.put("nome", e.getNome());
    m.put("email", e.getEmail());
    m.put("cliente_dados", e.getClienteDados());
    return m;
  }
}
