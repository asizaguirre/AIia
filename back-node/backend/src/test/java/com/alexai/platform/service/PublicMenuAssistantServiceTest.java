/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

class PublicMenuAssistantServiceTest {

  private DeliveryCarrierOptimizerService carrierService;
  private TenantAgentConversationService conversations;
  private JdbcTemplate jdbc;
  private PublicMenuAssistantService assistant;
  private final List<PublicMenuAssistantService.CatalogItem> catalog =
      List.of(
          new PublicMenuAssistantService.CatalogItem(
              "Pizza", "Molho de tomate e queijo", "Pizzas", new BigDecimal("10.01")),
          new PublicMenuAssistantService.CatalogItem(
              "Suco", "Suco natural de laranja", "Bebidas", new BigDecimal("6.50")));

  @BeforeEach
  void setUp() {
    carrierService = mock(DeliveryCarrierOptimizerService.class);
    conversations = mock(TenantAgentConversationService.class);
    jdbc = mock(JdbcTemplate.class);
    assistant = new PublicMenuAssistantService(carrierService, conversations, jdbc);
  }

  @Test
  void listsAvailableProductsForBroadCatalogQuestions() {
    var reply = assistant.answerRuleBased("tenant", "o que mais tem?", "Loja", "", catalog, 3.5);

    assertTrue(reply.answer().contains("Pizza"));
    assertTrue(reply.answer().contains("Suco"));
    assertTrue(reply.answer().contains("10,01"));
    assertEquals(2, reply.catalogHits());
  }

  @Test
  void answersPublicWhatDoYouHaveQuestionDirectlyFromAvailableCatalog() {
    var reply =
        assistant.answer(
            "tenant", "O que você tem?", "Loja", "", catalog, 3.5, List.of(), List.of(), "");

    assertTrue(reply.answer().contains("Pizza"));
    assertTrue(reply.answer().contains("Suco"));
    assertTrue(reply.answer().contains("10,01"));
    assertFalse(reply.answer().contains("sem estoque"));
    assertEquals(2, reply.catalogHits());
    verifyNoInteractions(conversations, carrierService);
  }

  @Test
  void explainsThatPickupMustBeConfirmedInsteadOfInventingPolicy() {
    var reply =
        assistant.answerRuleBased("tenant", "posso retirar na loja?", "Loja", "", catalog, 3.5);

    assertTrue(reply.answer().contains("política de retirada"));
    assertTrue(reply.answer().contains("a loja precisa confirmar"));
    assertFalse(reply.answer().contains("pode retirar"));
  }

  @Test
  void findsProductDetailsAndPriceWhenQuestionUsesPriceLanguage() {
    var reply =
        assistant.answerRuleBased("tenant", "quanto custa a Pizza?", "Loja", "", catalog, 3.5);

    assertTrue(reply.answer().contains("Molho de tomate e queijo"));
    assertTrue(reply.answer().contains("10,01"));
    assertEquals(1, reply.catalogHits());
  }

  @Test
  void usesCatalogDescriptionForIngredientQuestionsAndWarnsAboutAllergies() {
    var reply =
        assistant.answerRuleBased(
            "tenant", "quais ingredientes tem na Pizza?", "Loja", "", catalog, 3.5);

    assertTrue(reply.answer().contains("Molho de tomate e queijo"));
    assertTrue(reply.answer().contains("Confirme alergias"));
    assertEquals(1, reply.catalogHits());
  }

  @Test
  void reportsConfiguredOwnDeliveryRateUsingRequestedDistance() {
    when(carrierService.calculateBestDelivery(eq("tenant"), eq(4.2), any(BigDecimal.class)))
        .thenReturn(
            Map.of(
                "delivery_available",
                true,
                "recommended_carrier",
                "Entrega Própria",
                "lowest_delivery_fee",
                new BigDecimal("9.04"),
                "all_options",
                List.of(
                    new DeliveryCarrierOptimizerService.CarrierQuote(
                        "PROPRIA", "Entrega Própria", new BigDecimal("9.04"), 32, "", true))));

    var reply =
        assistant.answerRuleBased("tenant", "quanto demora a entrega?", "Loja", "", catalog, 4.2);

    assertTrue(reply.answer().contains("4,2 km"));
    assertTrue(reply.answer().contains("9,04"));
    assertTrue(reply.answer().contains("taxa configurada"));
    assertTrue(reply.answer().contains("32 minutos"));
    assertTrue(reply.answer().contains("confirmação da loja"));
    verify(carrierService).calculateBestDelivery("tenant", 4.2, BigDecimal.ZERO);
  }

