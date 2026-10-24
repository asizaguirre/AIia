package com.alexai.platform.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class PublicMenuAssistantServiceTest {

    private DeliveryCarrierOptimizerService carrierService;
    private PublicMenuAssistantService assistant;
    private final List<PublicMenuAssistantService.CatalogItem> catalog = List.of(
            new PublicMenuAssistantService.CatalogItem(
                    "Pizza", "Molho de tomate e queijo", "Pizzas", new BigDecimal("10.01")),
            new PublicMenuAssistantService.CatalogItem(
                    "Suco", "Suco natural de laranja", "Bebidas", new BigDecimal("6.50")));

    @BeforeEach
    void setUp() {
        carrierService = mock(DeliveryCarrierOptimizerService.class);
        assistant = new PublicMenuAssistantService(carrierService);
    }

    @Test
    void listsAvailableProductsForBroadCatalogQuestions() {
        var reply = assistant.answer("tenant", "o que mais tem?", "Loja", "", catalog, 3.5);

        assertTrue(reply.answer().contains("Pizza"));
        assertTrue(reply.answer().contains("Suco"));
        assertTrue(reply.answer().contains("10,01"));
        assertEquals(2, reply.catalogHits());
    }

    @Test
    void explainsThatPickupMustBeConfirmedInsteadOfInventingPolicy() {
        var reply = assistant.answer("tenant", "posso retirar na loja?", "Loja", "", catalog, 3.5);

        assertTrue(reply.answer().contains("política de retirada"));
        assertTrue(reply.answer().contains("a loja precisa confirmar"));
        assertFalse(reply.answer().contains("pode retirar"));
    }

    @Test
    void findsProductDetailsAndPriceWhenQuestionUsesPriceLanguage() {
        var reply = assistant.answer("tenant", "quanto custa a Pizza?", "Loja", "", catalog, 3.5);

        assertTrue(reply.answer().contains("Molho de tomate e queijo"));
        assertTrue(reply.answer().contains("10,01"));
        assertEquals(1, reply.catalogHits());
    }

    @Test
    void usesCatalogDescriptionForIngredientQuestionsAndWarnsAboutAllergies() {
        var reply = assistant.answer("tenant", "quais ingredientes tem na Pizza?", "Loja", "", catalog, 3.5);

        assertTrue(reply.answer().contains("Molho de tomate e queijo"));
        assertTrue(reply.answer().contains("Confirme alergias"));
        assertEquals(1, reply.catalogHits());
    }

    @Test
    void calculatesDeliveryEstimateUsingRequestedDistanceAndQualifiesIt() {
        when(carrierService.calculateBestDelivery(eq("tenant"), eq(4.2), any(BigDecimal.class)))
                .thenReturn(Map.of(
                        "recommended_carrier", "Entrega Própria",
                        "lowest_delivery_fee", new BigDecimal("9.04"),
                        "all_options", List.of(new DeliveryCarrierOptimizerService.CarrierQuote(
                                "PROPRIA", "Entrega Própria", new BigDecimal("9.04"),
                                32, "", true))));

        var reply = assistant.answer("tenant", "quanto demora a entrega?", "Loja", "", catalog, 4.2);

        assertTrue(reply.answer().contains("4,2 km"));
        assertTrue(reply.answer().contains("9,04"));
        assertTrue(reply.answer().contains("estimativa"));
        assertTrue(reply.answer().contains("32 minutos"));
        assertTrue(reply.answer().contains("confirmação da loja"));
        verify(carrierService).calculateBestDelivery("tenant", 4.2, BigDecimal.ZERO);
    }

    @Test
    void unknownQuestionOffersUsefulTopicsAndRealCatalogItems() {
        var reply = assistant.answer("tenant", "asasasas", "Loja", "", catalog, 3.5);

        assertTrue(reply.answer().contains("Não entendi sua dúvida"));
        assertTrue(reply.answer().contains("Pizza"));
        assertTrue(reply.answer().contains("estimar a entrega"));
        assertFalse(reply.answer().contains("Não encontrei esse produto"));
    }

    @Test
    void doesNotClaimThereAreProductsWhenCatalogIsEmpty() {
        var reply = assistant.answer("tenant", "o que tem?", "Loja", "", List.of(), 3.5);

        assertTrue(reply.answer().contains("Ainda não há produtos disponíveis"));
        assertEquals(0, reply.catalogHits());
    }
}
