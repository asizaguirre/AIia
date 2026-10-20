package com.alexai.platform.cqrs;

import com.alexai.platform.service.PublicPageService;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * LADO DE ESCRITA do CQRS (Command).
 * Fonte da verdade: Postgres (via PublicPageService).
 * 1. Valida e persiste no Postgres.
 * 2. Publica evento para a projeção (Elasticsearch) — caminho quente <2s.
 *    O Logstash (data-node) cuida só do CDC frio de `clientes`, não de pages.
 */
@Service
public class PageCommandService {

    public static final String INDEX = "public_pages";

    private final PublicPageService publicPageService;   // fonte da verdade (Postgres)
    private final PageProjectionPublisher projectionPublisher;

    public PageCommandService(PublicPageService publicPageService,
                              PageProjectionPublisher projectionPublisher) {
        this.publicPageService = publicPageService;
        this.projectionPublisher = projectionPublisher;
    }

    /** Cria uma nova página de produto. */
    public Map<String, Object> createPage(String slug, String title, String content, String ownerEmail) throws IOException {
        if (publicPageService.existsSlug(slug)) {
            throw new IllegalArgumentException("Este endpoint já está em uso.");
        }

        Map<String, Object> page = new HashMap<>();
        page.put("id", String.valueOf(System.currentTimeMillis()));
        page.put("slug", slug);
        page.put("title", title);
        page.put("content", content);
        page.put("ownerEmail", ownerEmail.trim().toLowerCase());
        page.put("createdAt", System.currentTimeMillis());

        publicPageService.savePage(page);

        // Evento: atualiza a projeção de leitura
        projectionPublisher.publishUpsert(page);
        return page;
    }

    /** Atualiza uma página existente (dono ou admin). */
    public Map<String, Object> updatePage(String slug, String newSlug, String title, String content, String requesterEmail, boolean isAdmin) throws IOException {
        Map<String, Object> page = publicPageService.findBySlug(slug);

        if (page == null) throw new IllegalArgumentException("Página não encontrada.");
        if (!isAdmin && !requesterEmail.equalsIgnoreCase(String.valueOf(page.get("ownerEmail")))) {
            throw new SecurityException("Você não tem permissão para editar esta página.");
        }

        String finalSlug = (newSlug == null || newSlug.isBlank()) ? slug : newSlug;
        if (!finalSlug.equalsIgnoreCase(slug) && publicPageService.existsSlug(finalSlug)) {
            throw new IllegalArgumentException("Este endpoint já está em uso.");
        }

        page.put("slug", finalSlug);
        page.put("title", title);
        page.put("content", content);
        page.put("updatedAt", System.currentTimeMillis());
        publicPageService.savePage(page);

        projectionPublisher.publishUpsert(page);
        return page;
    }

    /** Remove uma página (dono ou admin). Soft-delete no Postgres + delete no ES. */
    public void deletePage(String slug, String requesterEmail, boolean isAdmin) throws IOException {
        Map<String, Object> page = publicPageService.findBySlug(slug);

        if (page == null) throw new IllegalArgumentException("Página não encontrada.");
        if (!isAdmin && !requesterEmail.equalsIgnoreCase(String.valueOf(page.get("ownerEmail")))) {
            throw new SecurityException("Você não tem permissão para remover esta página.");
        }

        publicPageService.softDeleteBySlug(slug);

        projectionPublisher.publishDelete(String.valueOf(page.get("id")));
    }

    /** Reindexa todas as páginas da fonte da verdade para o Elasticsearch. */
    public int rebuildProjection() throws IOException {
        List<Map<String, Object>> pages = publicPageService.readPages();
        for (Map<String, Object> page : pages) {
            projectionPublisher.publishUpsert(page);
        }
        return pages.size();
    }
}