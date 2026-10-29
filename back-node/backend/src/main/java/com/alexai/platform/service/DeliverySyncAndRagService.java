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
    private final IfoodIntegrationService ifood;
    private final UberEatsIntegrationService uberEats;

    public DeliverySyncAndRagService(
            JdbcTemplate jdbc,
            ElasticsearchClient es,
            IfoodIntegrationService ifood,
            UberEatsIntegrationService uberEats) {
        this.jdbc = jdbc;
        this.es = es;
        this.ifood = ifood;
        this.uberEats = uberEats;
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
        return publishToAllPlatforms(tenantId, true);
    }

    /** Evita sobrescrever menus Uber Eats como efeito colateral de uma edição local de produto. */
    public Map<String, Object> publishCatalogAfterLocalEdit(String tenantId) {
        return publishToAllPlatforms(tenantId, false);
    }

    private Map<String, Object> publishToAllPlatforms(String tenantId, boolean includeUberEats) {
        List<Map<String, Object>> platforms = jdbc.query("""
                SELECT platform, status, merchant_id, logistics_mode
                FROM tenant_delivery_integrations
                WHERE tenant_id = ?
                """, (rs, row) -> Map.of(
                "platform", rs.getString("platform"),
                "status", rs.getString("status"),
                "merchant_id", rs.getString("merchant_id")
        ), tenantId);

        Map<String, Object> results = new LinkedHashMap<>();
        int successCount = 0;

        for (Map<String, Object> p : platforms) {
            String platform = String.valueOf(p.get("platform")).toUpperCase();
            if ("IFOOD".equals(platform)) {
                try {
                    Map<String, Object> ifoodRes = ifood.syncCatalog(tenantId);
                    results.put(platform, Map.of("status", "SUCCESS", "details", ifoodRes));
                    successCount++;
                } catch (Exception e) {
                    results.put(platform, Map.of("status", "FAILED", "error", e.getMessage()));
                }
            } else if ("UBER_EATS".equals(platform)) {
                if (!includeUberEats) {
                    results.put(platform, Map.of(
                            "status", "EXPLICIT_SYNC_REQUIRED",
                            "message", "O cardápio Uber Eats é substituído integralmente; publique-o pela ação explícita."));
                    continue;
                }
                if (!"ACTIVE".equals(p.get("status"))) {
                    results.put(platform, Map.of(
                            "status", "PENDING_AUTHORIZATION",
                            "message", "Valide a conexão e o acesso à loja de teste Uber Eats antes de publicar."));
                    continue;
                }
                try {
                    Map<String, Object> uberEatsResult = uberEats.syncCatalog(tenantId);
                    results.put(platform, Map.of("status", "SUCCESS", "details", uberEatsResult));
                    successCount++;
                } catch (Exception e) {
                    results.put(platform, Map.of("status", "FAILED", "error", e.getMessage()));
                }
            } else {
                results.put(platform, Map.of(
                        "status", "NOT_IMPLEMENTED",
                        "message", "Nenhuma chamada foi feita à plataforma: o adaptador " + platform + " ainda não está implementado."
                ));
            }
        }

        return Map.of(
                "total_platforms", platforms.size(),
                "synced_platforms", successCount,
                "platform_details", results
        );
    }
}
