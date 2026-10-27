package com.alexai.platform.service;

import com.alexai.platform.client.OllamaClient;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
public class PublicMenuAssistantService {

    private static final Pattern NON_WORD = Pattern.compile("[^\\p{L}\\p{N}]+");
    private static final Set<String> IGNORED_TERMS = Set.of(
            "a", "as", "o", "os", "um", "uma", "uns", "umas", "de", "do", "da", "dos", "das",
            "e", "que", "qual", "quais", "como", "me", "sobre", "tem", "no", "na", "nos", "nas",
            "para", "por", "quanto", "custa", "preco", "valor", "produto", "produtos", "item",
            "itens", "cardapio", "menu", "mais", "opcao", "opcoes", "lista", "mostrar", "mostra",
            "ver", "quero", "saber", "fala", "fale", "diga", "favor", "poderia", "pode", "ser",
            "ter", "vem", "leva", "ingrediente", "ingredientes", "qualquer");

    private final DeliveryCarrierOptimizerService carrierService;
    private final OllamaClient ollamaClient;
    private final JdbcTemplate jdbc;

    public PublicMenuAssistantService(DeliveryCarrierOptimizerService carrierService,
                                      OllamaClient ollamaClient,
                                      JdbcTemplate jdbc) {
        this.carrierService = carrierService;
        this.ollamaClient = ollamaClient;
        this.jdbc = jdbc;
    }

    /**
     * Responde usando o agente LLM configurado pelo tenant (se existir um com is_public_chat=true)
     * ou cai no assistente rule-based como fallback eficiente.
     */
    public ChatReply answer(
            String tenantId,
            String question,
            String menuTitle,
            String menuDescription,
            List<CatalogItem> items,
            double distanceKm) {

        // Tenta usar um agente LLM público configurado pelo tenant
        Optional<TenantPublicAgent> publicAgent = findPublicAgent(tenantId);
        if (publicAgent.isPresent()) {
            return answerWithLlm(publicAgent.get(), question, menuTitle, menuDescription, items, distanceKm, tenantId);
        }

        // Fallback: assistente rule-based
        return answerRuleBased(tenantId, question, menuTitle, menuDescription, items, distanceKm);
    }

    /**
     * Resposta via LLM com o agente configurado pelo tenant para o chat público.
     */
    private ChatReply answerWithLlm(TenantPublicAgent agent, String question, String menuTitle,
                                     String menuDescription, List<CatalogItem> items,
                                     double distanceKm, String tenantId) {
        // Monta contexto do catálogo para o LLM
        String catalogContext = items.stream()
                .limit(60)
                .map(item -> "- " + item.name() + " | " + item.category()
                        + " | " + formatPrice(item.price())
                        + (item.description().isBlank() ? "" : " | " + item.description()))
                .collect(Collectors.joining("\n"));

        // Calcula opções de entrega para enriquecer o contexto
        String deliveryContext = "";
        try {
            Map<String, Object> opts = carrierService.calculateBestDelivery(tenantId, distanceKm, BigDecimal.ZERO);
            deliveryContext = "Entregador mais barato: " + opts.get("recommended_carrier")
                    + " por " + opts.get("lowest_delivery_fee") + " (estimado para " + distanceKm + " km).";
        } catch (Exception ignored) {}

        String prompt = """
                Você é %s. Função: %s.
                Responda perguntas dos clientes sobre o cardápio e a loja %s.
                Seja cordial, objetivo e não invente preços, prazos ou políticas não listadas abaixo.
                Se não souber a resposta, diga que não tem essa informação e sugira contato direto com a loja.

                DESCRIÇÃO DA LOJA: %s

                CATÁLOGO DE PRODUTOS:
                %s

                INFORMAÇÕES DE ENTREGA: %s

                PERGUNTA DO CLIENTE: %s
                """.formatted(
                agent.name(), agent.role(),
                menuTitle,
                menuDescription == null || menuDescription.isBlank() ? "não informada" : menuDescription,
                catalogContext.isBlank() ? "Nenhum produto disponível no momento." : catalogContext,
                deliveryContext.isBlank() ? "não disponível" : deliveryContext,
                question);

        try {
            String llmResponse = ollamaClient.generate(prompt);
            return new ChatReply(llmResponse, 0, true);
        } catch (Exception e) {
            // Se o LLM falhar, cai no rule-based
            return answerRuleBased(tenantId, question, menuTitle, menuDescription, items, distanceKm);
        }
    }

