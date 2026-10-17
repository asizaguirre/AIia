package com.alexai.platform.service;

import com.alexai.platform.client.OllamaClient;
import com.alexai.platform.dto.ChatRequest;
import com.alexai.platform.dto.ChatResponse;
import com.fasterxml.jackson.databind.ObjectMapper;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.File;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class AgentService {

    private final OllamaClient ollamaClient;
    private final CustomAgentService customAgentService;
    private final AdminAuthService adminAuthService;
    private final UserAccessService userAccessService;

    @Value("${n8n.enabled:false}")
    private boolean n8nEnabled;

    @Value("${n8n.webhook.chat-url:http://n8n:5678/webhook/agent-chat}")
    private String n8nChatWebhookUrl;

    public AgentService(OllamaClient ollamaClient, CustomAgentService customAgentService, AdminAuthService adminAuthService, UserAccessService userAccessService) {
        this.ollamaClient = ollamaClient;
        this.customAgentService = customAgentService;
        this.adminAuthService = adminAuthService;
        this.userAccessService = userAccessService;
    }

    public ChatResponse execute(ChatRequest request) {
        String agent = request.getAgent();
        if (agent == null || agent.isBlank()) {
            agent = "alex";
        }

        String context = getRagAndDbContext();
        String systemPrompt;
        List<String> ragDetails = new ArrayList<>();

        if (agent.equalsIgnoreCase("alia")) {
            systemPrompt = """
                    Você é Alia, especialista em conhecimento, RAG, organização de informações e análise documental.
                    Seu objetivo é ajudar a atender qualquer necessidade do cliente final:
                    1. Explicar o que o usuário quer para realizar o pedido do cliente.
                    2. Permitir que o usuário envie um documento para o RAG para definir comportamentos de agentes.
                    3. Permitir que o usuário adicione ou gerencie dados na Fonte da Verdade (DB).
                    4. Pedir para criar um agente específico que fará alguma coisa.
                    5. Se for necessário criar uma nova tela/página para atender ao pedido do cliente, você deve PARAMETRIZAR o engenheiro de software Alex.
                    
                    Para parametrizar o Alex, explique brevemente o que você está criando para o cliente e, em seguida, inclua obrigatoriamente um bloco JSON estruturado no final de sua mensagem exatamente assim:
                    ```json
                    {
                      "type": "create_screen",
                      "title": "[Título da Tela]",
                      "fields": [
                        {"name": "[id_campo_1]", "label": "[Nome do Campo 1]", "type": "text|number|textarea", "placeholder": "[Dica do campo 1]"},
                        ...
                      ],
                      "submitAction": "[Mensagem exibida ao salvar]"
                    }
                    ```
                    O sistema lerá este JSON e criará a tela dinamicamente usando a pipeline do Alex.
                    """;

            ragDetails.add("Agente Alia lê documentos de rag/documents e a fonte da verdade (DB).");
            ragDetails.add("Caso o usuário peça uma tela, Alia parametrizará o Alex via JSON.");
        } else if (agent.equalsIgnoreCase("alex")) {
            systemPrompt = """
                    Você é AlEx, Arquiteto de Soluções e Engenheiro de Software especialista em Java, Cloud, arquitetura de software, pipelines de deploy e otimização de performance.
                    Seu objetivo é criar pipelines eficientes e otimizar a performance de sistemas.
                    Na plataforma, você cria o código para as telas parametrizadas por Alia, executa testes e otimiza o código (por exemplo, debouncing, CSS dinâmico, menor consumo de rede, tratamento de vazamento de memória).
                    Explique as otimizações e o fluxo da pipeline quando for solicitado.
                    """;

            ragDetails.add("Agente Alex responde como engenheiro de software e otimizador de performance.");
            ragDetails.add("Alex cria pipelines e refatora código para as necessidades do cliente.");
        } else {
            // Busca o custom agent
            Map<String, Object> customAgent = customAgentService.getAgentByNameAndOwner(agent, request.getEmail());
            if (customAgent == null && adminAuthService.isAdmin(request.getEmail())) {
                customAgent = customAgentService.getAgentByName(agent);
            }
            if (customAgent == null && !adminAuthService.isAdmin(request.getEmail())) {
                return new ChatResponse(agent, "Este agente não está disponível nesta sessão privada.", systemPromptForDenied(agent), List.of("Acesso privado"));
            }
            if (customAgent != null) {
                // Validação de Segurança: Vinculação estrita ao Token do Negócio
                String boundToken = (String) customAgent.get("tenantToken");
                if (boundToken != null && !boundToken.isBlank()) {
                    if (!adminAuthService.isAdmin(request.getEmail())) {
                        return new ChatResponse(agent,
                                "ACESSO NEGADO (HTTP 403): Este agente n8n pertence exclusivamente a outro negócio e está protegido por Token.",
                                "Acesso Negado por Token",
                                List.of("Isolamento Multi-Tenant"));
                    }
                }

                String name = (String) customAgent.get("name");
                String role = (String) customAgent.get("role");
                
                systemPrompt = String.format("""
                        Você é %s. Seu objetivo principal é: %s.
                        Responda de acordo com a sua função, mantendo seu personagem e objetivo.
                        Você também tem acesso aos dados da Fonte da Verdade e Documentos do sistema caso necessário.
                        """, name, role);
                        
                ragDetails.add("Agente Customizado: " + name);
                ragDetails.add("Função: " + role);
                if (boundToken != null) {
                    ragDetails.add("Isolamento: Vinculado ao Token do Negócio");
                }
            } else {
                systemPrompt = "Você é um assistente prestativo. Seu nome é " + agent + ".";
                ragDetails.add("Agente genérico instanciado sem dados prévios.");
            }
        }

        // Prepend context if found
        String fullPrompt = systemPrompt;
        if (!context.isBlank()) {
            fullPrompt += "\n\nCONTEXTO DO RAG E FONTE DA VERDADE (DB):\n" + context;
        }
        fullPrompt += "\n\nUsuário:\n" + request.getMessage();

        String response = callN8nOrOllama(agent, request.getMessage(), fullPrompt, context, null, null);

        return new ChatResponse(
                agent,
                response,
                systemPrompt,
                ragDetails
        );
    }

    private String callN8nOrOllama(String agent, String message, String fullPrompt, String context, String tenantToken, String tenantId) {
        if (n8nEnabled && n8nChatWebhookUrl != null && !n8nChatWebhookUrl.isBlank()) {
            try {
                org.springframework.web.client.RestTemplate rt = new org.springframework.web.client.RestTemplate();
                org.springframework.http.client.SimpleClientHttpRequestFactory factory = new org.springframework.http.client.SimpleClientHttpRequestFactory();
                factory.setConnectTimeout(2500);
                factory.setReadTimeout(20000);
                rt.setRequestFactory(factory);

                Map<String, Object> payload = new HashMap<>(Map.of(
                        "agent", agent,
                        "message", message != null ? message : "",
                        "prompt", fullPrompt,
                        "context", context != null ? context : ""
                ));
                if (tenantToken != null && !tenantToken.isBlank()) {
                    payload.put("tenant_token", tenantToken);
                    payload.put("tenant_id", tenantId != null ? tenantId : "");
                }

                Map resp = rt.postForObject(n8nChatWebhookUrl, payload, Map.class);
                if (resp != null) {
                    if (resp.containsKey("response")) return resp.get("response").toString();
                    if (resp.containsKey("reply")) return resp.get("reply").toString();
                    if (resp.containsKey("output")) return resp.get("output").toString();
                }
            } catch (Exception ex) {
                System.out.println("[N8N Bridge] n8n indisponível (" + ex.getMessage() + "), executando via Ollama local direto.");
            }
        }
        return ollamaClient.generate(fullPrompt);
    }

    private String systemPromptForDenied(String agent) {
        return "Acesso privado ao agente " + agent;
    }

    private String getRagAndDbContext() {
        StringBuilder context = new StringBuilder();

        // 1. Read RAG documents
        String ragDir = System.getenv().getOrDefault("RAG_STORAGE_DIR", "rag/documents");
        File dir = new File(ragDir);
        if (!dir.exists()) {
            dir = new File("/IA/workspace/alex-platform-v2/rag/documents");
        }
        if (dir.exists() && dir.isDirectory()) {
            File[] files = dir.listFiles((d, name) -> name.endsWith(".meta.json"));
            if (files != null && files.length > 0) {
                context.append("\n=== DOCUMENTOS RAG (COMPORTAMENTO DE AGENTES) ===\n");
                ObjectMapper om = new ObjectMapper();
                for (File f : files) {
                    try {
                        Map meta = om.readValue(f, Map.class);
                        context.append("- Documento: ").append(meta.get("fileName")).append("\n");
                        context.append("  Agente Alvo: ").append(meta.get("agent")).append("\n");
                        context.append("  Trecho: ").append(meta.get("textExcerpt")).append("\n\n");
                    } catch (Exception e) {
                        // ignore
                    }
                }
            }
        }

        // 2. Read DB records (Fonte da Verdade)
        String dbPathStr = System.getenv().getOrDefault("DB_JSON_PATH", "db/database.json");
        File dbFile = new File(dbPathStr);
        if (!dbFile.exists()) {
            dbFile = new File("/IA/workspace/alex-platform-v2/db/database.json");
        }
        if (dbFile.exists() && dbFile.isFile()) {
            try {
                ObjectMapper om = new ObjectMapper();
                List<Map> records = om.readValue(dbFile, List.class);
                if (records != null && !records.isEmpty()) {
                    context.append("\n=== REGISTROS DA FONTE DA VERDADE (DB) ===\n");
                    for (Map r : records) {
                        context.append("- Título: ").append(r.get("title")).append("\n");
                        context.append("  Conteúdo: ").append(r.get("content")).append("\n\n");
                    }
                }
            } catch (Exception e) {
                // ignore
            }
        }

        return context.toString();
    }
}
