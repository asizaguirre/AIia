package com.alexai.platform.service;

import com.alexai.platform.persistence.CustomAgentEntity;
import com.alexai.platform.persistence.CustomAgentRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Fonte da verdade: Postgres. Legado: CUSTOM_AGENTS_PATH ou db/custom_agents.json. */
@Service
public class CustomAgentService {

    private final Path dbPath;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final CustomAgentRepository agents;
    private final String persistenceMode;

    public CustomAgentService(@org.springframework.beans.factory.annotation.Autowired(required = false) CustomAgentRepository agents,
                              @Value("${alex.persistence-mode:postgres}") String persistenceMode) {
        String configured = System.getenv().getOrDefault("CUSTOM_AGENTS_PATH", "db/custom_agents.json");
        // Compat: código antigo usava caminho absoluto /IA/...; cai para relativo se não existir.
        Path p = Paths.get(configured);
        if (!p.toFile().exists() && configured.startsWith("/IA/")) p = Paths.get("db/custom_agents.json");
        this.dbPath = p;
        this.agents = agents;
        this.persistenceMode = persistenceMode;
    }

    private boolean usePostgres() {
        return agents != null && !"legacy-json".equalsIgnoreCase(persistenceMode);
    }

    public List<Map<String, Object>> readAgents() {
        if (usePostgres()) {
            List<Map<String, Object>> out = new ArrayList<>();
            for (CustomAgentEntity e : agents.findAllByOrderByCreatedAtDesc()) out.add(toMap(e));
            return out;
        }
        File file = dbPath.toFile();
        if (!file.exists()) {
            return new ArrayList<>();
        }
        try {
            return objectMapper.readValue(file, new TypeReference<List<Map<String, Object>>>() {});
        } catch (IOException e) {
            return new ArrayList<>();
        }
    }

    public void writeAgents(List<Map<String, Object>> newAgents) throws IOException {
        if (usePostgres()) {
            for (Map<String, Object> a : newAgents) saveAgentMap(a);
            return;
        }
        Path path = dbPath;
        if (path.getParent() != null && !Files.exists(path.getParent())) {
            Files.createDirectories(path.getParent());
        }
        objectMapper.writeValue(path.toFile(), newAgents);
    }

    /** Upsert usado pelo modo Postgres (controllers seguem chamando read/write). */
    public Map<String, Object> saveAgentMap(Map<String, Object> a) {
        CustomAgentEntity e = new CustomAgentEntity();
        e.setId(String.valueOf(a.getOrDefault("id", String.valueOf(System.currentTimeMillis()))));
        e.setName(String.valueOf(a.getOrDefault("name", "agente")));
        e.setRole(String.valueOf(a.getOrDefault("role", "")));
        e.setOwnerEmail(String.valueOf(a.getOrDefault("ownerEmail", "")).toLowerCase());
        Object created = a.get("createdAt");
        e.setCreatedAt(created instanceof Number n ? n.longValue() : System.currentTimeMillis());
        Map<String, Object> cfg = new LinkedHashMap<>(a);
        cfg.remove("id"); cfg.remove("name"); cfg.remove("role");
        cfg.remove("ownerEmail"); cfg.remove("createdAt");
        e.setConfig(cfg);
        agents.save(e);
        return toMap(e);
    }

    private Map<String, Object> toMap(CustomAgentEntity e) {
        Map<String, Object> m = new LinkedHashMap<>();
        if (e.getConfig() != null) m.putAll(e.getConfig());
        m.put("id", e.getId());
        m.put("name", e.getName());
        m.put("role", e.getRole());
        m.put("ownerEmail", e.getOwnerEmail());
        m.put("createdAt", e.getCreatedAt());
        return m;
    }

    public Map<String, Object> getAgentByName(String name) {
        if (name == null || name.isBlank()) return null;
        List<Map<String, Object>> agents = readAgents();
        for (Map<String, Object> agent : agents) {
            if (name.equalsIgnoreCase((String) agent.get("name"))) {
                return agent;
            }
        }
        return null;
    }

    public Map<String, Object> getAgentByNameAndOwner(String name, String ownerEmail) {
        if (name == null || name.isBlank() || ownerEmail == null || ownerEmail.isBlank()) return null;
        return readAgents().stream()
                .filter(agent -> name.equalsIgnoreCase(String.valueOf(agent.get("name"))))
                .filter(agent -> ownerEmail.equalsIgnoreCase(String.valueOf(agent.get("ownerEmail"))))
                .findFirst()
                .orElse(null);
    }
}