    /**
     * Busca o agente configurado como público para o chat do menu de delivery.
     * Usa o primeiro agente tenant encontrado (por criação mais recente).
     */
    private Optional<TenantPublicAgent> findPublicAgent(String tenantId) {
        try {
            List<TenantPublicAgent> agents = jdbc.query("""
                    SELECT agent_id, agent_name, role
                    FROM tenant_n8n_agents
                    WHERE tenant_id = ?
                    ORDER BY created_at ASC
                    LIMIT 1
                    """, (rs, row) -> new TenantPublicAgent(
                    rs.getString("agent_id"),
                    rs.getString("agent_name"),
                    rs.getString("role")), tenantId);
            return agents.isEmpty() ? Optional.empty() : Optional.of(agents.getFirst());
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    public record TenantPublicAgent(String id, String name, String role) {}

    /**
     * Assistente rule-based original — sem LLM, responde rápido com lógica de matching.
     */
    public ChatReply answerRuleBased(
            String tenantId,
            String question,
            String menuTitle,
            String menuDescription,
            List<CatalogItem> items,
            double distanceKm) {
        String normalized = normalize(question);
        Set<String> terms = chatTerms(question);

        if (isCatalogQuestion(normalized)) {

            return new ChatReply(listCatalog(items), Math.min(items.size(), 30));
        }
        if (containsAny(normalized, "entrega", "entregam", "entregar", "faz entrega", "fazem entrega",
                "frete", "taxa de entrega", "prazo de entrega", "tempo de entrega",
                "quanto demora", "demora para entregar")) {
            return new ChatReply(deliveryAnswer(tenantId, distanceKm), 0);
        }
        if (containsAny(normalized, "pix", "cartao", "cartoes", "dinheiro", "pagamento", "pagar")) {
            String publishedInfo = publishedDescription(menuDescription,
                    "pix", "cartao", "dinheiro", "pagamento");
            return new ChatReply(publishedInfo.isBlank()
                    ? "As formas de pagamento não estão cadastradas neste cardápio. Confirme com a loja antes de enviar o pedido."
                    : "Informações de pagamento publicadas pela loja: " + publishedInfo, 0);
        }
        if (containsAny(normalized, "ingrediente", "ingredientes", "alergia", "alergico", "alergen",
                "gluten", "lactose", "vegano", "vegetariano")) {
            List<ScoredItem> matchingItems = matchingItems(items, terms);
            if (!matchingItems.isEmpty()) {
                return new ChatReply("Detalhes cadastrados para o produto:\n" + matchingItems.stream()
                        .map(match -> describeItem(match.item()))
                        .reduce((first, second) -> first + "\n\n" + second)
                        .orElseThrow()
                        + "\nConfirme alergias e restrições diretamente com a loja.", matchingItems.size());
            }
            String publishedInfo = publishedDescription(menuDescription,
                    "ingrediente", "alerg", "gluten", "lactose", "vegano", "vegetariano");
            return new ChatReply(publishedInfo.isBlank()
                    ? "A loja não publicou informações suficientes sobre ingredientes ou alergênicos. "
                    + "Confirme diretamente com a loja antes de fazer o pedido."
                    : "Informações publicadas pela loja: " + publishedInfo
                    + " Para alergias, confirme os ingredientes diretamente com a loja.", 0);
        }
        if (containsAny(normalized, "horario", "horarios", "abre", "fecha", "funcionamento",
                "endereco", "localizacao", "onde fica", "telefone", "contato")) {
            String publishedInfo = publishedDescription(menuDescription,
                    "horario", "abre", "funcionamento", "endereco", "rua", "avenida", "bairro",
                    "localizacao", "telefone", "whatsapp");
            if (!publishedInfo.isBlank()) {
                return new ChatReply("Informações da loja publicadas neste cardápio: " + publishedInfo, 0);
            }
            return new ChatReply(
                    "O horário, endereço e contato da loja não estão publicados neste cardápio. "
                            + "Confirme essas informações diretamente com a loja antes de ir.",
                    0);
        }
        if (containsAny(normalized, "como pedir", "fazer pedido", "realizar pedido", "comprar", "encomendar")) {
            return new ChatReply(
                    "Escolha os produtos no cardápio, ajuste as quantidades e preencha seu nome e telefone. "
                            + "Você também pode incluir observações antes de enviar o pedido; a loja confirmará o recebimento.",
                    0);
        }
        if (containsAny(normalized, "sobre a loja", "sobre esta loja", "descricao da loja", "quem somos")) {
            String description = menuDescription == null || menuDescription.isBlank()
                    ? "A loja ainda não publicou uma descrição."
                    : menuDescription.trim();
            return new ChatReply(menuTitle + ": " + description, 0);
        }
        if (containsAny(normalized, "retirada", "retirar", "buscar na loja", "pegar na loja",
                "buscar pedido", "posso buscar", "retirar meu pedido", "pegar meu pedido")) {
            String publishedInfo = publishedDescription(menuDescription, "retirada", "retirar", "buscar");
            if (!publishedInfo.isBlank()) {
                return new ChatReply("Informação sobre retirada publicada pela loja: " + publishedInfo
                        + " Confirme a disponibilidade com a loja ao fazer o pedido.", 0);
            }
            return new ChatReply(
                    "O cardápio ainda não tem a política de retirada cadastrada. Você pode escrever "
                            + "\"retirada na loja\" nas observações do pedido; a loja precisa confirmar essa opção.",
                    0);
        }
        if (isGreeting(normalized)) {
            return new ChatReply(
                    "Olá! Posso mostrar os produtos e preços, explicar os detalhes cadastrados, "
                            + "estimar a entrega ou orientar como fazer um pedido.",
                    0);
        }

        List<ScoredItem> matches = matchingItems(items, terms);
        if (!matches.isEmpty()) {
            return new ChatReply(matches.stream()
                    .map(match -> describeItem(match.item()))
                    .reduce((first, second) -> first + "\n\n" + second)
                    .orElseThrow(), matches.size());
        }
        if (items.isEmpty()) {
            return new ChatReply(
                    "Ainda não há produtos disponíveis neste cardápio. Posso ajudar com informações da loja "
                            + "que estejam publicadas ou orientar como fazer um pedido.",
                    0);
        }
        if (terms.isEmpty() && containsAny(normalized, "preco", "valor", "custa", "quanto")) {
            return new ChatReply(listCatalog(items), 0);
        }
        return new ChatReply(
                "Não entendi sua dúvida e não quero inventar informações. Posso mostrar o cardápio, "
                        + "detalhar produtos, estimar a entrega ou orientar como pedir. "
                        + "Endereço, horário e retirada só posso confirmar quando a loja os cadastrar.\n\n"
                        + listCatalog(items),
                0);
    }

    private String deliveryAnswer(String tenantId, double distanceKm) {
        Map<String, Object> options = carrierService.calculateBestDelivery(
                tenantId, distanceKm, BigDecimal.ZERO);
        String recommended = String.valueOf(options.get("recommended_carrier"));
        BigDecimal fee = (BigDecimal) options.get("lowest_delivery_fee");
        List<DeliveryCarrierOptimizerService.CarrierQuote> quotes = carrierQuotes(options.get("all_options"));
        String estimatedTime = quotes.stream()
                .filter(DeliveryCarrierOptimizerService.CarrierQuote::isRecommendedCheapest)
                .findFirst()
                .map(quote -> " Prazo estimado: cerca de " + quote.estimatedMinutes() + " minutos.")
                .orElse("");
        StringBuilder answer = new StringBuilder(String.format(
                Locale.forLanguageTag("pt-BR"),
                "Para %.1f km, a estimativa de entrega mais barata é %s: %s. ",
                distanceKm, recommended, formatPrice(fee)));
        answer.append(estimatedTime);
        answer.append("O prazo e a cobertura dependem da confirmação da loja e do endereço.");

        if (quotes.size() > 1) {
            answer.append("\nOutras estimativas: ");
            answer.append(quotes.stream()
                    .filter(quote -> !quote.isRecommendedCheapest())
                    .map(quote -> quote.carrierName() + " " + formatPrice(quote.deliveryFee()))
                    .reduce((first, second) -> first + "; " + second)
                    .orElse("consulte a loja"));
            answer.append('.');
        }
        return answer.toString();
    }

    private List<DeliveryCarrierOptimizerService.CarrierQuote> carrierQuotes(Object rawQuotes) {
        if (!(rawQuotes instanceof List<?> quotes)) return List.of();
        return quotes.stream()
                .filter(DeliveryCarrierOptimizerService.CarrierQuote.class::isInstance)
                .map(DeliveryCarrierOptimizerService.CarrierQuote.class::cast)
                .toList();
    }

    private String listCatalog(List<CatalogItem> items) {
        if (items.isEmpty()) return "Ainda não há produtos disponíveis neste cardápio.";
        return "Estes são os produtos disponíveis:\n" + items.stream()
                .limit(30)
                .map(item -> item.name() + " — " + formatPrice(item.price())
                        + (item.category() == null || item.category().isBlank()
                        ? "" : " (" + item.category() + ")"))
                .reduce((first, second) -> first + "\n" + second)
                .orElse("");
    }

    private String publishedDescription(String description, String... relevantTerms) {
        if (description == null || description.isBlank()) return "";
        String normalizedDescription = normalize(description);
        return Arrays.stream(relevantTerms).map(this::normalize)
                .anyMatch(normalizedDescription::contains) ? description.trim() : "";
    }

    private boolean isCatalogQuestion(String question) {
        return containsAny(question, "o que tem", "que tem", "o que mais", "quais produtos",
                "quais opcoes", "opcoes do", "mostrar produtos", "mostre produtos",
                "ver produtos", "lista de produtos", "cardapio", "menu");
    }

    private boolean isGreeting(String question) {
        return question.matches("^(oi|ola|bom dia|boa tarde|boa noite|tudo bem)[!.? ]*$");
    }

    private boolean containsAny(String value, String... phrases) {
        return Arrays.stream(phrases).anyMatch(value::contains);
    }

    private Set<String> chatTerms(String question) {
        Set<String> terms = new LinkedHashSet<>();
        for (String term : normalize(question).split("\\s+")) {
            if (term.length() > 1 && !IGNORED_TERMS.contains(term)) terms.add(term);
        }
        return terms;
    }

    private int matchScore(CatalogItem item, Set<String> terms) {
        Set<String> nameTerms = chatTerms(item.name());
        Set<String> categoryTerms = chatTerms(item.category());
        Set<String> descriptionTerms = chatTerms(item.description());
        int score = 0;
        for (String term : terms) {
            if (nameTerms.contains(term)) score += 5;
            if (categoryTerms.contains(term)) score += 2;
            if (descriptionTerms.contains(term)) score++;
        }
        return score;
    }

    private List<ScoredItem> matchingItems(List<CatalogItem> items, Set<String> terms) {
        return items.stream()
                .map(item -> new ScoredItem(item, matchScore(item, terms)))
                .filter(item -> item.score() > 0)
                .sorted(Comparator.comparingInt(ScoredItem::score).reversed())
                .limit(3)
                .toList();
    }

    private String describeItem(CatalogItem item) {
        String description = item.description() == null || item.description().isBlank()
                ? "A loja não cadastrou detalhes ou ingredientes para este produto."
                : item.description().trim();
        String category = item.category() == null || item.category().isBlank()
                ? "categoria não informada"
                : "categoria " + item.category();
        return item.name() + " é da " + category + ". "
                + description + " Preço: " + formatPrice(item.price()) + ".";
    }

    private String normalize(String text) {
        if (text == null) return "";
        return NON_WORD.matcher(Normalizer.normalize(text, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT))
                .replaceAll(" ").trim().replaceAll("\\s+", " ");
    }

    private String formatPrice(BigDecimal price) {
        return java.text.NumberFormat.getCurrencyInstance(Locale.forLanguageTag("pt-BR")).format(price);
    }

    /** Exposição pública para o controller obter o nome do agente sem executar o chat. */
    public Optional<String> findPublicAgentName(String tenantId) {
        return findPublicAgent(tenantId).map(TenantPublicAgent::name);
    }

    public record CatalogItem(String name, String description, String category, BigDecimal price) {}

    /**
     * @param poweredByAi true quando a resposta veio do LLM, false quando foi rule-based.
     */
    public record ChatReply(String answer, int catalogHits, boolean poweredByAi) {
        /** Compat. constructor sem flag de IA (rule-based = false). */
        public ChatReply(String answer, int catalogHits) {
            this(answer, catalogHits, false);
        }
    }

    private record ScoredItem(CatalogItem item, int score) {}
}
