/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class TenantAgentConversationServiceTest {

  @Test
  void buildsSharedTenantAgentPromptWithRagContextAndConversationHistory() {
    RagSearchService rag = mock(RagSearchService.class);
    LlmRouterService llmRouter = mock(LlmRouterService.class);
    when(rag.hybridSearch("e esse produto?", null, false, "tenant-1"))
        .thenReturn(List.of(Map.of("content", "Pizza artesanal com queijo.")));
    when(llmRouter.generate(any(), anyString())).thenReturn("Tem queijo.");
    TenantAgentConversationService service = new TenantAgentConversationService(rag, llmRouter);

    var result =
        service.reply(
            "Atendente",
            "Responde dúvidas de clientes.",
            "e esse produto?",
            null,
            "tenant-1",
            "Catálogo do cardápio: Pizza",
            List.of(
                new TenantAgentConversationService.ConversationTurn(
                    "user", "Quero saber sobre a pizza.")));

    assertEquals("Tem queijo.", result.response());
    assertEquals(1, result.ragDocumentsUsed());
    verify(llmRouter)
        .generate(
            eq(LlmRouterService.TaskType.RAG_CONTEXT),
            argThat(
                prompt ->
                    prompt.contains("Você é Atendente")
                        && prompt.contains("Pizza artesanal com queijo.")
                        && prompt.contains("Catálogo do cardápio: Pizza")
                        && prompt.contains("Quero saber sobre a pizza.")
                        && prompt.contains("e esse produto?")));
  }

  @Test
  void executesTheSameTenantRagAndOllamaPathWithoutExtraContext() {
    RagSearchService rag = mock(RagSearchService.class);
    LlmRouterService llmRouter = mock(LlmRouterService.class);
    when(rag.hybridSearch("teste", "owner@example.test", false, "tenant-2")).thenReturn(List.of());
    when(llmRouter.generate(any(), anyString())).thenReturn("Olá!");
    TenantAgentConversationService service = new TenantAgentConversationService(rag, llmRouter);

    var result =
        service.reply(
            "Atendente",
            "Atende clientes.",
            "teste",
            "owner@example.test",
            "tenant-2",
            "",
            List.of());

    assertEquals("Olá!", result.response());
    assertEquals(0, result.ragDocumentsUsed());
    verify(rag).hybridSearch("teste", "owner@example.test", false, "tenant-2");
  }

  @Test
  void includesPublishedAssistantBehaviorInstructionsInTheSharedPrompt() {
    RagSearchService rag = mock(RagSearchService.class);
    LlmRouterService llmRouter = mock(LlmRouterService.class);
    when(rag.hybridSearch("horário?", "owner@example.test", false, "tenant-3"))
        .thenReturn(List.of());
    when(llmRouter.generate(any(), anyString())).thenReturn("Funcionamos até às 22h.");
    TenantAgentConversationService service = new TenantAgentConversationService(rag, llmRouter);

    service.reply(
        "AIA",
        "Atende clientes.",
        "horário?",
        "owner@example.test",
        "tenant-3",
        "",
        List.of(),
        "Personalidade: acolhedora\nPolítica: não inventar horário.");

    verify(llmRouter)
        .generate(
            eq(LlmRouterService.TaskType.RAG_CONTEXT),
            argThat(
                prompt ->
                    prompt.contains("Comportamento publicado pela loja")
                        && prompt.contains("Personalidade: acolhedora")
                        && prompt.contains("Política: não inventar horário.")));
  }

  @Test
  void runsPublicConversationThroughTheInternalTenantRagAndOllamaAgent() {
    RagSearchService rag = mock(RagSearchService.class);
    LlmRouterService llmRouter = mock(LlmRouterService.class);
    when(rag.hybridSearch("oi", null, false, "tenant-matrix")).thenReturn(List.of());
    when(llmRouter.generate(any(), anyString())).thenReturn("Olá! Como posso ajudar?");
    TenantAgentConversationService service = new TenantAgentConversationService(rag, llmRouter);

    var result =
        service.reply(
            "agent-matrix-1",
            "AIA",
            "Atende consumidores da loja.",
            "oi",
            null,
            "tenant-matrix",
            "Catálogo da filial: Pizza",
            List.of(),
            "Personalidade cordial");

    assertEquals("Olá! Como posso ajudar?", result.response());
    verify(llmRouter)
        .generate(
            eq(LlmRouterService.TaskType.RAG_CONTEXT),
            argThat(
                prompt ->
                    prompt.contains("Personalidade cordial")
                        && prompt.contains("Catálogo da filial: Pizza")
                        && prompt.contains("Mensagem atual do consumidor")));
  }
}
