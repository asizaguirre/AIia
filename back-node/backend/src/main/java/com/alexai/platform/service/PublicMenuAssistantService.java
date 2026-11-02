/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class PublicMenuAssistantService {

  private static final Logger LOGGER = LoggerFactory.getLogger(PublicMenuAssistantService.class);
  private static final Pattern NON_WORD = Pattern.compile("[^\\p{L}\\p{N}]+");
  private static final Set<String> IGNORED_TERMS =
      Set.of(
          "a",
          "as",
          "o",
          "os",
          "um",
          "uma",
          "uns",
          "umas",
          "de",
          "do",
          "da",
          "dos",
          "das",
          "e",
          "que",
          "qual",
          "quais",
          "como",
          "me",
          "sobre",
          "tem",
          "no",
          "na",
          "nos",
          "nas",
          "para",
          "por",
          "quanto",
          "custa",
          "preco",
          "valor",
          "produto",
          "produtos",
          "item",
          "itens",
          "cardapio",
          "menu",
          "mais",
          "opcao",
          "opcoes",
          "lista",
          "mostrar",
          "mostra",
          "ver",
          "quero",
          "saber",
          "fala",
          "fale",
          "diga",
          "favor",
          "poderia",
          "pode",
          "ser",
          "ter",
          "vem",
          "leva",
          "ingrediente",
          "ingredientes",
          "qualquer");

  private final DeliveryCarrierOptimizerService carrierService;
  private final TenantAgentConversationService conversations;
  private final JdbcTemplate jdbc;

  public PublicMenuAssistantService(
      DeliveryCarrierOptimizerService carrierService,
      TenantAgentConversationService conversations,
      JdbcTemplate jdbc) {
    this.carrierService = carrierService;
    this.conversations = conversations;
    this.jdbc = jdbc;
  }

  /** Responde com o agente tenant usando a mesma execução RAG + Ollama do chat interno. */
  public ChatReply answer(
      String tenantId,
      String question,
      String menuTitle,
      String menuDescription,
      List<CatalogItem> items,
      double distanceKm) {
    return answer(
        tenantId,
        question,
        menuTitle,
        menuDescription,
        items,
        distanceKm,
        List.of(),
        List.of(),
        "");
  }

  public ChatReply answer(
      String tenantId,
      String question,
      String menuTitle,
      String menuDescription,
      List<CatalogItem> items,
      double distanceKm,
      List<CartItem> cart) {
    return answer(
        tenantId, question, menuTitle, menuDescription, items, distanceKm, cart, List.of(), "");
  }

  public ChatReply answer(
      String tenantId,
      String question,
      String menuTitle,
      String menuDescription,
      List<CatalogItem> items,
      double distanceKm,
      List<CartItem> cart,
      List<ConversationTurn> history,
      String latestOrderSummary) {
    return answerWithBehavior(
        tenantId,
        question,
        menuTitle,
        menuDescription,
        items,
        distanceKm,
        cart,
        history,
        latestOrderSummary,
        null,
        "");
  }

  public ChatReply answerWithPublishedBehavior(
      String tenantId,
      String question,
      String menuTitle,
      String menuDescription,
      List<CatalogItem> items,
      double distanceKm,
      List<CartItem> cart,
      List<ConversationTurn> history,
      String latestOrderSummary) {
    PublishedBehavior behavior = findPublishedBehavior(tenantId).orElse(null);
    if (behavior == null) {
      return answer(
          tenantId,
          question,
          menuTitle,
          menuDescription,
          items,
          distanceKm,
          cart,
          history,
          latestOrderSummary);
    }
    TenantPublicAgent agent =
        findPublicAgent(tenantId, behavior.agentId())
            .orElseGet(
                () ->
                    findPublicAgent(tenantId)
                        .orElse(
                            new TenantPublicAgent(
                                "",
                                menuTitle,
                                "Atendimento ao consumidor sobre o cardápio, a loja e pedidos.",
                                "")));
    return answerWithBehavior(
        tenantId,
        question,
        menuTitle,
        menuDescription,
        items,
        distanceKm,
        cart,
        history,
        latestOrderSummary,
        agent,
        behavior.instructions());
  }

  public String testBehavior(
      String tenantId,
      String ownerEmail,
      String agentId,
      String personality,
      String policies,
      String knowledgeBase,
      String question) {
    TenantPublicAgent agent =
        findPublicAgent(tenantId, agentId)
            .orElseThrow(() -> new org.springframework.dao.EmptyResultDataAccessException(1));
    return conversations
        .reply(
            agent.id(),
            agent.name(),
            agent.role(),
            question,
            ownerEmail,
            tenantId,
            "",
            List.of(),
            behaviorInstructions(personality, policies, knowledgeBase))
        .response();
  }

  private ChatReply answerWithBehavior(
      String tenantId,
      String question,
      String menuTitle,
      String menuDescription,
      List<CatalogItem> items,
      double distanceKm,
      List<CartItem> cart,
      List<ConversationTurn> history,
      String latestOrderSummary,
      TenantPublicAgent configuredAgent,
      String behaviorInstructions) {

    List<CartItem> currentCart = cart == null ? List.of() : cart;
    if (isCartQuestion(normalize(question))) {
      return new ChatReply(describeCart(currentCart), currentCart.size());
    }
    if (isOrderStatusQuestion(normalize(question))) {
      return new ChatReply(
          latestOrderSummary == null || latestOrderSummary.isBlank()
              ? "Ainda não há um pedido registrado nesta sessão do cardápio. "
                  + "Se você quer acompanhar um pedido anterior, envie o número do pedido. "
                  + "Se quiser pedir agora, posso ajudar você a escolher os produtos."
              : latestOrderSummary,
          0);
    }
    if (isCatalogQuestion(normalize(question))) {
      return new ChatReply(listCatalog(items), Math.min(items.size(), 30));
    }

    TenantPublicAgent agent =
        Optional.ofNullable(configuredAgent)
            .or(() -> findPublicAgent(tenantId))
            .orElse(
                new TenantPublicAgent(
                    "",
                    menuTitle,
                    "Atendimento ao consumidor sobre o cardápio, a loja e pedidos.",
                    ""));
    return answerWithAgent(
        agent,
        question,
        menuTitle,
        menuDescription,
        items,
        distanceKm,
        tenantId,
        currentCart,
        history == null ? List.of() : history,
        latestOrderSummary == null ? "" : latestOrderSummary,
        behaviorInstructions);
  }

  /** Reutiliza a mesma execução RAG + Ollama do chat interno de agentes. */
  private ChatReply answerWithAgent(
      TenantPublicAgent agent,
      String question,
      String menuTitle,
      String menuDescription,
      List<CatalogItem> items,
      double distanceKm,
      String tenantId,
      List<CartItem> cart,
      List<ConversationTurn> history,
      String latestOrderSummary,
      String behaviorInstructions) {
    // Monta contexto do catálogo para o LLM
    String catalogContext =
        items.stream()
            .limit(60)
            .map(
                item ->
                    "- "
                        + item.name()
                        + " | "
                        + item.category()
                        + " | "
                        + formatPrice(item.price())
                        + (item.description().isBlank() ? "" : " | " + item.description()))
            .collect(Collectors.joining("\n"));

    // Calcula opções de entrega para enriquecer o contexto
    String deliveryContext = "";
    try {
      Map<String, Object> opts =
          carrierService.calculateBestDelivery(tenantId, distanceKm, BigDecimal.ZERO);
      deliveryContext =
          Boolean.TRUE.equals(opts.get("delivery_available"))
              ? "Entrega própria da loja: taxa configurada de "
                  + opts.get("lowest_delivery_fee")
                  + " para "
                  + distanceKm
                  + " km."
              : "A loja não tem entrega própria ativa ou a distância excede a cobertura. "
                  + "Não há cotação externa em tempo real disponível.";
    } catch (RuntimeException exception) {
      deliveryContext =
          "Não foi possível consultar a disponibilidade da entrega. "
              + "Não informe preço nem prazo de entrega.";
    }

    String cartContext = describeCart(cart);
    String context =
        """
                Loja: %s
                Descrição: %s
                Catálogo disponível:
                %s
                Carrinho atual:
                %s
                Pedido confirmado nesta sessão:
                %s
                Estimativa de entrega:
                %s
                """
            .formatted(
                menuTitle,
                menuDescription == null || menuDescription.isBlank()
                    ? "não informada"
                    : menuDescription,
                catalogContext.isBlank() ? "Nenhum produto disponível no momento." : catalogContext,
                cartContext,
                latestOrderSummary.isBlank() ? "Nenhum pedido confirmado." : latestOrderSummary,
                deliveryContext.isBlank() ? "não disponível" : deliveryContext);
    TenantAgentConversationService.AgentReply result =
        conversations.reply(
            agent.id(),
            agent.name(),
            agent.role(),
            question,
            null,
            tenantId,
            context,
            history.stream()
                .map(
                    turn ->
                        new TenantAgentConversationService.ConversationTurn(
                            turn.role(), turn.content()))
                .toList(),
            behaviorInstructions);
    return new ChatReply(result.response(), 0, true);
  }

  /** Usa o primeiro agente cadastrado para o tenant, como exibido no estúdio de agentes. */
  private Optional<TenantPublicAgent> findPublicAgent(String tenantId) {
    try {
      List<TenantPublicAgent> agents =
          jdbc.query(
              """
                    SELECT agent_id, agent_name, role, webhook_url
                    FROM tenant_n8n_agents
                    WHERE tenant_id = ?
                    ORDER BY created_at ASC
                    LIMIT 1
                    """,
              (rs, row) ->
                  new TenantPublicAgent(
                      rs.getString("agent_id"),
                      rs.getString("agent_name"),
                      rs.getString("role"),
                      rs.getString("webhook_url")),
              tenantId);
      return agents.isEmpty() ? Optional.empty() : Optional.of(agents.getFirst());
    } catch (Exception e) {
      LOGGER.warn("Could not load the tenant's public menu agent", e);
      return Optional.empty();
    }
  }

  private Optional<TenantPublicAgent> findPublicAgent(String tenantId, String agentId) {
    List<TenantPublicAgent> agents =
        jdbc.query(
            """
                SELECT agent_id, agent_name, role, webhook_url
                FROM tenant_n8n_agents
                WHERE tenant_id = ? AND agent_id = ?
                """,
            (rs, row) ->
                new TenantPublicAgent(
                    rs.getString("agent_id"),
                    rs.getString("agent_name"),
                    rs.getString("role"),
                    rs.getString("webhook_url")),
            tenantId,
            agentId);
    return agents.stream().findFirst();
  }

  private Optional<PublishedBehavior> findPublishedBehavior(String tenantId) {
    List<PublishedBehavior> behaviors =
        jdbc.query(
            """
                SELECT published_config ->> 'agent_id' AS agent_id,
                       published_config ->> 'personality' AS personality,
                       published_config ->> 'policies' AS policies,
                       published_config ->> 'knowledge_base' AS knowledge_base
                FROM tenant_public_assistant_behavior
                WHERE tenant_id = ? AND published_config IS NOT NULL
                """,
            (rs, row) -> {
              String personality = rs.getString("personality");
              String policies = rs.getString("policies");
              String knowledgeBase = rs.getString("knowledge_base");
              return new PublishedBehavior(
                  rs.getString("agent_id"),
                  behaviorInstructions(personality, policies, knowledgeBase));
            },
            tenantId);
    return behaviors.stream().findFirst();
  }

  public Optional<String> findPublishedAgentName(String tenantId) {
    return findPublishedBehavior(tenantId)
        .flatMap(behavior -> findPublicAgent(tenantId, behavior.agentId()))
        .map(agent -> agent.name());
  }

  private static String behaviorInstructions(
      String personality, String policies, String knowledgeBase) {
    List<String> instructions = new ArrayList<>();
    if (personality != null && !personality.isBlank()) {
      instructions.add("Personalidade e tom:\n" + personality);
    }
    if (policies != null && !policies.isBlank()) {
      instructions.add("Políticas de atendimento da loja:\n" + policies);
    }
    if (knowledgeBase != null && !knowledgeBase.isBlank()) {
      instructions.add("Base de conhecimento da loja:\n" + knowledgeBase);
    }
    return String.join("\n\n", instructions);
  }

  private record PublishedBehavior(String agentId, String instructions) {}

  public record TenantPublicAgent(String id, String name, String role, String webhookUrl) {}

  public record CartItem(CatalogItem item, int quantity) {}

  public record ConversationTurn(String role, String content) {}

  /** Assistente rule-based original — sem LLM, responde rápido com lógica de matching. */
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
    if (containsAny(
        normalized,
        "entrega",
        "entregam",
        "entregar",
        "faz entrega",
        "fazem entrega",
        "frete",
        "taxa de entrega",
        "prazo de entrega",
        "tempo de entrega",
        "quanto demora",
        "demora para entregar")) {
      return new ChatReply(deliveryAnswer(tenantId, distanceKm), 0);
    }
    if (containsAny(normalized, "pix", "cartao", "cartoes", "dinheiro", "pagamento", "pagar")) {
      String publishedInfo =
          publishedDescription(menuDescription, "pix", "cartao", "dinheiro", "pagamento");
      return new ChatReply(
          publishedInfo.isBlank()
              ? "As formas de pagamento não estão cadastradas neste cardápio. Confirme com a loja antes de enviar o pedido."
              : "Informações de pagamento publicadas pela loja: " + publishedInfo,
          0);
    }
    if (containsAny(
        normalized,
        "ingrediente",
        "ingredientes",
        "alergia",
        "alergico",
        "alergen",
        "gluten",
        "lactose",
        "vegano",
        "vegetariano")) {
      List<ScoredItem> matchingItems = matchingItems(items, terms);
      if (!matchingItems.isEmpty()) {
        return new ChatReply(
            "Detalhes cadastrados para o produto:\n"
                + matchingItems.stream()
                    .map(match -> describeItem(match.item()))
                    .reduce((first, second) -> first + "\n\n" + second)
                    .orElseThrow()
                + "\nConfirme alergias e restrições diretamente com a loja.",
            matchingItems.size());
      }
      String publishedInfo =
          publishedDescription(
              menuDescription,
              "ingrediente",
              "alerg",
              "gluten",
              "lactose",
              "vegano",
              "vegetariano");
      return new ChatReply(
          publishedInfo.isBlank()
              ? "A loja não publicou informações suficientes sobre ingredientes ou alergênicos. "
                  + "Confirme diretamente com a loja antes de fazer o pedido."
              : "Informações publicadas pela loja: "
                  + publishedInfo
                  + " Para alergias, confirme os ingredientes diretamente com a loja.",
          0);
    }
    if (containsAny(
        normalized,
        "horario",
        "horarios",
        "abre",
        "fecha",
        "funcionamento",
        "endereco",
        "localizacao",
        "onde fica",
        "telefone",
        "contato")) {
      String publishedInfo =
          publishedDescription(
              menuDescription,
              "horario",
              "abre",
              "funcionamento",
              "endereco",
              "rua",
              "avenida",
              "bairro",
              "localizacao",
              "telefone",
              "whatsapp");
      if (!publishedInfo.isBlank()) {
        return new ChatReply("Informações da loja publicadas neste cardápio: " + publishedInfo, 0);
      }
      return new ChatReply(
          "O horário, endereço e contato da loja não estão publicados neste cardápio. "
              + "Confirme essas informações diretamente com a loja antes de ir.",
          0);
    }
    if (containsAny(
        normalized,
        "como pedir",
        "como faco pedido",
        "como faco para pedir",
        "fazer pedido",
        "quero fazer pedido",
        "realizar pedido",
        "comprar",
        "encomendar")) {
      return new ChatReply(
          "Escolha os produtos no cardápio, ajuste as quantidades e preencha seu nome e telefone. "
              + "Você também pode incluir observações antes de enviar o pedido; a loja confirmará o recebimento.",
          0);
    }
    if (containsAny(
        normalized, "sobre a loja", "sobre esta loja", "descricao da loja", "quem somos")) {
      String description =
          menuDescription == null || menuDescription.isBlank()
              ? "A loja ainda não publicou uma descrição."
              : menuDescription.trim();
      return new ChatReply(menuTitle + ": " + description, 0);
    }
    if (containsAny(
        normalized,
        "retirada",
        "retirar",
        "buscar na loja",
        "pegar na loja",
        "buscar pedido",
        "posso buscar",
        "retirar meu pedido",
        "pegar meu pedido")) {
      String publishedInfo = publishedDescription(menuDescription, "retirada", "retirar", "buscar");
      if (!publishedInfo.isBlank()) {
        return new ChatReply(
            "Informação sobre retirada publicada pela loja: "
                + publishedInfo
                + " Confirme a disponibilidade com a loja ao fazer o pedido.",
            0);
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
      return new ChatReply(
          matches.stream()
              .map(match -> describeItem(match.item()))
              .reduce((first, second) -> first + "\n\n" + second)
              .orElseThrow(),
          matches.size());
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
    Map<String, Object> options =
        carrierService.calculateBestDelivery(tenantId, distanceKm, BigDecimal.ZERO);
    if (!Boolean.TRUE.equals(options.get("delivery_available"))) {
      return String.format(
          Locale.forLanguageTag("pt-BR"),
          "A loja não possui entrega própria ativa para %.1f km e não há cotação externa em tempo real disponível. Consulte a loja para confirmar as opções de atendimento.",
          distanceKm);
    }
    String recommended = String.valueOf(options.get("recommended_carrier"));
    BigDecimal fee = (BigDecimal) options.get("lowest_delivery_fee");
    List<DeliveryCarrierOptimizerService.CarrierQuote> quotes =
        carrierQuotes(options.get("all_options"));
    String estimatedTime =
        quotes.stream()
            .filter(quote -> quote != null && quote.isRecommendedCheapest())
            .findFirst()
            .map(quote -> " Prazo estimado: cerca de " + quote.estimatedMinutes() + " minutos.")
            .orElse("");
    StringBuilder answer =
        new StringBuilder(
            String.format(
                Locale.forLanguageTag("pt-BR"),
                "Para %.1f km, a taxa configurada de %s é %s. ",
                distanceKm,
                recommended,
                formatPrice(fee)));
    answer.append(estimatedTime);
    answer.append("O prazo e a cobertura dependem da confirmação da loja e do endereço.");

    if (quotes.size() > 1) {
      answer.append("\nOutras estimativas: ");
      answer.append(
          quotes.stream()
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
    return "Estes são os produtos disponíveis:\n"
        + items.stream()
            .limit(30)
            .map(
                item ->
                    item.name()
                        + " — "
                        + formatPrice(item.price())
                        + (item.category() == null || item.category().isBlank()
                            ? ""
                            : " (" + item.category() + ")"))
            .reduce((first, second) -> first + "\n" + second)
            .orElse("");
  }

  private String publishedDescription(String description, String... relevantTerms) {
    if (description == null || description.isBlank()) return "";
    String normalizedDescription = normalize(description);
    return Arrays.stream(relevantTerms)
            .map(this::normalize)
            .anyMatch(normalizedDescription::contains)
        ? description.trim()
        : "";
  }

  private boolean isCatalogQuestion(String question) {
    return containsAny(
        question,
        "o que tem",
        "o que voce tem",
        "o que voces tem",
        "o que tem disponivel",
        "o que tem no cardapio",
        "que tem",
        "quais itens",
        "o que mais",
        "quais produtos",
        "quais opcoes",
        "opcoes do",
        "mostrar produtos",
        "mostre produtos",
        "ver produtos",
        "lista de produtos",
        "cardapio",
        "menu");
  }

  private boolean isCartQuestion(String question) {
    return containsAny(question, "carrinho", "itens que selecionei");
  }

  private boolean isOrderStatusQuestion(String question) {
    return containsAny(
        question,
        "ja fiz algum pedido",
        "tenho algum pedido",
        "tenho pedido feito",
        "tem algum pedido",
        "fiz um pedido",
        "fiz pedido",
        "status do pedido",
        "acompanhar pedido",
        "pedido foi enviado",
        "onde esta meu pedido",
        "como esta meu pedido",
        "meu pedido chegou",
        "meu pedido foi");
  }

  private String describeCart(List<CartItem> cart) {
    if (cart == null || cart.isEmpty()) return "Seu carrinho está vazio neste momento.";

    BigDecimal total =
        cart.stream()
            .map(item -> item.item().price().multiply(BigDecimal.valueOf(item.quantity())))
            .reduce(BigDecimal.ZERO, (first, second) -> first.add(second));
    String lines =
        cart.stream()
            .map(
                item ->
                    item.quantity()
                        + "x "
                        + item.item().name()
                        + " — "
                        + formatPrice(
                            item.item().price().multiply(BigDecimal.valueOf(item.quantity()))))
            .collect(Collectors.joining("\n"));
    return "No seu carrinho:\n" + lines + "\nSubtotal dos produtos: " + formatPrice(total) + ".";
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
        .sorted(Comparator.comparingInt((ScoredItem item) -> item.score()).reversed())
        .limit(3)
        .toList();
  }

  private String describeItem(CatalogItem item) {
    String description =
        item.description() == null || item.description().isBlank()
            ? "A loja não cadastrou detalhes ou ingredientes para este produto."
            : item.description().trim();
    String category =
        item.category() == null || item.category().isBlank()
            ? "categoria não informada"
            : "categoria " + item.category();
    return item.name()
        + " é da "
        + category
        + ". "
        + description
        + " Preço: "
        + formatPrice(item.price())
        + ".";
  }

  private String normalize(String text) {
    if (text == null) return "";
    return NON_WORD
        .matcher(
            Normalizer.normalize(text, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT))
        .replaceAll(" ")
        .trim()
        .replaceAll("\\s+", " ");
  }

  private String formatPrice(BigDecimal price) {
    return java.text.NumberFormat.getCurrencyInstance(Locale.forLanguageTag("pt-BR")).format(price);
  }

  /** Exposição pública para o controller obter o nome do agente sem executar o chat. */
  public Optional<String> findPublicAgentName(String tenantId) {
    return findPublicAgent(tenantId).map(agent -> agent.name());
  }

  public record CatalogItem(
      String id, String name, String description, String category, BigDecimal price) {
    public CatalogItem(String name, String description, String category, BigDecimal price) {
      this("", name, description, category, price);
    }
  }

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
