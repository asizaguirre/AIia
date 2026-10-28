package com.alexai.platform.service;

import com.alexai.platform.client.OllamaClient;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class TenantAgentConversationService {

    private final RagSearchService rag;
    private final OllamaClient ollama;

    public TenantAgentConversationService(RagSearchService rag, OllamaClient ollama) {
        this.rag = rag;
        this.ollama = ollama;
    }

    public AgentReply reply(
            String agentName,
            String role,
            String message,
            String ownerEmail,
            String tenantId,
            String additionalContext,
            List<ConversationTurn> history) {
        List<Map<String, Object>> documents = rag.hybridSearch(
                message, ownerEmail, false, tenantId);
        String ragContext = documents.stream()
                .map(item -> String.valueOf(item.getOrDefault("content", "")))
                .filter(value -> !value.isBlank())
                .limit(10)
                .collect(Collectors.joining("\n\n"));
        String historyContext = history == null ? "" : history.stream()
                .map(turn -> (turn.role().equals("assistant") ? "Atendente" : "Cliente")
                        + ": " + turn.content())
                .collect(Collectors.joining("\n"));
        String prompt = """
                Você é %s. Função: %s.
                Atenda o consumidor com cordialidade e mantenha uma conversa natural, considerando o histórico.
                Use o contexto da empresa e os dados adicionais abaixo quando forem relevantes.
                Não invente informações. Quando faltar um dado, explique isso claramente e faça uma pergunta
                objetiva para continuar ajudando o consumidor.
                """.formatted(agentName, role)
                + (ragContext.isBlank() ? "" : "\n\nContexto RAG da empresa:\n" + ragContext)
                + (additionalContext == null || additionalContext.isBlank()
                        ? "" : "\n\nContexto atual do comércio:\n" + additionalContext)
                + (historyContext.isBlank() ? "" : "\n\nHistórico da conversa:\n" + historyContext)
                + "\n\nMensagem atual do consumidor:\n" + message;

        return new AgentReply(ollama.generate(prompt), documents.size());
    }

    public record ConversationTurn(String role, String content) {}

    public record AgentReply(String response, int ragDocumentsUsed) {}
}
