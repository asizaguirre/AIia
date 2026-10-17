package com.alexai.platform.service;

import com.alexai.platform.persistence.AccessRequestEntity;
import com.alexai.platform.persistence.AccessRequestRepository;
import com.alexai.platform.persistence.UserEntity;
import com.alexai.platform.persistence.UserRepository;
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
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Fonte da verdade: Postgres. Legado: db/users.json + db/access_requests.json.
 */
@Service
public class UserAccessService {

    private final Path databasePath = Paths.get(System.getenv().getOrDefault("USER_DB_PATH", "db/users.json"));
    private final Path requestsPath = Paths.get(System.getenv().getOrDefault("ACCESS_REQUESTS_PATH", "db/access_requests.json"));
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final UserRepository usersRepo;
    private final AccessRequestRepository requestsRepo;
    private final String persistenceMode;

    public UserAccessService(@org.springframework.beans.factory.annotation.Autowired(required = false) UserRepository usersRepo,
                             @org.springframework.beans.factory.annotation.Autowired(required = false) AccessRequestRepository requestsRepo,
                             @Value("${alex.persistence-mode:postgres}") String persistenceMode) {
        this.usersRepo = usersRepo;
        this.requestsRepo = requestsRepo;
        this.persistenceMode = persistenceMode;
    }

    private boolean usePostgres() {
        return usersRepo != null && requestsRepo != null && !"legacy-json".equalsIgnoreCase(persistenceMode);
    }

    public synchronized List<Map<String, Object>> readUsers() {
        if (usePostgres()) {
            List<Map<String, Object>> out = new ArrayList<>();
            for (UserEntity u : usersRepo.findAll()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", u.getId()); m.put("email", u.getEmail());
                m.put("name", u.getName()); m.put("createdAt", u.getCreatedAt());
                out.add(m);
            }
            return out;
        }
        File file = databasePath.toFile();
        if (!file.exists()) return new ArrayList<>();
        try {
            return objectMapper.readValue(file, new TypeReference<>() {});
        } catch (IOException exception) {
            return new ArrayList<>();
        }
    }

    public synchronized void writeUsers(List<Map<String, Object>> users) throws IOException {
        if (usePostgres()) {
            for (Map<String, Object> u : users) upsertUser(u);
            return;
        }
        Path parent = databasePath.getParent();
        if (parent != null) Files.createDirectories(parent);
        objectMapper.writeValue(databasePath.toFile(), users);
    }

    private void upsertUser(Map<String, Object> u) {
        String email = String.valueOf(u.get("email")).trim().toLowerCase();
        Optional<UserEntity> existing = usersRepo.findByEmailIgnoreCase(email);
        UserEntity e = existing.orElseGet(UserEntity::new);
        if (e.getId() == null) e.setId(String.valueOf(u.getOrDefault("id", String.valueOf(System.currentTimeMillis()))));
        e.setEmail(email);
        e.setName(String.valueOf(u.getOrDefault("name", email)));
        Object created = u.get("createdAt");
        e.setCreatedAt(created instanceof Number n ? n.longValue() : System.currentTimeMillis());
        usersRepo.save(e);
    }

    public boolean isAllowed(String email) {
        if (email == null || email.isBlank()) return false;
        if (usePostgres()) return usersRepo.existsByEmailIgnoreCase(email.trim());
        return readUsers().stream().anyMatch(user -> email.trim().equalsIgnoreCase(String.valueOf(user.get("email")).trim()));
    }

    public synchronized List<Map<String, Object>> readRequests() {
        if (usePostgres()) {
            List<Map<String, Object>> out = new ArrayList<>();
            for (AccessRequestEntity r : requestsRepo.findAll()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", r.getId()); m.put("email", r.getEmail());
                m.put("name", r.getName()); m.put("status", r.getStatus());
                m.put("createdAt", r.getCreatedAt());
                out.add(m);
            }
            return out;
        }
        File file = requestsPath.toFile();
        if (!file.exists()) return new ArrayList<>();
        try {
            return objectMapper.readValue(file, new TypeReference<>() {});
        } catch (IOException exception) {
            return new ArrayList<>();
        }
    }