  @Test
  void doesNotInventDeliveryPriceWhenNoDeliveryIsAvailable() {
    when(carrierService.calculateBestDelivery(eq("tenant"), eq(4.2), any(BigDecimal.class)))
        .thenReturn(
            Map.of(
                "delivery_available",
                false,
                "recommended_carrier",
                "Entrega indisponível",
                "lowest_delivery_fee",
                BigDecimal.ZERO,
                "all_options",
                List.of()));

    var reply =
        assistant.answerRuleBased("tenant", "quanto custa a entrega?", "Loja", "", catalog, 4.2);

    assertTrue(reply.answer().contains("não há cotação externa em tempo real disponível"));
    assertFalse(reply.answer().contains("0,00"));
  }

  @Test
  void unknownQuestionOffersUsefulTopicsAndRealCatalogItems() {
    var reply = assistant.answerRuleBased("tenant", "asasasas", "Loja", "", catalog, 3.5);

    assertTrue(reply.answer().contains("Não entendi sua dúvida"));
    assertTrue(reply.answer().contains("Pizza"));
    assertTrue(reply.answer().contains("estimar a entrega"));
    assertFalse(reply.answer().contains("Não encontrei esse produto"));
  }

  @Test
  void doesNotClaimThereAreProductsWhenCatalogIsEmpty() {
    var reply = assistant.answerRuleBased("tenant", "o que tem?", "Loja", "", List.of(), 3.5);

    assertTrue(reply.answer().contains("Ainda não há produtos disponíveis"));
    assertEquals(0, reply.catalogHits());
  }

  @Test
  void answersCartQuestionFromCurrentSelectedItemsAndAuthoritativePrices() {
    var pizza =
        new PublicMenuAssistantService.CatalogItem(
            "pizza-id", "Pizza", "Molho de tomate e queijo", "Pizzas", new BigDecimal("10.01"));
    var reply =
        assistant.answer(
            "tenant",
            "o que tem no meu carrinho?",
            "Loja",
            "",
            List.of(pizza),
            3.5,
            List.of(new PublicMenuAssistantService.CartItem(pizza, 2)));

    assertTrue(reply.answer().contains("2x Pizza"));
    assertTrue(reply.answer().contains("20,02"));
    assertEquals(1, reply.catalogHits());
    verifyNoInteractions(conversations);
  }

  @Test
  void reportsWhenCartIsEmpty() {
    var reply =
        assistant.answer(
            "tenant", "o que tem no meu carrinho?", "Loja", "", catalog, 3.5, List.of());

    assertEquals("Seu carrinho está vazio neste momento.", reply.answer());
    verifyNoInteractions(conversations);
  }

  @Test
  void answersOrderStatusWithoutClaimingAnUnsubmittedOrder() {
    var reply =
        assistant.answer(
            "tenant",
            "tenho algum pedido feito?",
            "Loja",
            "",
            catalog,
            3.5,
            List.of(),
            List.of(),
            "");

    assertTrue(reply.answer().contains("Ainda não há um pedido registrado"));
    assertTrue(reply.answer().contains("número do pedido"));
    assertTrue(reply.answer().contains("ajudar você a escolher"));
    verifyNoInteractions(conversations);
  }

  @Test
  void reportsVerifiedCurrentOrderStatusWhenAvailable() {
    var reply =
        assistant.answer(
            "tenant",
            "como está meu pedido?",
            "Loja",
            "",
            catalog,
            3.5,
            List.of(),
            List.of(),
            "Seu pedido 123 foi recebido e aguarda confirmação da loja.");

    assertEquals("Seu pedido 123 foi recebido e aguarda confirmação da loja.", reply.answer());
    verifyNoInteractions(conversations);
  }

  @Test
  void explainsHowToPlaceAnOrder() {
    var reply =
        assistant.answerRuleBased("tenant", "como faço para pedir?", "Loja", "", catalog, 3.5);

    assertTrue(reply.answer().contains("Escolha os produtos"));
    assertTrue(reply.answer().contains("preencha seu nome e telefone"));
  }

  @Test
  void routesGeneralQuestionsThroughTheSharedTenantAgentConversation() {
    when(conversations.reply(
            eq(""),
            eq("Atendente"),
            anyString(),
            eq("oi"),
            isNull(),
            eq("tenant"),
            anyString(),
            anyList(),
            anyString()))
        .thenReturn(new TenantAgentConversationService.AgentReply("Olá! Como posso ajudar?", 2));
    var reply =
        assistant.answer(
            "tenant",
            "oi",
            "Atendente",
            "Loja",
            catalog,
            3.5,
            List.of(),
            List.of(new PublicMenuAssistantService.ConversationTurn("assistant", "Bem-vindo!")),
            "");

    assertEquals("Olá! Como posso ajudar?", reply.answer());
    assertTrue(reply.poweredByAi());
    verify(conversations)
        .reply(
            eq(""),
            eq("Atendente"),
            anyString(),
            eq("oi"),
            isNull(),
            eq("tenant"),
            contains("Catálogo disponível"),
            argThat(
                history ->
                    history.size() == 1 && history.getFirst().content().equals("Bem-vindo!")),
            anyString());
  }
}
