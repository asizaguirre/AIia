package com.alexai.platform.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.*;

@Service
public class MarketTrendsService {

    private final JdbcTemplate jdbc;

    public MarketTrendsService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Garante dados iniciais de tendências de busca do comércio para alimentação, mercado e farmácia
     */
    public void ensureInitialMarketData() {
        try {
            Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM delivery_market_trends", Integer.class);
            if (count != null && count > 0) return;

            List<Map<String, Object>> trends = List.of(
                    Map.of("segment", "alimentacao", "platform", "IFOOD", "category", "Burgers Artesanais", "keyword", "Smash Burger Duplo", "score", 98, "growth", 24.5, "action", "Alta demanda noturna. Incluir combos com batata e refrigerante."),
                    Map.of("segment", "alimentacao", "platform", "RAPPI", "category", "Pizzas & Calzones", "keyword", "Pizza Fermentação Natural", "score", 92, "growth", 18.2, "action", "Forte crescimento aos finais de semana."),
                    Map.of("segment", "alimentacao", "platform", "99FOOD", "category", "Marmitas & Almoço", "keyword", "Prato Feito Executivo / Frango Grelhado", "score", 95, "growth", 31.0, "action", "Pico das 11h30 às 14h. Ideal para ticket médio acessível."),
                    Map.of("segment", "alimentacao", "platform", "UBER_EATS", "category", "Doces & Sobremesas", "keyword", "Açaí no Copo 500ml", "score", 89, "growth", 15.8, "action", "Aumentar opções de adicionais (leite em pó, paçoca)."),
                    Map.of("segment", "mercado", "platform", "RAPPI", "category", "Bebidas", "keyword", "Cerveja Artesanal e Gelo", "score", 91, "growth", 22.0, "action", "Venda casada com petiscos e entrega rápida Turbo."),
                    Map.of("segment", "farmacia", "platform", "IFOOD", "category", "Cuidados Pessoais", "keyword", "Protetor Solar e Hidratante", "score", 84, "growth", 12.3, "action", "Itens de reposição frequente com boa margem.")
            );

            for (Map<String, Object> t : trends) {
                jdbc.update("""
                        INSERT INTO delivery_market_trends
                          (segment, platform, product_category, keyword, search_volume_score, trending_growth_pct, recommended_action)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """, t.get("segment"), t.get("platform"), t.get("category"), t.get("keyword"),
                        t.get("score"), t.get("growth"), t.get("action"));
            }
        } catch (Exception ignored) {
            // Em caso de tabela ainda sendo populada
        }
    }

    public List<Map<String, Object>> getTrendsForSegment(String segment) {
        ensureInitialMarketData();
        String targetSegment = (segment == null || segment.isBlank()) ? "alimentacao" : segment.toLowerCase().trim();
        return jdbc.query("""
                SELECT platform, product_category, keyword, search_volume_score, trending_growth_pct, recommended_action
                FROM delivery_market_trends
                WHERE lower(segment) = ? OR segment = 'alimentacao'
                ORDER BY search_volume_score DESC
                LIMIT 10
                """, (rs, i) -> Map.of(
                "platform", rs.getString("platform"),
                "product_category", rs.getString("product_category"),
                "keyword", rs.getString("keyword"),
                "search_volume_score", rs.getInt("search_volume_score"),
                "trending_growth_pct", rs.getBigDecimal("trending_growth_pct"),
                "recommended_action", rs.getString("recommended_action")
        ), targetSegment);
    }
}
