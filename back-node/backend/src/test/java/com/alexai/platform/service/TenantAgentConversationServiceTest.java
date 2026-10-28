package com.alexai.platform.service;

import com.alexai.platform.client.OllamaClient;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class TenantAgentConversationServiceTest {

    @Test
    void buildsSharedTenantAgentPromptWithRagContextAndConversationHistory() {
        RagSearchService rag = mock(RagSearchService.class);
        OllamaClient ollama = mock(OllamaClient.class);
        when(rag.hybridSearch("e esse produto?", null, false, "tenant-1"))
                .thenReturn(List.of(Map.of("content", "Pizza artesanal com queijo.")));
        when(ollama.generate(anyString())).thenReturn("Tem queijo.");
        TenantAgentConversationService service = new TenantAgentConversationService(rag, ollama);

        var result = service.reply(
                "Atendente",
                "Responde dúvidas de clientes.",
                "e esse produto?",
                null,
                "tenant-1",
                "Catálogo do cardápio: Pizza",
                List.of(new TenantAgentConversationService.ConversationTurn(
                        "user", "Quero saber sobre a pizza.")));

        assertEquals("Tem queijo.", result.response());
        assertEquals(1, result.ragDocumentsUsed());
        verify(ollama).generate(argThat(prompt ->
                prompt.contains("Você é Atendente")
                        && prompt.contains("Pizza artesanal com queijo.")
                        && prompt.contains("Catálogo do cardápio: Pizza")
                        && prompt.contains("Quero saber sobre a pizza.")
                        && prompt.contains("e esse produto?")));
    }

    @Test
    void executesTheSameTenantRagAndOllamaPathWithoutExtraContext() {
        RagSearchService rag = mock(RagSearchService.class);
        OllamaClient ollama = mock(OllamaClient.class);
        when(rag.hybridSearch("teste", "owner@example.test", false, "tenant-2")).thenReturn(List.of());
        when(ollama.generate(anyString())).thenReturn("Olá!");
        TenantAgentConversationService service = new TenantAgentConversationService(rag, ollama);

        var result = service.reply(
                "Atendente", "Atende clientes.", "teste",
                "owner@example.test", "tenant-2", "", List.of());

        assertEquals("Olá!", result.response());
        assertEquals(0, result.ragDocumentsUsed());
        verify(rag).hybridSearch("teste", "owner@example.test", false, "tenant-2");
    }
}
