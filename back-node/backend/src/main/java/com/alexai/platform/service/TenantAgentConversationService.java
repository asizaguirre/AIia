/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

@Service
public class TenantAgentConversationService {

  private final RagSearchService rag;
  private final LlmRouterService llmRouter;

  public TenantAgentConversationService(RagSearchService rag, LlmRouterService llmRouter) {
    this.rag = rag;
    this.llmRouter = llmRouter;
  }

  public AgentReply reply(
      String agentName,
      String role,
      String message,
      String ownerEmail,
      String tenantId,
      String additionalContext,
      List<ConversationTurn> history) {
    return reply(agentName, role, message, ownerEmail, tenantId, additionalContext, history, "");
  }

  public AgentReply reply(
      String agentName,
      String role,
      String message,
      String ownerEmail,
      String tenantId,
      String additionalContext,
      List<ConversationTurn> history,
      String behaviorInstructions) {
    return reply(
        "",
        agentName,
        role,
        message,
        ownerEmail,
        tenantId,
        additionalContext,
        history,
        behaviorInstructions);
  }

  public AgentReply reply(
      String agentId,
      String agentName,
      String role,
      String message,
      String ownerEmail,
      String tenantId,
      String additionalContext,
      List<ConversationTurn> history,
      String behaviorInstructions) {
    List<Map<String, Object>> documents = rag.hybridSearch(message, ownerEmail, false, tenantId);
    String ragContext =
        documents.stream()
            .map(item -> String.valueOf(item.getOrDefault("content", "")))
            .filter(value -> !value.isBlank())
            .limit(10)
            .collect(Collectors.joining("\n\n"));
    String historyContext =
        history == null
            ? ""
            : history.stream()
                .map(
                    turn ->
                        (turn.role().equals("assistant") ? "Atendente" : "Cliente")
                            + ": "
                            + turn.content())
                .collect(Collectors.joining("\n"));
    String prompt =
        """
                Você é %s. Função: %s.
                Atenda qualquer pergunta do consumidor com cordialidade e mantenha uma conversa natural,
                considerando o histórico. Se a pergunta não for sobre a loja, responda de forma útil e
                breve, oferecendo ajuda relacionada à loja quando fizer sentido. Para informações
                específicas da loja, use somente o contexto e os dados adicionais abaixo. Não invente
                preços, ingredientes, horários, políticas, disponibilidade ou prazos. Quando faltar um
                dado da loja, explique isso claramente e faça uma pergunta objetiva para continuar ajudando.
                """
                .formatted(agentName, role)
            + (behaviorInstructions == null || behaviorInstructions.isBlank()
                ? ""
                : "\n\nComportamento publicado pela loja:\n" + behaviorInstructions)
            + (ragContext.isBlank() ? "" : "\n\nContexto RAG da empresa:\n" + ragContext)
            + (additionalContext == null || additionalContext.isBlank()
                ? ""
                : "\n\nContexto atual do comércio:\n" + additionalContext)
            + (historyContext.isBlank() ? "" : "\n\nHistórico da conversa:\n" + historyContext)
            + "\n\nMensagem atual do consumidor:\n"
            + message;

    String response = llmRouter.generate(LlmRouterService.TaskType.RAG_CONTEXT, prompt);
    return new AgentReply(response, documents.size());
  }

  public record ConversationTurn(String role, String content) {}

  public record AgentReply(String response, int ragDocumentsUsed) {}
}