    public synchronized void writeRequests(List<Map<String, Object>> requests) throws IOException {
        if (usePostgres()) return; // escrita via add/approve/reject
        Path parent = requestsPath.getParent();
        if (parent != null) Files.createDirectories(parent);
        objectMapper.writeValue(requestsPath.toFile(), requests);
    }

    public synchronized boolean addAccessRequest(String email, String name) {
        if (email == null || email.isBlank() || !email.contains("@")) return false;
        String cleanEmail = email.trim().toLowerCase();
        String cleanName = (name == null || name.isBlank()) ? cleanEmail : name.trim();

        // If already allowed as a user, no need to add request
        if (isAllowed(cleanEmail)) return false;

        if (usePostgres()) {
            if (requestsRepo.findByEmailIgnoreCase(cleanEmail).isPresent()) return false;
            AccessRequestEntity r = new AccessRequestEntity();
            r.setId(String.valueOf(System.currentTimeMillis()));
            r.setEmail(cleanEmail); r.setName(cleanName);
            r.setStatus("PENDING"); r.setCreatedAt(System.currentTimeMillis());
            requestsRepo.save(r);
            return true;
        }
        List<Map<String, Object>> requests = readRequests();
        boolean alreadyPending = requests.stream().anyMatch(req -> cleanEmail.equalsIgnoreCase(String.valueOf(req.get("email"))));
        if (alreadyPending) {
            return false;
        }

        Map<String, Object> newReq = new HashMap<>();
        newReq.put("id", String.valueOf(System.currentTimeMillis()));
        newReq.put("email", cleanEmail);
        newReq.put("name", cleanName);
        newReq.put("createdAt", System.currentTimeMillis());
        newReq.put("status", "PENDING");
        requests.add(newReq);

        try {
            writeRequests(requests);
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    public synchronized Map<String, Object> approveRequest(String id) throws IOException {
        if (usePostgres()) {
            Optional<AccessRequestEntity> match = requestsRepo.findById(id);
            if (match.isEmpty()) return null;
            AccessRequestEntity req = match.get();
            Map<String, Object> u = new LinkedHashMap<>();
            u.put("id", String.valueOf(System.currentTimeMillis()));
            u.put("email", req.getEmail()); u.put("name", req.getName());
            u.put("createdAt", System.currentTimeMillis());
            upsertUser(u);
            requestsRepo.deleteById(id);
            return u;
        }
        List<Map<String, Object>> requests = readRequests();
        Optional<Map<String, Object>> match = requests.stream()
                .filter(req -> id.equals(String.valueOf(req.get("id"))))
                .findFirst();

        if (match.isEmpty()) {
            return null;
        }

        Map<String, Object> req = match.get();
        String email = String.valueOf(req.get("email")).trim().toLowerCase();
        String name = String.valueOf(req.get("name")).trim();

        // Add to users if not already existing
        List<Map<String, Object>> users = readUsers();
        boolean alreadyExists = users.stream().anyMatch(u -> email.equalsIgnoreCase(String.valueOf(u.get("email"))));
        Map<String, Object> newUser = new HashMap<>();
        if (!alreadyExists) {
            newUser.put("id", String.valueOf(System.currentTimeMillis()));
            newUser.put("email", email);
            newUser.put("name", name.isBlank() ? email : name);
            newUser.put("createdAt", System.currentTimeMillis());
            users.add(newUser);
            writeUsers(users);
        } else {
            newUser = users.stream().filter(u -> email.equalsIgnoreCase(String.valueOf(u.get("email")))).findFirst().orElse(req);
        }

        // Remove from requests list
        requests.removeIf(r -> id.equals(String.valueOf(r.get("id"))));
        writeRequests(requests);

        return newUser;
    }

    public synchronized boolean rejectRequest(String id) throws IOException {
        if (usePostgres()) {
            if (!requestsRepo.existsById(id)) return false;
            requestsRepo.deleteById(id);
            return true;
        }
        List<Map<String, Object>> requests = readRequests();
        boolean removed = requests.removeIf(r -> id.equals(String.valueOf(r.get("id"))));
        if (removed) {
            writeRequests(requests);
        }
        return removed;
    }
}
