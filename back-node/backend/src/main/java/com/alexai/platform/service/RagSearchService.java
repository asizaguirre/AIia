package com.alexai.platform.service;

import com.alexai.platform.client.OllamaClient;
import com.alexai.platform.cqrs.ElasticsearchClient;
import com.alexai.platform.cqrs.PageCommandService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * RAG sobre Elasticsearch (Data-Node): BM25 + kNN vetorial com Isolamento por Tenant Token.
 */
@Service
public class RagSearchService {

    private final ElasticsearchClient es;
    private final OllamaClient ollama;
    private final ObjectMapper mapper;
    private final RestTemplate rest = new RestTemplate();

    public RagSearchService(ElasticsearchClient es, OllamaClient ollama, ObjectMapper mapper) {
        this.es = es;
        this.ollama = ollama;
        this.mapper = mapper;
    }

    public void indexPageEmbedding(String id, Map<String, Object> page) {
        indexPageEmbedding(id, page, null);
    }

    public void indexPageEmbedding(String id, Map<String, Object> page, String tenantId) {
        if (!es.isEnabled()) return;
        List<Float> vec = ollama.embed(
                String.valueOf(page.getOrDefault("title", "")) + "\n"
                        + String.valueOf(page.getOrDefault("content", "")));
        if (vec.isEmpty()) return;
        Map<String, Object> doc = new java.util.LinkedHashMap<>(page);
        doc.put("embedding", vec);
        if (tenantId != null && !tenantId.isBlank()) {
            doc.put("tenant_id", tenantId);
        }
        es.index(PageCommandService.INDEX, id, doc);
    }

    public List<Map<String, Object>> hybridSearch(String query, String ownerEmail, boolean isAdmin) {
        return hybridSearch(query, ownerEmail, isAdmin, null);
    }

    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> hybridSearch(String query, String ownerEmail, boolean isAdmin, String tenantId) {
        List<Float> vec = ollama.embed(query);

        Map<String, Object> bool = new java.util.LinkedHashMap<>();
        bool.put("must", List.of(Map.of("multi_match", Map.of(
                "query", query,
                "fields", List.of("title^3", "content")))));
        List<Map<String, Object>> filters = new ArrayList<>();
        if (tenantId != null && !tenantId.isBlank()) {
            filters.add(Map.of("term", Map.of("tenant_id", tenantId)));
        } else if (!isAdmin && ownerEmail != null && !ownerEmail.isBlank()) {
            filters.add(Map.of("term", Map.of("ownerEmail", ownerEmail)));
        }
        if (!filters.isEmpty()) bool.put("filter", filters);

        Map<String, Object> body = new java.util.LinkedHashMap<>();
        body.put("query", Map.of("bool", bool));
        body.put("size", 20);
        if (!vec.isEmpty()) {
            Map<String, Object> knn = new java.util.LinkedHashMap<>();
            knn.put("field", "embedding");
            knn.put("query_vector", vec);
            knn.put("k", 10);
            knn.put("num_candidates", 50);
            if (tenantId != null && !tenantId.isBlank()) {
                knn.put("filter", Map.of("term", Map.of("tenant_id", tenantId)));
            }
            body.put("knn", knn);
        }

        HttpHeaders h = new HttpHeaders();
        h.setContentType(MediaType.APPLICATION_JSON);
        String requestBody;
        try {
            requestBody = mapper.writeValueAsString(body);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Não foi possível montar a consulta RAG.", e);
        }
        Map<String, Object> resp = rest.postForObject(
                es.getUrl() + "/" + PageCommandService.INDEX + "/_search",
                new HttpEntity<>(requestBody, h), Map.class);
        if (resp == null) return List.of();
        Map<String, Object> hits = (Map<String, Object>) resp.get("hits");
        if (hits == null) return List.of();
        List<Map<String, Object>> hitList = (List<Map<String, Object>>) hits.get("hits");
        if (hitList == null) return List.of();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> hit : hitList) {
            Object src = hit.get("_source");
            if (src instanceof Map) {
                Map<String, Object> m = new java.util.LinkedHashMap<>((Map<String, Object>) src);
                m.remove("embedding");
                m.put("_score", hit.get("_score"));
                out.add(m);
            }
        }
        return out;
    }
}
