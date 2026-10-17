package com.alexai.platform.service;

import com.alexai.platform.persistence.PageEntity;
import com.alexai.platform.persistence.PageRepository;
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

/**
 * Fonte da verdade: Postgres (PageRepository).
 * Modo legado: db/public_pages.json (PERSISTENCE_MODE=legacy-json).
 * Mantém assinatura readPages/writePages como shim para não quebrar controllers.
 */
@Service
public class PublicPageService {

    private final Path databasePath = Paths.get(System.getenv().getOrDefault("PUBLIC_PAGE_DB_PATH", "db/public_pages.json"));
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final PageRepository pages;
    private final String persistenceMode;

    public PublicPageService(@org.springframework.beans.factory.annotation.Autowired(required = false) PageRepository pages,
                             @Value("${alex.persistence-mode:postgres}") String persistenceMode) {
        this.pages = pages;
        this.persistenceMode = persistenceMode;
    }

    private boolean usePostgres() {
        return pages != null && !"legacy-json".equalsIgnoreCase(persistenceMode);
    }

    public List<Map<String, Object>> readPages() {
        if (usePostgres()) {
            List<Map<String, Object>> out = new ArrayList<>();
            for (PageEntity e : pages.findByDeletedAtIsNullOrderByCreatedAtDesc()) out.add(toMap(e));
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

    public void writePages(List<Map<String, Object>> newPages) throws IOException {
        if (usePostgres()) {
            // Shim de compatibilidade: sincroniza lista completa (usado só em rollback/migração).
            // Caminho normal de escrita é PageCommandService via savePage/deletePage.
            for (Map<String, Object> p : newPages) savePage(p);
            return;
        }
        Path parent = databasePath.getParent();
        if (parent != null) Files.createDirectories(parent);
        objectMapper.writeValue(databasePath.toFile(), newPages);
    }

    public Map<String, Object> savePage(Map<String, Object> page) {
        if (!usePostgres()) {
            try {
                List<Map<String, Object>> all = readPages();
                all.removeIf(x -> String.valueOf(x.get("id")).equals(String.valueOf(page.get("id"))));
                all.add(page);
                writePages(all);
            } catch (IOException e) { throw new RuntimeException(e); }
            return page;
        }
        PageEntity e = new PageEntity();
        e.setId(String.valueOf(page.get("id")));
        e.setSlug(String.valueOf(page.get("slug")));
        e.setTitle(String.valueOf(page.getOrDefault("title", "")));
        e.setContent(String.valueOf(page.getOrDefault("content", "")));
        e.setOwnerEmail(String.valueOf(page.getOrDefault("ownerEmail", "")).toLowerCase());
        Object created = page.get("createdAt");
        e.setCreatedAt(created instanceof Number n ? n.longValue() : System.currentTimeMillis());
        e.setDeletedAt(null);
        pages.save(e);
        return toMap(e);
    }

    public void softDeleteBySlug(String slug) {
        if (!usePostgres()) {
            try {
                List<Map<String, Object>> all = readPages();
                all.removeIf(x -> slug.equalsIgnoreCase(String.valueOf(x.get("slug"))));
                writePages(all);
            } catch (IOException e) { throw new RuntimeException(e); }
            return;
        }
        pages.findBySlugIgnoreCaseAndDeletedAtIsNull(slug).ifPresent(e -> {
            e.setDeletedAt(java.time.OffsetDateTime.now());
            pages.save(e);
        });
    }

    public boolean existsSlug(String slug) {
        if (!usePostgres()) {
            return readPages().stream().anyMatch(p -> slug.equalsIgnoreCase(String.valueOf(p.get("slug"))));
        }
        return pages.existsBySlugIgnoreCaseAndDeletedAtIsNull(slug);
    }

    public Map<String, Object> findBySlug(String slug) {
        if (usePostgres()) {
            return pages.findBySlugIgnoreCaseAndDeletedAtIsNull(slug).map(this::toMap).orElse(null);
        }
        return readPages().stream()
                .filter(page -> slug.equalsIgnoreCase(String.valueOf(page.get("slug"))))
                .findFirst()
                .orElse(null);
    }

    private Map<String, Object> toMap(PageEntity e) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", e.getId());
        m.put("slug", e.getSlug());
        m.put("title", e.getTitle());
        m.put("content", e.getContent());
        m.put("ownerEmail", e.getOwnerEmail());
        m.put("createdAt", e.getCreatedAt());
        return m;
    }
}

