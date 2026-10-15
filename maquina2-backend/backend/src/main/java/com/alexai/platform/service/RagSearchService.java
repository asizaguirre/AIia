package com.alexai.platform.service;

import com.alexai.platform.client.OllamaClient;
import com.alexai.platform.cqrs.ElasticsearchClient;
import com.alexai.platform.cqrs.PageCommandService;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * RAG sobre Elasticsearch (Máquina 1): BM25 + kNN vetorial (nomic-embed-text).
 * Substitui a leitura de *.meta.json / caminhos /IA absolutos do AgentService.
 */
@Service
public class RagSearchService {

    private final ElasticsearchClient es;
    private final OllamaClient ollama;
    private final RestTemplate rest = new RestTemplate();

    public RagSearchService(ElasticsearchClient es, OllamaClient ollama) {
        this.es = es;
        this.ollama = ollama;
    }

    public void indexPageEmbedding(String id, Map<String, Object> page) {
        if (!es.isEnabled()) return;
        List<Float> vec = ollama.embed(
                String.valueOf(page.getOrDefault("title", "")) + "\n"
                        + String.valueOf(page.getOrDefault("content", "")));
        if (vec.isEmpty()) return;
        Map<String, Object> doc = new java.util.LinkedHashMap<>(page);
        doc.put("embedding", vec);
        es.index(PageCommandService.INDEX, id, doc);
    }

    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> hybridSearch(String query, String ownerEmail, boolean isAdmin) {
        List<Float> vec = ollama.embed(query);
        String ownerFilter = isAdmin ? ""
                : ",{\"filter\":[{\"term\":{\"ownerEmail\":\"" + ownerEmail.replace("\"", "\\\"") + "\"}}]}";
        String knn = vec.isEmpty() ? ""
                : ",\"knn\":{\"field\":\"embedding\",\"query_vector\":" + vec
                + ",\"k\":10,\"num_candidates\":50" + ownerFilter + "}";
        String body = "{\"query\":{\"bool\":{\"must\":[{\"multi_match\":{\"query\":\""
                + query.replace("\"", "\\\"") + "\",\"fields\":[\"title^3\",\"content\"]}}]"
                + ownerFilter + "}},\"size\":20" + knn + "}";
        try {
            HttpHeaders h = new HttpHeaders();
            h.setContentType(MediaType.APPLICATION_JSON);
            Map<String, Object> resp = rest.postForObject(
                    es.getUrl() + "/" + PageCommandService.INDEX + "/_search",
                    new HttpEntity<>(body, h), Map.class);
            if (resp == null) return List.of();
            Map<String, Object> hits = (Map<String, Object>) resp.get("hits");
            List<Map<String, Object>> hitList = (List<Map<String, Object>>) hits.get("hits");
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
        } catch (Exception ex) {
            return List.of();
        }
    }
}
