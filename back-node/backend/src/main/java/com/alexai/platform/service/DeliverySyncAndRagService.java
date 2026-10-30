package com.alexai.platform.service;

import com.alexai.platform.cqrs.ElasticsearchClient;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.*;

@Service
public class DeliverySyncAndRagService {

    private final JdbcTemplate jdbc;
    private final ElasticsearchClient es;
    private final DeliveryPlatformAdapterRegistry adapters;

    public DeliverySyncAndRagService(
            JdbcTemplate jdbc,
            ElasticsearchClient es,
            DeliveryPlatformAdapterRegistry adapters) {
        this.jdbc = jdbc;
        this.es = es;
        this.adapters = adapters;
    }

    /**
     * Sincroniza e replica automaticamente um produto para o RAG no Postgres e Elasticsearch
     */
    public void replicateProductToRag(String tenantId, UUID itemId, String name, String description,
                                      String category, BigDecimal price, boolean available) {
        String title = "Produto: " + name + " (" + category + ")";
        String rawContent = String.format(
                "Produto: %s\nCategoria: %s\nPreço: R$ %.2f\nDisponibilidade: %s\nDescrição: %s",
                name, category, price, available ? "Disponível para entrega imediata" : "Esgotado / Indisponível",
                description != null && !description.isBlank() ? description : "Sem detalhes adicionais"
        );

        try {
            // 1. Grava no Banco de Dados (tabela rag_documents)
            jdbc.update("""
                    INSERT INTO rag_documents (tenant_id, title, raw_content, doc_type, is_indexed, updated_at)
                    VALUES (?, ?, ?, 'catalog_item', TRUE, CURRENT_TIMESTAMP)
                    """, tenantId, title, rawContent);

            // 2. Se o Elasticsearch estiver ativo, espelha para o índice rag_knowledge_base
            if (es.isEnabled()) {
                Map<String, Object> doc = new LinkedHashMap<>();
                doc.put("tenant_id", tenantId);
                doc.put("document_id", itemId.toString());
                doc.put("title", title);
                doc.put("content", rawContent);
                doc.put("metadata", Map.of(
                        "category", category,
                        "price", price.doubleValue(),
                        "available", available,
                        "item_id", itemId.toString()
                ));
                doc.put("updated_at", new Date());
                es.index("rag_knowledge_base", tenantId + "_" + itemId, doc);
            }
        } catch (Exception ignored) {
            // Silencioso se o schema ainda estiver rodando migrations
        }
    }

    /** Publica nas plataformas com adaptador implementado e informa quais ainda não suportam envio. */
    public Map<String, Object> publishToAllPlatforms(String tenantId) {
        return publishToSelectedPlatforms(tenantId, null);
    }

    /** A lista nula publica em todas; uma lista vazia não publica em nenhuma. */
    public Map<String, Object> publishToSelectedPlatforms(String tenantId, List<String> targetPlatforms) {
        if (targetPlatforms != null && targetPlatforms.isEmpty()) {
            return Map.of(
                    "total_platforms", 0,
                    "synced_platforms", 0,
                    "platform_details", Map.of());
        }
        List<Map<String, Object>> platforms = jdbc.query("""
                SELECT platform
                FROM tenant_delivery_integrations
                WHERE tenant_id = ?
                """, (rs, row) -> Map.of(
                "platform", rs.getString("platform")
        ), tenantId);

        List<String> normalizedTargets = targetPlatforms == null ? List.of()
                : targetPlatforms.stream().map(String::toUpperCase).toList();

        Map<String, Object> results = new LinkedHashMap<>();
        int successCount = 0;
        int consideredCount = 0;

        for (Map<String, Object> p : platforms) {
            String platform = String.valueOf(p.get("platform")).toUpperCase();
            if (targetPlatforms != null && !normalizedTargets.contains(platform)) {
                continue; // pula plataformas que o usuário optou por não publicar para este item
            }
            consideredCount++;
            try {
                Map<String, Object> result = adapters.syncCatalog(platform, tenantId);
                results.put(platform, Map.of("status", "SUCCESS", "details", result));
                successCount++;
            } catch (UnsupportedOperationException exception) {
                results.put(platform, Map.of(
                        "status", "NOT_IMPLEMENTED",
                        "message", "Esta integração ainda não possui uma operação de sincronização disponível."
                ));
            } catch (RuntimeException exception) {
                results.put(platform, Map.of(
                        "status", "FAILED",
                        "message", "A sincronização não foi concluída."
                ));
            }
        }

        return Map.of(
                "total_platforms", consideredCount,
                "synced_platforms", successCount,
                "platform_details", results
        );
    }

    public Map<String, Object> publishCatalogAfterLocalEdit(String tenantId) {
        return publishToAllPlatforms(tenantId);
    }

    public Map<String, Object> publishCatalogAfterLocalEdit(String tenantId, List<String> targetPlatforms) {
        return publishToSelectedPlatforms(tenantId, targetPlatforms);
    }
}
