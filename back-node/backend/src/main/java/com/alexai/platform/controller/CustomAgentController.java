package com.alexai.platform.controller;

import com.alexai.platform.service.AdminAuthService;
import com.alexai.platform.service.CustomAgentService;
import com.alexai.platform.service.UserAccessService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/agents/custom")
public class CustomAgentController {

    @Autowired
    private AdminAuthService adminAuthService;
    
    @Autowired
    private CustomAgentService customAgentService;

    @Autowired
    private UserAccessService userAccessService;

    @GetMapping
    public List<Map<String, Object>> getCustomAgents(@RequestParam String email) {
        boolean admin = adminAuthService.isAdmin(email);
        return customAgentService.readAgents().stream()
                .filter(agent -> admin || email.equalsIgnoreCase(String.valueOf(agent.get("ownerEmail"))))
                .toList();
    }

    @PostMapping
    public ResponseEntity<?> addCustomAgent(@RequestBody Map<String, Object> agentData) throws IOException {
        String email = String.valueOf(agentData.getOrDefault("email", ""));
        if (!adminAuthService.isAdmin(email) && !userAccessService.isAllowed(email)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Faça login com um usuário autorizado antes de criar agentes."));
        }

        List<Map<String, Object>> agents = customAgentService.readAgents();
        
        Map<String, Object> newAgent = new HashMap<>(agentData);
        // Generate a simple ID
        newAgent.remove("email");
        newAgent.put("ownerEmail", email.trim().toLowerCase());
        newAgent.put("id", String.valueOf(System.currentTimeMillis()));
        newAgent.put("createdAt", System.currentTimeMillis());

        agents.add(newAgent);
        customAgentService.writeAgents(agents);
        return ResponseEntity.status(HttpStatus.CREATED).body(newAgent);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, String>> deleteCustomAgent(@PathVariable String id, @RequestBody Map<String, String> body) {
        String email = body.getOrDefault("email", "");

        Map<String, Object> target = customAgentService.readAgents().stream()
            .filter(agent -> id.equals(String.valueOf(agent.get("id"))))
            .findFirst().orElse(null);
        if (target == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("status", "NOT_FOUND", "message", "Agente não encontrado."));
        }
        if (!adminAuthService.isAdmin(email) && !email.equalsIgnoreCase(String.valueOf(target.get("ownerEmail")))) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("status", "DENIED", "message", "Apenas o proprietário ou um administrador pode remover este agente."));
        }

        List<Map<String, Object>> agents = customAgentService.readAgents();
        boolean removed = agents.removeIf(agent -> id.equals(agent.get("id")));

        if (removed) {
            try {
                customAgentService.writeAgents(agents);
                return ResponseEntity.ok(Map.of("status", "SUCCESS", "message", "Agente removido com sucesso."));
            } catch (IOException e) {
                return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                        .body(Map.of("status", "ERROR", "message", "Erro ao salvar a exclusão."));
            }
        } else {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("status", "NOT_FOUND", "message", "Agente não encontrado."));
        }
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateCustomAgent(@PathVariable String id, @RequestBody Map<String, String> body) throws IOException {
        String email = body.getOrDefault("email", "").trim().toLowerCase();
        String name = body.getOrDefault("name", "").trim();
        String role = body.getOrDefault("role", "").trim();
        if (name.isBlank() || role.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Informe o nome e o comportamento do agente."));
        }

        List<Map<String, Object>> agents = customAgentService.readAgents();
        Map<String, Object> target = agents.stream()
                .filter(agent -> id.equals(String.valueOf(agent.get("id"))))
                .findFirst().orElse(null);
        if (target == null) {
            return ResponseEntity.notFound().build();
        }
        if (!adminAuthService.isAdmin(email) && !email.equalsIgnoreCase(String.valueOf(target.get("ownerEmail")))) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Apenas o proprietário ou um administrador pode editar este agente."));
        }

        target.put("name", name);
        target.put("role", role);
        target.put("updatedAt", System.currentTimeMillis());
        customAgentService.writeAgents(agents);
        return ResponseEntity.ok(target);
    }
}
